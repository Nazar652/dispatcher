---
name: dispatch-settings
description: Creates, displays, and updates project-level settings for the /dispatch multi-agent workflow, including per-agent models, context caps, extra or denied tools and extra instructions. Project settings always override the machine-wide settings managed by /dispatch-global-settings.
argument-hint: "[show|set|remove|replace|clear] [project instructions]"
disable-model-invocation: true
allowed-tools: Read Glob Grep Bash(git rev-parse --show-toplevel) Bash(git -C * check-ignore -- .claude/personal/.dispatcher/settings.md)
---

# Project development workflow settings

Manage project-specific instructions for `/dispatch`.

Invocation:

`/dispatch-settings $ARGUMENTS`

Store settings only in:

`<project-root>/.claude/personal/.dispatcher/settings.md`

Machine-wide settings live in `~/.claude/personal/.dispatcher/settings.md` and are managed only by `/dispatch-global-settings`. Never modify that file from this skill. On any topic covered by both files, project settings always win.

Do not modify a project or global `CLAUDE.md`. This keeps these instructions scoped to the multi-agent development workflow.

## Supported usage

Examples:

`/dispatch-settings show`

`/dispatch-settings In this project the backend runs with docker compose and the frontend with npm run dev.`

`/dispatch-settings set Do not run tests or linters without separate permission.`

`/dispatch-settings set use claude-opus-5-1 with high effort for the developer agent`

`/dispatch-settings set give the researcher the sentry MCP tools`

`/dispatch-settings set the developer must check Sentry before fixing a bug`

`/dispatch-settings remove the rule about running pytest`

`/dispatch-settings replace Use only the instructions below: ...`

`/dispatch-settings clear`

If the first argument is not a recognized operation, treat all arguments as a `set` operation.

If no arguments are provided:

1. Show the current settings if they exist.
2. Ask the human what should be added, changed, or removed.
3. Do not modify anything until the human responds.

## Resolve the project root

Prefer the Git repository root:

`git rev-parse --show-toplevel`

If the command succeeds, use its canonical result as `<project-root>`.

If the current directory is not inside a Git repository:

1. Look for a unique nearest ancestor containing `.claude/personal/.dispatcher/settings.md`.
2. If found, show the resolved root and use it.
3. Otherwise propose the current working directory and ask the human to confirm it as the project root.

Never silently use the global user directory such as `~/.claude` or `C:\Users\<user>\.claude` as the project root.

Resolve and display the absolute target path before writing.

## Git-ignore check

For a Git repository, check whether the target is ignored:

`git -C "<project-root>" check-ignore -- .claude/personal/.dispatcher/settings.md`

If the target is ignored, continue.

If the target is not ignored:

1. Warn that project workflow settings may appear in Git.
2. Ask whether to continue.
3. Do not modify `.gitignore` automatically.
4. Do not run `git add`, `git commit`, or `git push`.

The human may intentionally commit the file in another project, but this must be an explicit decision.

## File creation

If `.claude/personal/.dispatcher/` does not exist, create only that exact directory under the confirmed project root.

Create `settings.md` with these headings:

- `# Project development workflow`
- `## Project facts`
- `## Setup and services`
- `## Development and verification`
- `## Manual testing`
- `## Constraints and prohibited actions`
- `## Environment`
- `## Agent models`
- `## Agent instructions`
- `## Additional notes`

Include this introductory text:

`Managed through /dispatch-settings.`

`These instructions apply only to /dispatch.`

Populate only sections supported by human-provided information.

Do not invent commands, paths, ports, dependencies, services, credentials, or architecture facts.

Use `Write` or `Edit` for the exact settings file. These tools are intentionally not pre-approved in frontmatter; normal session permission rules apply.

## Agent models

The `## Agent models` section holds one line per specialist role with any of the fields `model`, `effort`, `context`, `tools` and `deny`, for example:

- `- developer: model=claude-opus-5-1 effort=high`
- `- researcher: model=haiku`
- `- architect: effort=max`
- `- developer: model=sonnet context=300000`
- `- researcher: tools=mcp__sentry__*,WebFetch`
- `- developer: deny=NotebookEdit`

Valid roles: `architect`, `developer`, `manual-tester`, `code-reviewer`, `security-reviewer`, `database-reviewer`, `researcher`. Valid `model` values: the aliases `sonnet`, `opus`, `haiku`, `fable` (always the latest version), or a full model ID starting with `claude-` (a pinned version). Valid `effort` values: `low`, `medium`, `high`, `xhigh`, `max`. Valid `context` values: the maximum active context of that role's agents as a whole number of tokens written in digits only, at least 50,000 (a smaller cap would leave no room for a fresh agent); the default is 500,000. Valid `tools` and `deny` values: a comma-separated list without spaces of tool names, each a built-in tool name (`Bash`, `Edit`, `Write`, `NotebookEdit`, `WebFetch`, ...) or an MCP tool name (`mcp__<server>__<tool>`, or `mcp__<server>__*` for every tool of that server), or `none`. `tools` adds tools to the role's own; `deny` withholds tools from it, including one of its own.

