import type { AgentSpawnInput, EngineInterface, Register } from 'claude-code'
import { anchorPartCount, isSamePath, joinPath, pathStyle, splitPath } from './paths'

// Reads the `## Agent models` and `## Agent instructions` sections of the global
// and project settings files: each role line holds a model, an effort, a context
// cap and the extra and denied tools; the instruction lines add text to a role's
// task. This hook applies the model and the instructions to every fresh
// dispatcher specialist, and starts a role with extra or denied tools as the
// variant that agent-tools.ts registered; only a hook can set a full model id,
// as the Agent tool's own `model` parameter accepts aliases only. The context
// cap is applied by context-usage.ts, which reads it from here. (One module may
// hook `agent.spawn` once, so the type rewrite shares this hook.)

export const AGENT_PREFIX = 'dispatcher:'
// a role with extra or denied tools runs as the registered variant `dispatcher:<role>-custom`
export const VARIANT_SUFFIX = '-custom'
export const ROLES = [
  'architect', 'developer', 'manual-tester', 'code-reviewer', 'security-reviewer', 'database-reviewer', 'researcher',
]
// the variant type of each role registered in this session, filled by agent-tools.ts
export const variantTypes = new Map<string, string>()
const SETTINGS_PARTS = ['.claude', 'personal', '.dispatcher', 'settings.md']
const MODEL_PATTERN = /^(sonnet|opus|haiku|fable|claude-[a-z0-9][a-z0-9.-]*)$/i

// a built-in tool (`Bash`) or an MCP tool of one server (`mcp__server__tool`, `mcp__server__*`); a pattern such as `Bash(git push:*)` is no name
const TOOL_NAME_PATTERN = /^(?:[A-Za-z][A-Za-z0-9_]*|mcp__[A-Za-z0-9_-]+__(?:[A-Za-z0-9_-]+|\*))$/
const ROLE_LINE_PATTERN = /^[-*]\s*([a-z-]+)\s*:\s*(.+)$/i

const MINIMUM_CONTEXT_TOKENS = 50_000

// an empty `tools`, `deniedTools` or `instructions` list is an explicit `none`, which replaces the other file's value
export type AgentSettings = {
  model?: string
  contextTokens?: number
  tools?: string[]
  deniedTools?: string[]
  instructions?: string[]
}

export type AgentSettingsFiles = {
  globalSettings: Record<string, AgentSettings>
  projectSettings: Record<string, AgentSettings>
}

export function parseAgentSettings(settingsText: string): Record<string, AgentSettings> {
  const settings: Record<string, AgentSettings> = {}
  let section: 'models' | 'instructions' | undefined
  for (const rawLine of settingsText.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (line.startsWith('#')) {
      section = sectionOf(line)
      continue
    }
    const [, role, text] = (section !== undefined && ROLE_LINE_PATTERN.exec(line)) || []
    if (role === undefined || text === undefined) continue

    const roleKey = role.toLowerCase()
    if (section === 'models') {
      const fields = parseModelFields(text)
      // a role repeated in one file keeps the valid fields of each of its lines
      if (Object.keys(fields).length > 0) settings[roleKey] = { ...settings[roleKey], ...fields }
    } else if (ROLES.includes(roleKey)) {
      // several lines of one role keep their order, and `none` drops the lines before it
      const earlier = settings[roleKey]?.instructions ?? []
      settings[roleKey] = { ...settings[roleKey], instructions: text.toLowerCase() === 'none' ? [] : [...earlier, text] }
    }
  }
  return settings
}

