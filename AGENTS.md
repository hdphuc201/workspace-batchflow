# Workspace BatchFlow Agent Guide

## Product Goal

Workspace BatchFlow is a Chrome extension for collecting Google Workspace files from open browser tabs, inspecting their internal items, safely duplicating them, translating or exporting them in batches, and returning reviewable results.

Source of truth order:

1. Current user request.
2. This file.
3. `docs/EXECUTION_STATE.md`.
4. `docs/TASKS.md`.
5. `WORKSPACE_BATCHFLOW_CODEX_MASTER_PLAN.md`.
6. `docs/DECISIONS.md` and `docs/adr/`.
7. Code and tests.
8. `docs/SESSION_LOG.md`.

Do not rely on chat history as the only source of truth.

## Repo Layout

- `WORKSPACE_BATCHFLOW_CODEX_MASTER_PLAN.md`: full product and roadmap source.
- `docs/`: durable product, architecture, task, state, risk, test, and release records.
- `docs/adr/`: architecture decision records.
- Future extension code belongs under the structure defined by the current phase plan.

## Current Commands

Current scaffold commands:

- Install: `pnpm install`.
- TypeScript check: `pnpm run compile`.
- Build: `pnpm run build`.
- Dev smoke: `pnpm run dev` and terminate the process after confirming WXT starts.
- Always also run `git diff --check` before checkpointing.

## Architecture Rules

- Implement one phase at a time.
- Do not start Phase 1 until Phase 0 is committed and `docs/EXECUTION_STATE.md` marks `P01-T01` as the exact next action.
- Use WXT, Manifest V3, React, strict TypeScript, pnpm, Tailwind CSS, Zustand, Zod, IndexedDB, `chrome.storage`, `chrome.identity`, and `chrome.sidePanel` unless an ADR changes this.
- Distinguish browser tabs from internal items everywhere.
- Background service worker is not long-lived; all jobs must persist recoverable state.

## Security Rules

- Never commit API keys, OAuth tokens, client secrets, private credentials, or sensitive user content.
- Use placeholders only in examples.
- Prefer least-privilege Chrome and Google API scopes.
- Redact secrets from logs, diagnostics, manifests, and state files.
- Do not modify source Workspace files by default.

## State Protocol

- Exactly one main task may be `IN_PROGRESS` at a time.
- Update `docs/TASKS.md`, `docs/EXECUTION_STATE.md`, and `docs/SESSION_LOG.md` for task progress.
- Record architecture decisions in `docs/DECISIONS.md` or an ADR.
- Before context compaction or handoff, checkpoint exact next action, known failures, and verification status.

## Token-efficient execution

- Repository state files are the source of truth.
- Read only:
  - the current section of `docs/EXECUTION_STATE.md`;
  - the relevant task in `docs/TASKS.md`;
  - the latest entry in `docs/SESSION_LOG.md`;
  - files directly related to the current task.
- Do not reread the full master plan unless the current task is ambiguous or explicitly requires it.
- Do not read all ADRs, risks, decisions, or test documentation by default.
- Use `rg` and targeted file reads instead of opening large files completely.
- Work on one clearly scoped task per session.
- Run targeted tests during implementation.
- Run the full quality gate only:
  - when closing a phase;
  - before a pull request;
  - after changes to shared auth, messaging, storage, build, or deployment infrastructure.
- Do not update every Markdown state file after small fixes.
- For ordinary tasks, update only:
  - `docs/EXECUTION_STATE.md`;
  - the relevant entry in `docs/TASKS.md`.
- Update `docs/SESSION_LOG.md` only when:
  - a task is completed;
  - a meaningful blocker or architecture decision appears;
  - the session ends at a checkpoint.
- Update `docs/TEST_MATRIX.md` only when test coverage or manual verification requirements change.
- Update ADRs only when an architecture decision changes.
- Update `docs/RISKS.md` only when a risk is added, resolved, or materially changed.
- Never rewrite unchanged documentation merely for consistency.
- Keep final reports under 15 lines unless a blocker needs explanation.
- Do not paste long logs, diffs, code, or repeat the task prompt.
- After completing the current task, record the exact next action and stop.

## Definition of Done

- Relevant acceptance criteria are met.
- Tests or phase verification have run and evidence is recorded.
- Diff has been reviewed.
- State files identify the next action without chat history.
- Local Git checkpoint exists when verification passes.
