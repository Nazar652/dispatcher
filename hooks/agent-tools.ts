import type { EngineInterface, Register } from 'claude-code'
import { AGENT_PREFIX, ROLES, VARIANT_SUFFIX, readAgentSettings, resolveField, variantTypes } from './agent-models'
import { joinPath, pathStyle, splitPath } from './paths'

// Gives a role the extra and denied tools of the `## Agent models` settings. The
// engine fixes a subagent's tools by its agent type, so at session start this
// hook registers, for each role with a `tools` or `deny` setting, a variant
// `dispatcher:<role>-custom` that copies the role's agent file and adds the
// tools; the `agent.spawn` hook of agent-models.ts then starts every fresh
// `dispatcher:<role>` as that variant. The role hooks (agent-models,
// context-usage, report-guard) read the variant as the same role. A change of
// the settings applies from the next session. A role whose variant cannot be
// registered runs with its own tools and the user sees a notice.

type AgentSpec = Parameters<EngineInterface['agent']['register']>[0]

export type AgentDefinition = {
  description: string
  tools: string[]
  model?: string
  maxTurns?: number
  prompt: string
}

const NOTICE_TIMEOUT_MS = 30_000

// the fixed frontmatter of `agents/<role>.md`: one `key: value` per line, then the system prompt
export function parseAgentDefinition(text: string): AgentDefinition {
  const [, frontmatter, body] = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)([\s\S]*)$/.exec(text.replace(/^﻿/, '')) ?? []
  if (frontmatter === undefined || body === undefined) throw new Error('the agent file has no frontmatter')

  const values = new Map<string, string>()
  for (const line of frontmatter.split(/\r?\n/)) {
    const [, key, value] = /^([A-Za-z]+):\s*(.*)$/.exec(line) ?? []
    if (key !== undefined && value !== undefined) values.set(key, value.trim())
  }
  const description = values.get('description')
  const tools = values.get('tools')
  if (!description || !tools) throw new Error('the agent file has no description or tools line')

  const maxTurns = Number(values.get('maxTurns'))
  return {
    description,
    tools: tools.split(',').map(tool => tool.trim()).filter(tool => tool !== ''),
    model: values.get('model'),
    maxTurns: Number.isInteger(maxTurns) && maxTurns > 0 ? maxTurns : undefined,
    prompt: body.trim(),
  }
}

// the role's own definition with the granted tools added and the denied tools withheld
export function variantSpec(role: string, definition: AgentDefinition, tools: string[], deniedTools: string[]): AgentSpec {
  return {
    name: `${role}${VARIANT_SUFFIX}`,
    description: definition.description,
    prompt: definition.prompt,
    tools: [...new Set([...definition.tools, ...tools])],
    ...(deniedTools.length > 0 && { disallowedTools: deniedTools }),
    model: definition.model,
    maxTurns: definition.maxTurns,
  }
}

// registers the variant of every role with a `tools` or `deny` setting; one that fails leaves its role on the base agent
export async function registerVariants($: EngineInterface, cwd: string): Promise<void> {
  variantTypes.clear()
  const files = await readAgentSettings($, cwd)
  for (const role of ROLES) {
    const tools = resolveField(role, 'tools', files) ?? []
    const deniedTools = resolveField(role, 'deniedTools', files) ?? []
    if (tools.length === 0 && deniedTools.length === 0) continue

    try {
      const definition = parseAgentDefinition(await $.fs.read(agentFilePath($.plugin.root, role)))
      const spec = variantSpec(role, definition, tools, deniedTools)
      await $.agent.register(spec)
      variantTypes.set(role, `${AGENT_PREFIX}${spec.name}`)
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error)
      $.ui.toast(`dispatcher: the tools settings of the ${role} agent were not applied, it runs with its own tools (${reason}).`, { timeoutMs: NOTICE_TIMEOUT_MS })
    }
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await registerVariants($, e.cwd)
    return next(e)
  }).catch(($, e, next) => next(e))
}

function agentFilePath(pluginRoot: string, role: string): string {
  const style = pathStyle(pluginRoot)
  if (style === undefined) throw new Error('the plugin folder is not an absolute path')

  return joinPath([...splitPath(pluginRoot, style), 'agents', `${role}.md`], style)
}
