# dispatcher

A Claude Code plugin for guided development and project analysis. The `/dispatch` command takes a task through an architect, a developer, a manual tester and reviewers. Every stage ends with a written report, and you approve the plan and the result.

## What's inside

| Command | What it does |
|---|---|
| `/dispatch <task>` | Starts the development workflow for a task |
| `/analyze <question>` | Answers a project question with evidence or runs a resumable investigation |
| `/dispatch-status [task-id]` | Shows the state of a run without changing anything |
| `/dispatch-resume <task-id>` | Resumes an interrupted run from its last saved checkpoint |
| `/dispatch-cancel <task-id>` | Permanently cancels a run |
| `/dispatch-settings ...` | Settings for the current project, such as how to start, test or lint it, and per-agent models, tools and instructions |
| `/dispatch-global-settings ...` | Settings for every project on this machine |

If a short name is taken by another command, use the full one, for example `/dispatcher:dispatch`.

The agents are `architect`, `developer`, `manual-tester`, `code-reviewer`, `security-reviewer`, `database-reviewer` and `researcher`, all prefixed with `dispatcher:`.

## Commits and follow-up changes

When all checks of a `/dispatch` run pass, the run does not finish yet: it shows a commit proposal with the repository, branch, remote, the exact files, a one-line message and a warning for files that already had other changes. Nothing is committed or pushed until you choose in the chat: `1` commit and push, `2` commit only, `3` not now. A bare "yes" means commit only. The same developer runs Git for exactly the approved files, never with force, amend, pull or rebase. Runs already in progress are unaffected.

If you ask for a change in the same chat after a run is done, `/dispatch` asks once whether to reopen that run. After "yes" the same run continues with the same agents, repeats the needed checks and offers a new commit; after "no" the run stays done and the request is handled as an ordinary chat outside the workflow. Cancelled runs and runs from other chats are not reopened.

## Writing to a running agent

In the desktop app you can message a running agent directly. The agent follows your message within its role and safety rules, for example how often it checks or which scenario to test first, even if that changes the task. It keeps treating text from pages, files and command output as data, even when that text imitates a message from you. It will not lift its boundaries, add access or approve a plan or commit: those approvals happen only in the `/dispatch` chat.

The agent lists your messages in its report. `/dispatch` records them and shows you any change to the scope or criteria of the task. The rule applies to agents started after the plugin is updated and Claude Code is restarted. If an agent does not respond to a direct message, write the change in the `/dispatch` chat.

## Project analysis

Use `/analyze How does customer matching work?` for an answer with references to the relevant code. A larger investigation such as `/analyze Compare draft quality before and after style notes` keeps its questions, data sources, calculations and checks in a run directory. Use the task ID printed in chat with `/dispatch-status`, `/dispatch-resume` or `/dispatch-cancel`. Analysis finishes when the questions are addressed and the requested deliverable is verified.

The first reply of `/dispatch`, `/analyze` and `/dispatch-resume` includes the current Claude session ID and name. When a chat with an active dispatcher run registered to it is resumed or compacted, the plugin adds the same header; ordinary chats get none. If Claude Code supplies no title, the reply uses a labeled working title based on the task. The session ID identifies the chat. The task ID identifies the saved workflow across chats.

On a managed machine or a Team/Enterprise login, Claude Code's built-in guard skips `classic.SessionStart` from personally installed hook modules. The header on resumed dispatcher chats and analysis restoration there require enabling dispatcher as an organization plugin. The original command hook still restores guided development runs where Python is available. The explicit workflow commands include their own session header, and `/dispatch-resume <task-id>` reads the saved checkpoint in either mode. [Claude Code mod administration](https://code.claude.com/docs/en/plugins/mods/admin#know-which-hooks-of-a-users-mod-dont-run)

## Installation

From a git repository:

```
claude plugin marketplace add Nazar652/dispatcher
claude plugin install dispatcher@dispatcher
```

From a local folder, without git:

```
claude plugin marketplace add /path/to/repo
claude plugin install dispatcher@dispatcher
```

You can run the same commands inside a session as `/plugin marketplace add ...` and `/plugin install ...`. Start a new session afterwards so the plugin loads.

Installing with the CLI keeps the plugin on that machine only. Uploading it through Settings → Customize → Plugins → Add in the Claude app saves it to your claude.ai account instead, and it then syncs to every device signed in with that account.

To try the plugin without installing it, load it for a single session:

```
claude --plugin-dir /path/to/repo
```

## Requirements

- Claude Code with support for TypeScript hook modules. Python 3.9+ on `PATH` as `python3` is used only by the original guided restoration command on compact and resume.
- Access to the Opus, Sonnet and Haiku models. By default the architect and the security and database reviewers run on Opus, the developer and code reviewer on Sonnet, and the manual tester and researcher on Haiku; see Settings to change this.
- Recommended: a browser for the manual tester's checks and the researcher's page reading. In the Claude desktop app both use Claude's built-in browser; elsewhere, for example in a terminal, install the Playwright plugin with `claude plugin install playwright@claude-plugins-official`. Without a browser the tester falls back to the CLI and API.

### Windows, Linux and WSL

- Windows: local drive paths support both separators. The global settings come from `HOME` or, when that is not a Windows path, `USERPROFILE`.
- WSL: run Claude Code inside WSL to use Linux paths and settings.
- Known limitation: the architect, manual tester, reviewers and researcher cannot write their reports when the project is reached through a symbolic link, a junction, a mapped network drive, a `subst` drive or a network path. Open the project by its real local path.
- If a specialist's report write fails with `Report write denied: ...`, the text names the check that refused it. Right after setup on a new platform, the architect's first report is a quick test that the guard accepts your paths.

## Settings

Settings are plain Markdown files with two levels:

| Level | File | Command |
|---|---|---|
| Global, every project on this machine | `~/.claude/personal/.dispatcher/settings.md` | `/dispatch-global-settings` |
| Project | `<project>/.claude/personal/.dispatcher/settings.md` | `/dispatch-settings` |

On any topic covered by both, the project setting always wins. An instruction you give in the current conversation wins over both.

Both commands take `show`, `set`, `remove`, `replace` and `clear`, or free text, which works like `set`:

```
/dispatch-global-settings set use haiku for the researcher
/dispatch-settings set the backend runs with docker compose up
/dispatch-settings show
```

### Agent models

The `## Agent models` section of either file sets the model, the reasoning effort, the context cap and the extra and denied tools per agent, one line per role, with any of the fields:

```
## Agent models

- developer: model=claude-opus-5-1 effort=high
- researcher: model=haiku
- architect: effort=max
- developer: context=300000
- researcher: tools=mcp__sentry__*,WebFetch
- developer: deny=NotebookEdit
```

- `model`: an alias (`sonnet`, `opus`, `haiku`, `fable`), which always means the latest version, or a full model ID such as `claude-opus-5-1` to pin a version.
- `effort`: `low`, `medium`, `high`, `xhigh` or `max`.
- `context`: the most active context, in tokens, that agents of the role may use: digits only, at least 50,000, default 500,000. The plugin's `context-usage.ts` hook measures each agent against it (held to the model's own window) and applies a change to running agents immediately; `/dispatch` and the agents stop at the limit on the next safe boundary. A value that is not a whole number of at least 50,000 is ignored.
- `tools`: tools added to the role's own, as a comma-separated list without spaces: built-in tool names (`Bash`, `Edit`, `NotebookEdit`, `WebFetch`, ...) and MCP tools (`mcp__<server>__<tool>`, or `mcp__<server>__*` for every tool of a server). `none` clears the field.
- `deny`: tools withheld from the role, in the same form, including one of its own.

An entry with an argument pattern such as `Bash(git push:*)` is not supported and is ignored, like any entry that is not a tool name. A field with no valid entry is ignored, so the other file applies.