Translate requests such as "use opus 5.1 for the developer with high reasoning" or "limit the developer's context to 300k" (`context=300000`) into this exact form; ask when a version is ambiguous instead of guessing an ID. Refuse any other role or value and list the valid ones. A full model ID is checked only for its form here; tell the human that a mistyped ID fails when that agent is started. A field left out falls back to the other settings file, then to the default: the agent's own model in its latest version, the effort Claude Code chooses, and a context cap of 500,000 tokens. When a role line is changed, keep the fields of that line the request does not mention.

### Tools: validation, warnings and timing

Translate requests such as "give the researcher the sentry MCP tools" (`tools=mcp__sentry__*`), "the developer must not use WebFetch" (`deny=WebFetch`) or "remove the researcher's extra tools" (`tools=none`) into this form. Ask for the exact MCP server and tool names when the request does not give them; do not guess them. Refuse an entry that is not a tool name, in particular one with an argument pattern such as `Bash(git push:*)` (it is not supported), and show the valid forms. `none` clears the field for that role in this file, so a project line `tools=none` also cancels the global grant; a field with no valid entry is ignored and the other file applies. The project value of a field replaces the global value for that role; it is not merged.

Before saving, warn plainly and ask for confirmation in these cases:

- Any `tools` entry for the architect, manual tester, code reviewer, security reviewer, database reviewer or researcher: the report guard still lets these roles Write only their own new report and refuses Edit even when it is granted, but only Write and Edit are guarded: every other granted tool is not, for example `Bash`, `NotebookEdit`, `Agent` (it starts subagents the guard does not cover), `Skill` and MCP tools. With `Bash`, for example, a read-only role can change files, and with `Agent` it can start a subagent that does; the role's own prompt rules still apply, but nothing enforces them. Granting any tool is the user's responsibility.
- `deny` of `Write` for a role that writes a report (every role except the developer): the role then cannot write its report and its run fails.
- `deny` of `Edit` or `Write` for the developer: the developer cannot implement the task.
- A project file that is not ignored by Git (see the Git-ignore check): a committed `settings.md` grants tools and adds instructions for everyone who uses the repository.

Timing: `tools` and `deny` take effect in the next Claude Code session, not in a running one, because the plugin registers the changed agents at session start; tell the human to restart Claude Code. `show` and `/dispatch` list the settings files as they are now, but the `tools` and `deny` in effect are those registered at the start of the current Claude Code session, so an edit since then (including a removed grant or an added deny) applies only in the next session, and a role whose registration failed runs as the base agent; the notice shown at session start is the signal. A role with such a setting runs as `dispatcher:<role>-custom` (same prompt, model and limits), which may show in agent lists and usage lines. If the engine refuses the registration, the plugin shows a notice and the role runs with its own tools.

## Agent instructions

The `## Agent instructions` section holds lines `- <role>: <text>` that the plugin appends to the task of every fresh agent of that role, for example:

- `- developer: Check Sentry for the issue before fixing a bug.`
- `- code-reviewer: Flag any change to the public API.`

Valid roles are the same seven as above. Several lines for one role are kept in order; `- <role>: none` clears the role's instructions (in the project file it also hides the global ones). The project's instructions of a role replace the global ones for that role; they are not merged. Translate requests such as "the developer must check Sentry first" into one such line, and keep each instruction to one line.

Tell the human these instructions are added guidance: they never override the role's own rules (for example the architect stays read-only), this workflow's gates or the task contract. They are read at each agent start, so they apply to the next fresh agent without a restart, but not to an agent that is already running or resumed. Never put secret values in them (see Secret handling).

## Show operation

For `show`:

1. Resolve the project root.
2. Read the project `settings.md` if it exists and display its contents, or report `NO_PROJECT_SETTINGS`.
3. Read `~/.claude/personal/.dispatcher/settings.md` if it exists and list which of its settings this project overrides, or report `NO_GLOBAL_SETTINGS`.
4. Show the effective model, effort, context cap, extra tools, denied tools and instructions per agent role and where each comes from (`project`, `global`, or `default`). Mark `tools` and `deny` that apply only from the next Claude Code session.
5. Do not create or modify files.

## Set operation

For `set`, or free-form arguments without an explicit operation:

1. Read the existing file when present.
2. Interpret the human text as authoritative project workflow information.
3. Place each instruction in the most relevant section.
4. Preserve unrelated existing settings and useful formatting.
5. Update an existing instruction instead of creating a duplicate.
6. Save the result without separate approval when the update is additive and unambiguous.
7. Show a concise summary of what was added or changed.

If new information materially contradicts an existing instruction, show the conflict and ask the human which version should remain.

Do not silently combine incompatible commands or constraints.

## Remove operation

For `remove`:

1. Find the instruction described by the human.
2. If exactly one setting clearly matches, remove only that setting.
3. If multiple settings may match, show them and ask which one to remove.
4. Preserve all unrelated content.
5. Remove empty duplicate headings, but preserve the standard document structure.

Do not delete the entire settings file through `remove`.

## Replace operation

`replace` discards existing project settings and replaces them with the supplied instructions.

Because this can remove important setup and safety information:

1. Show a short summary of what will be replaced.
2. Ask for explicit confirmation.
3. Preserve the old file until confirmation is received.
4. After confirmation, write the new structured settings.
5. Report which previous sections were removed.

## Clear operation

`clear` resets the settings file to the basic empty structure.

It does not delete the file.

Before clearing:

1. Show that existing settings will be removed.
2. Ask for explicit confirmation.
3. Do nothing if confirmation is not received.

## Secret handling

Never store secret values in `settings.md`, even when `.claude/` is ignored by Git.

Do not store:

- passwords
- access tokens
- API keys
- private keys
- connection strings containing credentials
- session cookies
- recovery codes

This covers `## Agent instructions` lines and tool names too.

The file may safely contain:

- environment-variable names
- secret-manager references
- instructions explaining how a human provides credentials
- non-secret service URLs
- required permission or scope names

If the human pastes a credential value:

1. Do not write it to disk.
2. Explain which environment-variable name or secret reference can be stored instead.
3. Recommend rotating the credential if it was exposed unintentionally.

## Scope of stored information

Appropriate settings include:

- project architecture facts
- important directories and entry points
- dependency-installation procedure
- Docker or service startup procedure
- backend and frontend startup commands
- automated verification commands
- instructions to skip particular tests or linters
- manual browser-testing steps
- required Playwright setup
- known ports and local URLs
- generated-file rules
- prohibited operations
- environment-variable names
- project-specific acceptance criteria
- cleanup procedures
- platform-specific instructions

Record commands as instructions only. Do not execute setup, Docker, builds, tests, linters, migrations, browsers, or cleanup commands while running `/dispatch-settings`.

Do not invoke agents.

## Legacy files

Earlier versions of this workflow stored project settings in `.claude/personal/project.md` (optionally overridden by `.claude/personal/project.local.md`) and run state in `.claude/personal/runs/`. `/dispatch` no longer reads them.

If any of these exist under the project root:

1. Tell the human which ones were found.
2. Offer to copy them: merge the non-secret contents of `project.md` and then `project.local.md` (the local file wins on conflicts) into `.claude/personal/.dispatcher/settings.md`, and copy `runs/` to `.claude/personal/.dispatcher/runs/`.
3. Show the conflicts and the target paths, and act only after explicit confirmation.
4. After a confirmed copy, leave the old files in place and tell the human they can delete them; never delete them yourself.

## Effect on workflow runs

A project instruction may explicitly skip individual tests, linters, formatters, type checkers, or all automated checks.

Future `/dispatch` runs must record each such omission as `SKIPPED_BY_PROJECT_POLICY`, including its policy source and residual risk. A skipped check is never reported as `PASS`.

Updated settings automatically apply to future `/dispatch` runs. A changed `tools` or `deny` applies only from the next Claude Code session (see Tools: validation, warnings and timing). A changed `context` cap in `## Agent models` is the other exception: the plugin hook reads the settings files on every measurement, so it applies at once, including to running agents, and the run's recorded value follows the limit in the latest plugin line. A changed `model`, `effort` or instruction applies only when that role is next created fresh.

All run paths below are relative to the resolved `<project-root>`. Workflow state belongs only in `<project-root>/.claude/personal/.dispatcher/runs/`, never at the repository top level or in the global user-level `~/.claude` directory.

An existing run may already contain a frozen copy at:

`.claude/personal/.dispatcher/runs/<task-id>/project-context.md`

Do not silently rewrite active-run state.

To apply new settings to an existing paused run (a changed `context` cap already applies through the plugin hook; resuming only refreshes the recorded value), tell the human to use:

`/dispatch-resume <task-id> apply the updated project settings`

The resume orchestrator must record the change, refresh the resolved project context, and invalidate any affected gates.

## Safety boundaries

Modify only:

`<confirmed-project-root>/.claude/personal/.dispatcher/settings.md`

and, only after explicit confirmation under Legacy files, create `<confirmed-project-root>/.claude/personal/.dispatcher/runs/` contents copied from the legacy run directory.

Do not modify:

- source code
- tests
- dependency files
- lockfiles
- Git configuration
- `.gitignore`
- the global settings file `~/.claude/personal/.dispatcher/settings.md`
- global skills
- agent definitions
- workflow run state
- `CLAUDE.md`
- deployment configuration

Do not stage, commit, push, publish, deploy, or invoke another skill automatically.

## Result report

Report:

- confirmed project root
- absolute settings path
- requested operation
- whether the file was created or updated
- sections changed
- whether the target is ignored by Git
- detected conflicts or unresolved questions
- whether an existing active run needs its project-context refreshed