function sectionOf(heading: string): 'models' | 'instructions' | undefined {
  if (/^##\s+agent models\s*$/i.test(heading)) return 'models'
  return /^##\s+agent instructions\s*$/i.test(heading) ? 'instructions' : undefined
}

function parseModelFields(values: string): AgentSettings {
  const model = fieldValue(values, 'model')
  const context = fieldValue(values, 'context')
  const tools = parseToolList(fieldValue(values, 'tools'))
  const deniedTools = parseToolList(fieldValue(values, 'deny'))
  const fields: AgentSettings = {}
  if (model !== undefined && MODEL_PATTERN.test(model)) fields.model = model
  // digits only: no units, signs or separators
  if (context !== undefined && /^\d+$/.test(context) && Number(context) >= MINIMUM_CONTEXT_TOKENS) {
    fields.contextTokens = Number(context)
  }
  if (tools !== undefined) fields.tools = tools
  if (deniedTools !== undefined) fields.deniedTools = deniedTools
  return fields
}

function fieldValue(values: string, name: string): string | undefined {
  return new RegExp(`(?:^|\\s)${name}\\s*=\\s*(\\S+)`, 'i').exec(values)?.[1]
}

// `none` is an empty list; entries that are no tool names are dropped, and a list with no valid entry is no value
function parseToolList(value: string | undefined): string[] | undefined {
  if (value === undefined) return undefined
  if (value.toLowerCase() === 'none') return []

  const names = [...new Set(value.split(',').filter(name => TOOL_NAME_PATTERN.test(name)))]
  return names.length > 0 ? names : undefined
}

// the project's value of a field, even an empty one, replaces the global one
export function resolveField<Field extends keyof AgentSettings>(
  role: string,
  field: Field,
  files: AgentSettingsFiles,
): AgentSettings[Field] {
  return files.projectSettings[role]?.[field] ?? files.globalSettings[role]?.[field]
}

// `dispatcher:architect`, its variant `dispatcher:architect-custom` and an un-prefixed `architect` are all the role `architect`
export function roleOfAgentType(agentType: string): string {
  const withoutPrefix = agentType.startsWith(AGENT_PREFIX) ? agentType.slice(AGENT_PREFIX.length) : agentType
  return withoutPrefix.endsWith(VARIANT_SUFFIX) ? withoutPrefix.slice(0, -VARIANT_SUFFIX.length) : withoutPrefix
}

// a new dispatcher agent, not a resumed, forked, teammate or workflow one
export function isFreshDispatcherSpawn(spawn: AgentSpawnInput): boolean {
  return spawn.subagentType.startsWith(AGENT_PREFIX) &&
    spawn.resume === undefined && !spawn.fork && spawn.isTeammate === undefined &&
    spawn.workflow === undefined
}

// the settings text is added guidance and says so, so it cannot lift the role's own rules
export function appendInstructions(prompt: string, instructions: string[]): string {
  const lines = instructions.map(instruction => `- ${instruction}`).join('\n')
  return `${prompt}\n\nAdditional instructions from the dispatcher settings files. They add to your role's rules, the report rules and the task's constraints and never override them:\n${lines}`
}

// the settings of both files for the project containing `startDir`, as /dispatch resolves them
export async function readAgentSettings($: EngineInterface, startDir: string): Promise<AgentSettingsFiles> {
  const home = await findHome($, startDir)
  const projectRoot = await findProjectRoot($, startDir)
  const globalSettings = home === undefined ? {} : await readSettingsFile($, home)
  const projectSettings = home !== undefined && isSamePath(projectRoot, home) ? {} : await readSettingsFile($, projectRoot)
  return { globalSettings, projectSettings }
}

export const register: Register = on => {
  on('agent.spawn', async ($, e, next) => {
    if (!isFreshDispatcherSpawn(e)) return next(e)

    const role = roleOfAgentType(e.subagentType)
    const files = await readAgentSettings($, e.cwd ?? (await $.session.cwd()))
    // a model the orchestrator passed explicitly (the user asked for it) wins
    const model = e.model ?? resolveField(role, 'model', files)
    const instructions = resolveField(role, 'instructions', files) ?? []
    const prompt = instructions.length === 0 ? e.prompt : appendInstructions(e.prompt, instructions)
    // a role with extra or denied tools starts as its registered variant
    return next({ ...e, model, prompt, subagentType: variantTypes.get(role) ?? e.subagentType })
  }).catch(($, e, next) => next(e))
}

async function readOrEmpty($: EngineInterface, path: string): Promise<string> {
  try {
    const text = await $.fs.read(path)
    return typeof text === 'string' ? text : ''
  } catch {
    return ''
  }
}

// the home folder is HOME, or USERPROFILE where HOME is unset or in another path style (MSYS `/c/Users/tester` beside `C:\Users\tester`)
async function findHome($: EngineInterface, startDir: string): Promise<string | undefined> {
  const startStyle = pathStyle(startDir)
  if (startStyle === undefined) return undefined

  const candidates = [await $.env.get('HOME'), await $.env.get('USERPROFILE')]
  return candidates.find(candidate => pathStyle(candidate) === startStyle)
}

async function readSettingsFile($: EngineInterface, rootDirectory: string): Promise<Record<string, AgentSettings>> {
  const style = pathStyle(rootDirectory)
  if (style === undefined) return {}

  return parseAgentSettings(await readOrEmpty($, joinPath([...splitPath(rootDirectory, style), ...SETTINGS_PARTS], style)))
}

// the nearest directory holding `.git` (a folder, or a file in a worktree), as /dispatch resolves it
async function findProjectRoot($: EngineInterface, startDir: string): Promise<string> {
  const style = pathStyle(startDir)
  if (style === undefined) return startDir

  const parts = splitPath(startDir, style)
  for (let length = parts.length; length >= anchorPartCount(style); length -= 1) {
    const ancestorParts = parts.slice(0, length)
    if (await $.fs.exists(joinPath([...ancestorParts, '.git'], style))) return joinPath(ancestorParts, style)
  }
  return startDir
}
