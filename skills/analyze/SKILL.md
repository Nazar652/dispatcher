---
name: analyze
description: Answer questions about a project's behavior or data with verifiable evidence. Supports quick codebase questions and resumable benchmarks or client reports.
argument-hint: "<question or analysis task>"
disable-model-invocation: true
---

# Analyze a project

$ARGUMENTS

Open with the SessionStart header once in chat. Use the current session title and Claude session ID (`${CLAUDE_SESSION_ID}`); if unnamed, label a short task description as a working title. If the runtime provides no ID, say so.

Answer a focused question directly in the main chat using the relevant code, documents or data. Cite the evidence and distinguish observed behavior from inference. A single-turn answer needs no run directory, plan approval or specialist. If the question is empty, ask what the user wants to learn.

## Resumable analysis

When work needs multiple stages, an external input, a specialist, or a deliverable that will be verified separately, keep a checkpoint. Update the phase, status, evidence pointers and next action at each handoff, interruption and delivery. Use the Workflow storage root and Workflow settings sections of the sibling `../dispatch/SKILL.md` for project location and applicable settings. Reading shared policy does not start a development run.

- Create a fresh task slug with a timestamp under `.claude/personal/.dispatcher/runs/`. With native file tools initialize `state.md` (plain `STATUS: RUNNING` header, task ID, title, `Mode: ANALYSIS`, phase, pending action), `task-contract.md` (questions, sources, method and requested deliverable), and `decision-log.md` (material choices and checkpoints). Register `orchestrator-session.json` under the shared Session-scoped role restoration protocol with workflow `analyze` and the current runtime session ID. Show the resumable task ID to the user.
- Start in `ANALYSIS`. Agree on a method only when a choice changes what the result means. For a benchmark, record the cohort, time window, denominator, baseline, and variables held constant where relevant. Identify selection bias and distinguish illustrative examples from population estimates.
- Read authorized sources and analyze local data. Keep scratch scripts and intermediate results in the run's `work/` directory. Leave project source and operational data intact. Honor user-run exports and access boundaries. Record the precise missing input, its owner and the next action as `NEEDS_INPUT` before waiting. Ask only for what is still needed.
- Delegate only when it helps. Use `dispatcher:architect` for a static project or methodology question and `dispatcher:developer` for reproducible calculations or preparing a bounded export. Pass `MODE: ANALYSIS`, question, scope, sources, output location and a fresh role-owned report path. Apply the shared agent settings, continuity, context-budget and report-delivery mechanics, and before the first delegation of each role in a session list that role's active `tools`, `deny` and instructions with their source to the user, as the Agent models section of the sibling `../dispatch/SKILL.md` requires (the list reflects the settings files now, while the `tools` and `deny` in effect are those registered at the start of this session, so a later edit applies only in the next session and a role whose registration failed runs as the base agent). Use the analysis report format in the role instructions. Record agent/task IDs, evidence paths and checkpoint before and after each handoff.
- In `VERIFICATION`, match checks to claims. Trace a factual answer to its source. For material metrics reconcile counts or independently recompute them from the recorded input. For comparisons check the baseline and competing explanations. Save dataset version, filters, calculation and check results sufficient to reproduce important numbers. Use focused independent scrutiny when the result will guide a decision or go to a client.
- In `DELIVERY`, answer each question with evidence, assumptions and material limitations. Verify any requested artifact exists at its agreed destination before marking `DONE`. An inconclusive result can close a question when supported by the evidence. A pending agreed export, check or deliverable keeps the run open. Update state, deactivate the session marker on completion, and return the result or the verified artifact link.

## Moving to implementation

The main chat under /analyze never implements. When the user wants code or configuration changed, including a change the analysis recommends, propose starting `/dispatch` in this session and name the proposed task. Start only on an explicit yes from the user in this chat. A no or an unclear answer starts nothing: say so and continue the analysis without implementing. Consent to move is not plan approval; `/dispatch` keeps its own architecture, plan approval and gates.

On yes, choose the dispatch task ID (Start, step 5 of the sibling `../dispatch/SKILL.md`). A single-turn answer has no run or marker: create none and go straight to the next step. For a resumable run, mark it `DONE` when every question is answered, or `PAUSED` with the pending action when an agreed export, check or deliverable remains, so `/dispatch-resume <analysis-task-id>` can continue it. In that run, record `Handoff: /dispatch <dispatch-task-id>`, the consent and the run and report paths in state.md and decision-log.md. Then set this session's `orchestrator-session.json` `active` to false with native Edit, keeping the file. Never touch another session's registration.

Next read `${CLAUDE_SKILL_DIR}/../dispatch/SKILL.md` and follow it from the top as the active GUIDED workflow under that task ID, substituting its placeholders:

- Task text: the agreed task, the analysis run path, the report or artifact paths holding the conclusions, and a short summary that keeps observed and inferred claims apart. For a single-turn answer, give the conclusions and cited sources inline.
- Session ID: this chat's session ID (`${CLAUDE_SESSION_ID}`), or the one `/dispatch-resume` expanded if this run was resumed there. If there is none, report that automatic restoration is unavailable as dispatch describes, and register nothing.
- Skill directory: the dispatch skill directory.

Dispatch records the analysis paths in its task contract and passes them to its architect.

## Resume

Use the existing run. Read its state, relevant contract sections and latest evidence for the pending action. Apply the Session and agent continuity boundary of `../dispatch-resume/SKILL.md` if a specialist was delegated. Preserve existing registrations and use the current chat's session ID for the greeting. On a correction, record the decision and revisit only affected claims. Continue `ANALYSIS`, `VERIFICATION` or `DELIVERY` at its recorded checkpoint. For a paused or waiting run, process the outstanding input or blocker first. For unfinished cancellation, direct the user to `/dispatch-cancel <task-id>` and leave analysis suspended. Leave `DONE` and `CANCELLED` terminal. If the phase or evidence conflicts, resolve the specific discrepancy before advancing. Never repeat a completed export or external document creation just because the conversation resumed.