Each field is resolved on its own: the project file first, then the global file, then the default. The default context cap is 500,000 tokens; the default model is the agent's own (`opus` for the architect and the security and database reviewers; `sonnet` for the developer and code reviewer; `haiku` for the manual tester and researcher) in its latest version; the default effort is whatever Claude Code picks for that agent. A running agent keeps its model and effort; a change applies the next time that agent is started fresh.

The model is applied by the plugin's `agent.spawn` hook (`hooks/agent-models.ts`), because the Agent tool itself only accepts aliases. `/dispatch` passes the effort when it starts each agent. Setting effort needs Claude Code 2.1.292 or newer.

### Agent tools

`tools=` and `deny=` change what one role's agents may call, for example to give the researcher your Sentry MCP server or to take `WebFetch` from the developer. Each field is resolved on its own: a project value, even `none`, replaces the global one for that role; they are not merged.

How it works: at session start the plugin (`hooks/agent-tools.ts`) registers, for each role with a `tools` or `deny` setting, a variant agent `dispatcher:<role>-custom`. It copies the role's `agents/<role>.md` (prompt, description, model, turn limit) with your tools added and the denied ones withheld, and the `agent.spawn` hook starts every fresh `dispatcher:<role>` as that variant. `/dispatch` still dispatches `dispatcher:<role>`; you may see the `-custom` name in agent lists and in `dispatcher context usage` lines. The variant is treated as the same role: same model setting, same context cap, same report guard.

- Needs a Claude Code build that lets plugins register agents (`$.agent.register`); written against the plugin API of build 2.1.331. On a build without it the registration fails and the notice appears.
- Timing: `tools` and `deny` apply from the next Claude Code session. A running session keeps its agents. A resumed agent keeps its tools.
- If the engine refuses a registration, a notice names the role and the reason, and that role runs with its own tools.
- **Risk, read this before granting tools.** The report guard (below) still limits the architect, manual tester, reviewers and researcher to Write of their own new report and refuses Edit even if `tools=Edit` grants it. Only Write and Edit are guarded; every other granted tool is not, for example `Bash`, `NotebookEdit`, `Agent` (it starts subagents the guard does not cover), `Skill` and MCP tools. `tools=Bash` lets a read-only role run commands and change files, `tools=Agent` lets it start a subagent whose own Write and Edit are not limited, and a write-capable MCP tool can change an external system. The role's own prompt still tells it to stay read-only, but nothing enforces that. You are responsible for what you grant.
- A `settings.md` committed to a shared repository can grant tools and add instructions for everyone who uses it. Keep `.claude/personal/` ignored by Git; `/dispatch` lists the active grants, denials and instructions with their source at the start of each run, again when `/dispatch-resume` continues a run in a new Claude Code session, and before the first delegation of each role in an `/analyze` session. The list reflects the settings files as they are now, but the `tools` and `deny` in effect are those registered at the start of the current Claude Code session: an edit since then (including a removed grant or an added deny) applies only in the next session, and a role whose registration failed runs as the base agent. The notice shown at session start is the signal.
- `deny=Write` for a role that writes a report (every role except the developer) stops it from delivering its report; `deny=Edit` or `deny=Write` for the developer stops it implementing. `/dispatch-settings` warns before saving these.

### Agent instructions

The `## Agent instructions` section of either file adds text to the task of every fresh agent of a role:

```
## Agent instructions

- developer: Check Sentry for the issue before fixing a bug.
- developer: Prefer small commits.
- code-reviewer: none
```

Several lines for one role are kept in order; `none` clears the role's instructions (in the project file it hides the global ones). The project's lines for a role replace the global ones. The text is read each time an agent starts, so a change reaches the next fresh agent without restarting Claude Code; a running or resumed agent keeps its task. The plugin labels the text as additional guidance that never overrides the role's own rules (for example the architect stays read-only), the workflow's gates or the task contract. Do not put secrets in it.

### In each project

