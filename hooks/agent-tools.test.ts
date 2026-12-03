import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'
import { parseAgentDefinition, variantSpec } from './agent-tools'

const HOME = '/home/tester'
const PROJECT = '/work/app'
const GLOBAL_FILE = `${HOME}/.claude/personal/.dispatcher/settings.md`
const PROJECT_FILE = `${PROJECT}/.claude/personal/.dispatcher/settings.md`

const AGENT_FILE = [
  '---',
  'name: researcher',
  'description: Answers focused questions: docs, APIs and versions. Use on demand.',
  'tools: Read, Grep, Write, mcp__Claude_Browser__navigate',
  'model: haiku',
  'maxTurns: 30',
  '---',
  '',
  'You are a read-only researcher.',
  '',
  '## Rules',
  '',
  '---',
  'Keep this line.',
  '',
].join('\n')

const definition = parseAgentDefinition(AGENT_FILE)

const settings = (lines: string) => `# Workflow\n\n## Agent models\n\n${lines}\n`

// a session in PROJECT with the given settings files; every agent file is `agentFile`; returns the registered specs and the notices shown
function sessionWorld(on: On, files: Record<string, string>, options: { agentFile?: string, refused?: string[] } = {}) {
  const world = { registered: [] as Record<string, unknown>[], notices: [] as string[] }
  mock.env(on, { HOME })
  on('fs.exists', (_, e) => ({ value: e.path === `${PROJECT}/.git` }))
  on('fs.read', (_, e) => {
    const text = e.path.endsWith('/agents/researcher.md') || e.path.endsWith('/agents/developer.md') || e.path.endsWith('/agents/architect.md')
      ? options.agentFile ?? AGENT_FILE
      : files[e.path]
    if (text === undefined) throw new Error(`missing ${e.path}`)
    return { value: text }
  })
  on('agent.register', (_, e) => {
    if (options.refused?.includes(e.name)) return { deny: `schema refused ${e.name}` }
    world.registered.push(e)
    return { value: { agent: `dispatcher:${e.name}` } }
  })
  on('ui.toast', (_, e) => {
    world.notices.push(e.text)
    return { value: undefined }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  return world
}

const startSession = ($: { session: { start: (input: { cwd: string, surface: null, isInteractive: boolean }) => Promise<unknown> } }) =>
  $.session.start({ cwd: `${PROJECT}/src`, surface: null, isInteractive: false })

test('reads the frontmatter keys, a description with colons, and the prompt after the closing line only', () => {
  expect(definition).toEqual({
    description: 'Answers focused questions: docs, APIs and versions. Use on demand.',
    tools: ['Read', 'Grep', 'Write', 'mcp__Claude_Browser__navigate'],
    model: 'haiku',
    maxTurns: 30,
    prompt: 'You are a read-only researcher.\n\n## Rules\n\n---\nKeep this line.',
  })
  expect(parseAgentDefinition(AGENT_FILE.replace(/\n/g, '\r\n')).tools).toEqual(definition.tools)
})

test('a missing model or a bad maxTurns stays out, and a file without description, tools or frontmatter is refused', () => {
  const bare = parseAgentDefinition('---\ndescription: d\ntools: Read\nmaxTurns: many\n---\nPrompt')
  expect(bare).toEqual({ description: 'd', tools: ['Read'], model: undefined, maxTurns: undefined, prompt: 'Prompt' })

  expect(() => parseAgentDefinition('---\ntools: Read\n---\nPrompt')).toThrow('no description or tools')
  expect(() => parseAgentDefinition('---\ndescription: d\n---\nPrompt')).toThrow('no description or tools')
  expect(() => parseAgentDefinition('You are an agent.')).toThrow('no frontmatter')
})

test('the variant copies the role and adds the tools once, with denied tools only when there are some', () => {
  expect(variantSpec('researcher', definition, ['Bash', 'Read', 'mcp__sentry__*'], [])).toEqual({
    name: 'researcher-custom',
    description: definition.description,
    prompt: definition.prompt,
    tools: ['Read', 'Grep', 'Write', 'mcp__Claude_Browser__navigate', 'Bash', 'mcp__sentry__*'],
    model: 'haiku',
    maxTurns: 30,
  })

  const denying = variantSpec('researcher', definition, [], ['WebFetch'])
  expect(denying.tools).toEqual(definition.tools)
  expect(denying.disallowedTools).toEqual(['WebFetch'])
  expect('disallowedTools' in variantSpec('researcher', definition, ['Bash'], [])).toBe(false)
})

test('session start registers a variant for each role with tools or deny, and none for the others', async ($, on) => {
  const world = sessionWorld(on, {
    [GLOBAL_FILE]: settings('- researcher: tools=mcp__sentry__*\n- architect: deny=Grep'),
    [PROJECT_FILE]: settings('- developer: tools=Bash,mcp__x__y deny=WebFetch\n- code-reviewer: model=haiku'),
  })
  await startSession($)

  expect(world.registered.map(spec => spec.name)).toEqual(['architect-custom', 'developer-custom', 'researcher-custom'])
  expect(world.registered[0]).toMatchObject({ tools: definition.tools, disallowedTools: ['Grep'] })
  expect(world.registered[1]).toMatchObject({ tools: [...definition.tools, 'Bash', 'mcp__x__y'], disallowedTools: ['WebFetch'] })
  expect(world.registered[2]).toMatchObject({ tools: [...definition.tools, 'mcp__sentry__*'], prompt: definition.prompt })
  expect(world.notices).toEqual([])
})

test('a project none removes the global grant', async ($, on) => {
  const world = sessionWorld(on, {
    [GLOBAL_FILE]: settings('- researcher: tools=Bash deny=WebFetch\n- developer: tools=Bash'),
    [PROJECT_FILE]: settings('- researcher: tools=none deny=none'),
  })
  await startSession($)
  expect(world.registered.map(spec => spec.name)).toEqual(['developer-custom'])
})

test('settings without tools or deny register nothing and show no notice', async ($, on) => {
  const world = sessionWorld(on, { [PROJECT_FILE]: settings('- developer: model=haiku context=60000') })
  await startSession($)
  expect(world.registered).toEqual([])
  expect(world.notices).toEqual([])
})

test('a refused registration shows one notice with the role and the reason, and the other roles still register', async ($, on) => {
  const world = sessionWorld(
    on,
    { [PROJECT_FILE]: settings('- architect: tools=Bash\n- developer: tools=Bash') },
    { refused: ['architect-custom'] },
  )
  await startSession($)

  expect(world.registered.map(spec => spec.name)).toEqual(['developer-custom'])
  expect(world.notices).toHaveLength(1)
  expect(world.notices[0]).toContain('architect')
  expect(world.notices[0]).toContain('schema refused architect-custom')
})

test('an unreadable agent file shows a notice and registers nothing for that role', async ($, on) => {
  const world = sessionWorld(on, { [PROJECT_FILE]: settings('- manual-tester: tools=Bash') })
  await startSession($)
  expect(world.registered).toEqual([])
  expect(world.notices).toHaveLength(1)
  expect(world.notices[0]).toContain('manual-tester')
})

test('a malformed agent file shows a notice and registers nothing for that role', async ($, on) => {
  const world = sessionWorld(on, { [PROJECT_FILE]: settings('- researcher: tools=Bash') }, { agentFile: 'no frontmatter here' })
  await startSession($)
  expect(world.registered).toEqual([])
  expect(world.notices[0]).toContain('no frontmatter')
})
