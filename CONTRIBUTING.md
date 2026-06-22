# Contributing

Workspace BatchFlow is implemented phase by phase from `WORKSPACE_BATCHFLOW_CODEX_MASTER_PLAN.md`.

## Workflow

1. Read `AGENTS.md`.
2. Read `docs/EXECUTION_STATE.md`.
3. Read `docs/TASKS.md`.
4. Pick the single `READY` task whose dependencies are `DONE`.
5. Mark only that task `IN_PROGRESS`.
6. Implement within the current phase only.
7. Run the task or phase verification.
8. Update state, task evidence, test matrix, decisions, and session log.
9. Commit locally when verification passes.

## Rules

- Do not commit secrets.
- Do not push unless explicitly requested.
- Do not modify unrelated user changes.
- Do not skip ADRs for architecture decisions.
- Do not begin a later phase before the current phase gate passes.