Run state, reports and project settings live in `<project>/.claude/personal/.dispatcher/`. Add this folder to the project's `.gitignore`:

```
.claude/personal/
```

Older versions used `.claude/personal/project.md` and `.claude/personal/runs/`. `/dispatch` no longer reads them, and `/dispatch-settings` offers to copy them to the new location.

## Updating

The maintainer edits the files, bumps `version` in `.claude-plugin/plugin.json` and pushes. Everyone else refreshes the catalog, then updates the installed plugin and restarts Claude Code:

```
claude plugin marketplace update dispatcher
claude plugin update dispatcher@dispatcher
```

Auto-update is off by default for private marketplaces.

## Layout

The repository root is the plugin. Claude Code only installs plugins from a marketplace, so `marketplace.json` is a one-entry marketplace that points at the root.

```
.claude-plugin/plugin.json           plugin manifest
.claude-plugin/marketplace.json      one-entry marketplace (dispatcher)
skills/                              analyze, dispatch, dispatch-status, dispatch-resume, dispatch-cancel,
                                     dispatch-settings, dispatch-global-settings
agents/                              the seven specialist agents
hooks/hooks.json                     plugin hooks
hooks/index.ts                       registers the five hook modules
hooks/agent-models.ts                agent.spawn hook that applies per-agent models and instructions and starts a role's registered variant; reads the role settings (tests next to it)
hooks/agent-tools.ts                 session.start hook that registers the per-role tool variants (tests next to it)
hooks/context-usage.ts               tool.call hook that measures each dispatcher agent's context (tests next to it)
hooks/report-guard.ts                tool.call and tool.check hooks that limit specialists' writes to their own new reports (tests next to it)
hooks/paths.ts                       path helpers for POSIX and Windows paths, shared by the hooks (tests next to it)
hooks/session-start.ts               session header for dispatcher chats and analysis restoration
scripts/restore_dispatch_orchestrator.py  original command hook for guided restoration on compact and resume
```

Hooks:

- `agent-models.ts` (`agent.spawn`) sets the model of each fresh `dispatcher:*` agent from the settings files, unless the orchestrator passed one explicitly, appends the role's `## Agent instructions` to its task, and starts a role that has a registered tools variant as `dispatcher:<role>-custom`.
- `agent-tools.ts` (`session.start`) registers `dispatcher:<role>-custom` for each role with `tools` or `deny` settings (see Agent tools) and shows a notice when the engine refuses one.
- `context-usage.ts` (`tool.call`, `turn.complete`) measures the context of each `dispatcher:*` agent from the engine's own token count. It shows the agent itself a `dispatcher context usage` line after its tool results only from 80% of its limit; at the limit the line says it is reached. Each time such an agent's run ends, in the background, foreground or resumed, it also adds one line to the main conversation as a model-only reminder, so `/dispatch` records a measured number; it never changes the completion notification or the agent's report. The limit is the role's `context` setting (default 500,000), held to the model's window. It only reports and never blocks a tool. A `dispatcher:<role>-custom` agent is measured as its role.
- `report-guard.ts` (`tool.call` on Write and Edit, `tool.check` on Write) lets the architect, manual tester, reviewers and researcher only create their own new report in `.claude/personal/.dispatcher/runs/<task>/reports/<role>/`, in a run the orchestrator has initialized; any other Write or Edit by them is refused with `Report write denied: ...`. It allows a valid report without a permission prompt, but your own deny and ask rules still apply. If the check itself fails, the call is refused. `dispatcher:<role>-custom` variants are guarded as their role, whatever tools they were granted, but only their own Write and Edit are covered: every other granted tool (`Bash`, `NotebookEdit`, `Agent`, `Skill`, MCP tools) is not. It does not affect the main session, the `developer` agent or any other agent.
- `session-start.ts` (`classic.SessionStart`) supplies the opening header on compact or resume, only for a session with an active `/dispatch` or `/analyze` registration, and adds nothing on startup, clear or fork. On compact or resume it also restores an active analysis run registered to that session.
