# Session Log

## 2026-06-25 - Phase 4 authorization architecture reopened

- Manual testing proved that `drive.file` alone does not make browser-tab scanning viable for Workspace files the user can already open.
- Reworked the Phase 4 resolver model into three layers:
  - authenticated browser-tab resolution through `documents.readonly`, `spreadsheets.readonly`, and `presentations.readonly`;
  - optional public Workspace fallback through the hosted bridge using a server-only `GOOGLE_PUBLIC_API_KEY`;
  - Picker as the supplemental user-selection path for additional Drive files.
- Updated background routing, Explorer status handling, and bridge client/server wiring so browser-tab files resolve through the authenticated product resolver first and the public bridge second, with typed failure states instead of treating Picker as the only remediation.
- Updated durable scope and deployment docs to reflect the sensitive-scope verification burden, the hosted public fallback, and Picker's narrower role.
- Verified the repository with `pnpm exec tsc --noEmit --pretty false`, targeted resolver and bridge tests, and the full `pnpm check` gate. Full local test count is now 239 passing tests.
- `P04-T02` remains blocked on real bridge deployment, Google verification posture for the sensitive read-only scopes, and the manual browser-tab success proof: `Open Workspace browser tab -> Scan browser tabs -> Resolve file -> Internal items appear`.

## 2026-06-25 - P04-T02 deployable hosted bridge checkpoint

- Replaced the hosted Picker scaffold with a deployable Node.js bridge app under `apps/picker-bridge`, using `server.ts` plus route handling in `src/app.ts`.
- Added required HTTP routes for health, session create/status/consume, browser start, and OAuth callback.
- Added a `PickerSessionStore` abstraction with Upstash Redis REST support for deployed environments and memory storage only for tests or explicit local development.
- Added signed session binding and signed OAuth `state` handling so polling and consume do not trust extension IDs from JSON payloads alone.
- Added server-side Google OAuth code exchange plus allowlisted Drive metadata resolution for selected Docs, Sheets, and Slides files only.
- Updated the extension bridge client and manifest generation so the extension polls status without file payloads, consumes results once only, and adds only the exact configured bridge host permission.
- Verified focused bridge and manifest coverage with:
  - `pnpm exec tsc --noEmit --pretty false`
  - `pnpm exec vitest run --pool threads --maxWorkers 1 apps/picker-bridge/src/app.test.ts apps/picker-bridge/src/flow.test.ts apps/picker-bridge/src/store.test.ts src/picker-bridge/client.test.ts src/picker-bridge/config.test.ts wxt.config.test.ts`
- `P04-T02` remains blocked on real deployment credentials and manual proof that Picker-selected files can be resolved and their structures loaded end to end.

## 2026-06-25 - P04-T02 production build split checkpoint

- Split the bridge package TypeScript configuration into:
  - `tsconfig.json` for development and test type checking
  - `tsconfig.build.json` for production build compilation
- Updated `apps/picker-bridge/package.json` so `build` uses the production config and no longer compiles Vitest-only test files.
- Added a local bridge compiler wrapper that resolves TypeScript from either the app root or the monorepo root, keeping the package build runnable in Vercel and in the repository checkout.
- Confirmed the production Vercel packaging build no longer reports `Cannot find module 'vitest'` and completes with `server.ts` as the root entrypoint.

## 2026-06-25 - Phase 4 quality gate pass

- Completed the Phase 4 quality gate after Explorer UI and persistence were committed.
- Verified `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm run compile`, `pnpm run build`, `pnpm check`, `git diff --check`, the generated manifest review, and a redacted secret scan.
- Phase 4 implementation remains blocked from being marked `DONE` because `P04-T02` still depends on the hosted Picker bridge described in `ADR-0013`.
- Exact next action: define and implement the hosted Google Picker companion bridge required by `ADR-0013`.

## 2026-06-25 - Phase 4 Explorer persistence checkpoint

- Completed `P04-T07 - Selection persistence` with versioned Explorer draft storage, browser-tab snapshot rehydration, resolved metadata persistence, selection restoration, and reload recovery in the side panel.
- Verified the persistence repository plus Explorer/App integration with `pnpm test -- src/explorer/persistence.test.ts entrypoints/sidepanel/ExplorerWorkspace.test.tsx entrypoints/sidepanel/App.test.tsx`, `pnpm run compile`, and `git diff --check`.
- Marked `P04-T07` as `DONE` in the durable state files.
- Phase 4 review and quality gate are now the next checkpoint; `P04-T02` remains blocked by ADR-0013.

## 2026-06-25 - Phase 4 Explorer UI checkpoint

- Completed `P04-T06 - Explorer UI` with a side-panel Explorer that scans browser tabs, resolves Docs/Sheets/Slides independently, renders nested internal structures, supports internal selection and copy-link actions, and keeps the compliant Picker-unavailable fallback visible without blocking browser-tab workflow.
- Verified `ExplorerWorkspace` and the touched App navigation tests with `pnpm test -- entrypoints/sidepanel/ExplorerWorkspace.test.tsx entrypoints/sidepanel/App.test.tsx`, `pnpm run compile`, and `git diff --check`.
- Marked `P04-T06` as `DONE` and promoted `P04-T07 - Selection persistence` to `READY` in the durable state files.
- `P04-T02` remains blocked by the documented MV3-compliant hosted companion bridge requirement.

## 2026-06-22 - Phase 0 repository bootstrap

- Started from: workspace containing only `WORKSPACE_BATCHFLOW_CODEX_MASTER_PLAN.md`; no Git repository metadata.
- Tasks completed: `P00-T01`, `P00-T02`, `P00-T03`, `P00-T04`, `P00-T05`.
- Environment:
  - OS: Windows environment using PowerShell; exact OS version command blocked by sandbox.
  - Node: `v22.15.0`.
  - pnpm: `10.18.3`.
  - Git: `2.48.1.windows.1`.
  - Remote: none configured.
- Verification:
  - `git status --short`.
  - `git diff --check`.
  - Full diff review before commit.
  - Post-commit clean status.
- Commits:
  - `chore(repo): bootstrap Codex state system`.
- Remaining:
  - Phase 1 has not started.
  - No extension code exists yet.
- Next:
  - Start `P01-T01 - Scaffold project` by marking it `IN_PROGRESS`, then scaffold WXT + React + strict TypeScript with pnpm.

## 2026-06-22 - P01-T01 scaffold project

- Started from:
  - Branch `master` at `ee4bd40 chore(repo): bootstrap Codex state system`.
  - Clean working tree.
- Branches:
  - Created `develop` from Phase 0 commit.
  - Created `phase/01-foundation` from `develop`.
- Tasks completed:
  - `P01-T01 - Scaffold project`.
- Versions:
  - Node `v22.15.0`.
  - pnpm `10.18.3`.
  - WXT `0.20.26`.
  - React `19.2.7`.
  - React DOM `19.2.7`.
  - TypeScript `5.9.3`.
- Verification:
  - `pnpm install`.
  - Confirmed `pnpm-lock.yaml`.
  - Confirmed `.wxt/tsconfig.json` has `"strict": true`.
  - `pnpm run compile`.
  - `pnpm run build`.
  - Bounded `pnpm run dev` smoke; WXT started and built development output, then process was stopped.
  - `git diff --check`.
  - Full diff review before commit.
- Notes:
  - pnpm warned that dependency build scripts for `esbuild` and `spawn-sync` were ignored; compile and build passed.
  - No backend, OAuth, Google API, tab collector, side panel shell, messaging, storage, or product feature was implemented.
- Next:
  - Start `P01-T02 - Configure quality tools`.

## 2026-06-22 - P01-T02 configure quality tools

- Started from:
  - Branch `phase/01-foundation`.
  - Clean working tree.
  - `P01-T02` was `READY`.
- Baseline before changes:
  - `pnpm run compile`.
  - `pnpm run build`.
- Tasks completed:
  - `P01-T02 - Configure quality tools`.
- Added:
  - ESLint flat config for TypeScript and React.
  - Prettier config and ignore rules.
  - Vitest config with jsdom.
  - React Testing Library setup.
  - Minimal popup render test.
  - Quality scripts for lint, format, typecheck, unit tests, E2E placeholder, and aggregate check.
- Versions:
  - ESLint `10.5.0`.
  - Prettier `3.8.4`.
  - Vitest `4.1.9`.
  - jsdom `29.1.1`.
  - React Testing Library `16.3.2`.
- Verification:
  - `pnpm format:check`.
  - `pnpm lint`.
  - `pnpm typecheck`.
  - `pnpm test`.
  - `pnpm run compile`.
  - `pnpm run build`.
  - `pnpm check`.
  - `pnpm ignored-builds`.
  - `git diff --check`.
  - Full diff review before commit.
- Notes:
  - `pnpm ignored-builds` still reports `esbuild` and `spawn-sync`.
  - No build scripts were approved because compile, test, build, and check all pass.
  - Prettier ignores `docs/` and `WORKSPACE_BATCHFLOW_CODEX_MASTER_PLAN.md` to avoid formatting churn in durable planning docs.
  - No backend, side panel shell, runtime messaging, storage, OAuth, Google API, or product feature was implemented.
- Next:
  - Start `P01-T03 - Side panel shell`.

## 2026-06-22 - P01-T03 side panel shell

- Started from:
  - Branch `phase/01-foundation`.
  - Clean working tree.
  - `P01-T03` was `READY`.
- Baseline before changes:
  - `pnpm check`.
  - `pnpm run build`.
- Tasks completed:
  - `P01-T03 - Side panel shell`.
- Added:
  - WXT `sidepanel` entrypoint.
  - Responsive React application shell.
  - Header, navigation, main content region, and status footer.
  - Navigation items: Collect, Process, Jobs, Results, Settings.
  - Reusable loading skeleton and empty state.
  - App-level error boundary with retry/reload fallback and no raw stack trace.
  - Minimal popup launcher guarded for missing Chrome Side Panel API.
- Verification:
  - `pnpm format:check`.
  - `pnpm lint`.
  - `pnpm typecheck`.
  - `pnpm test`.
  - `pnpm run compile`.
  - `pnpm run build`.
  - `pnpm check`.
  - `git diff --check`.
  - Generated manifest review confirmed `side_panel.default_path` is `sidepanel.html`, action uses `popup.html`, and only `sidePanel` permission was added.
  - Full diff review before commit.
- Notes:
  - Direct action-click side panel behavior is deferred to `P01-T04` because it belongs in the background service worker.
  - No browser tab scanning, runtime messaging foundation, storage, OAuth, Google API, backend, or product workflow was implemented.
- Next:
  - Start `P01-T04 - Background service worker`.

## 2026-06-22 - P01-T04 background service worker

- Started from:
  - Branch `phase/01-foundation`.
  - Working tree contained only in-scope background service worker changes plus local agent metadata directories.
  - `P01-T04` was `READY`.
  - Latest checkpoint commit was `e4f0b51 feat(shell): add side panel application shell`.
- Baseline before changes:
  - `pnpm check`.
  - `pnpm run build`.
- Tasks completed:
  - `P01-T04 - Background service worker`.
- Added:
  - WXT `entrypoints/background.ts` MV3 service worker entrypoint.
  - Top-level background listener registration for install, startup, and runtime message events.
  - Safe lifecycle handlers for install, update, and startup.
  - Minimal `core/ping` health response with extension version.
  - Safe background logger with redaction for `token`, `accessToken`, `apiKey`, and `authorization`.
  - Unit tests for listener registration, lifecycle handling, ping handling, unsupported message ignore, and sync/async side panel setup failures.
- Updated:
  - `.gitignore` and `.prettierignore` to ignore local `.codex/` and `.serena/` metadata directories so Git status and formatting checks stay scoped to repository content.
- Verification:
  - `pnpm format:check`.
  - `pnpm lint`.
  - `pnpm typecheck`.
  - `pnpm test`.
  - `pnpm run compile`.
  - `pnpm run build`.
  - `pnpm check`.
  - `git diff --check`.
  - Generated manifest review confirmed `background.service_worker` is `background.js`, `side_panel.default_path` is `sidepanel.html`, action uses `popup.html`, and no permission beyond `sidePanel` was added.
  - Full diff review before commit.
- Notes:
  - No storage, job state, typed runtime messaging framework, OAuth, Google API, backend, timers, or product workflow was implemented.
  - Background listener registration remains synchronous and top-level for MV3 lifecycle safety.
  - Async failures from `sidePanel.setOptions()` are safe-logged to avoid unhandled rejection noise.
- Next:
  - Start `P01-T05 - Runtime messaging foundation`.

## 2026-06-22 - P01-T05 runtime messaging foundation

- Started from:
  - Branch `phase/01-foundation`.
  - Clean working tree.
  - `P01-T05` was `READY`.
  - Latest checkpoint commit was `6865d1d feat(core): add Manifest V3 background service worker`.
- Baseline before changes:
  - `pnpm check`.
  - `pnpm run build`.
- Tasks completed:
  - `P01-T05 - Runtime messaging foundation`.
- Added:
  - Typed runtime message contracts with discriminated `core/ping` request and response envelopes.
  - Request ID generation and matching, sender timeout handling, and safe error serialization.
  - `zod` runtime validation for message payloads and responses.
  - Async background message router with explicit invalid payload and unsupported message handling.
  - Listener cleanup support in the background runtime registration helper.
  - Side panel health ping through the new messaging client.
  - Unit tests for success, invalid payload, unsupported message, timeout, serialized error, handler throw/reject, request ID matching, cleanup, and secret-safe responses.
- Updated:
  - Refactored the temporary `P01-T04` ping implementation into the new messaging foundation.
  - Added `zod` and `fake-indexeddb` dependencies in preparation for the next storage task.
- Verification:
  - `pnpm install`.
  - `pnpm format:check`.
  - `pnpm lint`.
  - `pnpm typecheck`.
  - `pnpm test`.
  - `pnpm run compile`.
  - `pnpm run build`.
  - `pnpm check`.
  - `git diff --check`.
  - Diff review for runtime messaging scope before checkpoint.
- Notes:
  - Message scope remains limited to `core/ping` in Phase 1.
  - No OAuth, Google API, tab collection, job execution, backend, or Phase 2 behavior was introduced.
- Next:
  - Continue directly with `P01-T06 - Storage foundation`.

## 2026-06-22 - P01-T06 storage foundation

- Started from:
  - Branch `phase/01-foundation`.
  - `P01-T05` checkpoint commit `d6bf610 feat(core): add typed runtime messaging`.
  - `P01-T06` moved to `IN_PROGRESS`.
- Baseline before changes:
  - Reused the green verification state from the immediately preceding `P01-T05` checks.
- Tasks completed:
  - `P01-T06 - Storage foundation`.
- Added:
  - Versioned settings schema and repository for non-sensitive settings only.
  - Testable in-memory storage adapter for settings.
  - Invalid/corrupted settings fallback with self-healing persistence.
  - IndexedDB foundation with managed `jobs` and `jobEvents` stores.
  - Explicit migration path to schema version `2`.
  - Safe development reset that clears only extension-managed stores.
  - Unit tests for settings defaults, round trip, partial update, invalid data fallback, IndexedDB initialization, migration, reopen, reset, and storage error handling.
- Verification:
  - `pnpm format:check`.
  - `pnpm lint`.
  - `pnpm typecheck`.
  - `pnpm test`.
  - `pnpm run compile`.
  - `pnpm run build`.
  - `pnpm check`.
  - `git diff --check`.
  - Diff review for storage scope before checkpoint.
- Notes:
  - No OAuth token, provider API key, authorization header, or document content was added to storage schemas.
  - No job runner, job state machine, or Phase 6 business logic was introduced.
- Next:
  - Continue directly with `P01-T07 - CI`.

## 2026-06-22 - P01-T07 CI

- Started from:
  - Branch `phase/01-foundation`.
  - `P01-T06` checkpoint commit `ff02e7e feat(storage): add persistent storage foundation`.
  - `P01-T07` moved to `IN_PROGRESS`.
- Tasks completed:
  - `P01-T07 - CI`.
- Added:
  - `.github/workflows/quality.yml` for pull requests and pushes to `main`, `develop`, and `phase/**`.
  - Node 22 and pnpm 10.18.3 setup, frozen-lockfile install, quality steps, production build, artifact upload, and concurrency cancellation.
- Verification:
  - Workflow YAML reviewed for trigger, commands, timeout, artifact path, and no-secret/no-publish constraints.
  - Local command parity confirmed against `package.json`.
  - Existing `.output/chrome-mv3` build artifact path confirmed after local build.
- Notes:
  - CI does not approve pnpm build scripts, call Google APIs, publish the extension, or add release automation.
- Next:
  - Run the full Phase 1 review and quality gate.

## 2026-06-22 - Phase 1 review and quality gate

- Reviewed:
  - Full Phase 1 change range from `ee4bd40` through `HEAD`.
  - Generated manifest at `.output/chrome-mv3/manifest.json`.
  - CI workflow definition and local command parity.
  - Secret/debug scan results.
- Quality gate:
  - `pnpm format:check`.
  - `pnpm lint`.
  - `pnpm typecheck`.
  - `pnpm test`.
  - `pnpm run compile`.
  - `pnpm run build`.
  - `pnpm check`.
  - `git diff --check`.
  - `pnpm test:e2e` placeholder review.
- Findings:
  - No Phase 1 code defects were found that required a follow-up fix commit.
  - No Phase 2 behavior, OAuth flow, Google API call, backend code, extra permission, debug leftover, or committed build artifact was introduced.
- Final state changes:
  - Marked `P01-T01` through `P01-T07` complete.
  - Switched the current phase to Phase 2.
  - Set `P02-T01 - URL parser` to `READY`.
  - Left `P02-T01` out of `IN_PROGRESS`.
- Next:
  - Start `P02-T01 - URL parser` in a later session.

## 2026-06-22 - P02-T01 URL parser

- Started from:
  - Branch `phase/02-tab-collector`.
  - `P02-T01` moved from `READY` to `IN_PROGRESS`.
  - Baseline `pnpm check` and `pnpm run build` both passed before code changes.
- Tasks completed:
  - `P02-T01 - URL parser`.
- Added:
  - `src/collector/url-parser.ts` as a pure TypeScript parser for Google Docs, Sheets, Slides, Forms, Drive, browser-internal, invalid, and non-Workspace URLs.
  - Canonical normalization that preserves Workspace file IDs plus `gid`, Docs tab IDs, and Slides page object IDs while dropping unrelated query noise for supported Workspace URLs.
  - Explicit unsupported classification for malformed Workspace URLs, invalid URLs, and browser-internal protocols without throwing.
  - `src/collector/url-parser.test.ts` table-driven coverage for Docs, Sheets, Slides, Forms, Drive, query/hash variants, duplicate params, Unicode, trailing slash handling, invalid input, and internal item parsing.
- Verification:
  - `pnpm test -- src/collector/url-parser.test.ts`.
  - `pnpm run compile`.
  - `pnpm check`.
  - `pnpm run build`.
  - `git diff --check`.
  - Diff review for parser purity and scope before checkpoint.
- Notes:
  - The parser stays independent from React, Chrome APIs, OAuth, Google APIs, and network access.
  - Published Google Forms URLs keep `publishedFormId` separate from editable `fileId`.
- Next:
  - Continue with `P02-T02 - Scan tabs adapter`.

## 2026-06-22 - P02-T02 Scan tabs adapter

- Started from:
  - Branch `phase/02-tab-collector`.
  - `P02-T02` moved from `READY` to `IN_PROGRESS`.
  - `P02-T01` checkpoint commit `f9439ec feat(collector): parse Google Workspace URLs`.
- Tasks completed:
  - `P02-T02 - Scan tabs adapter`.
- Added:
  - `src/collector/tab-scan.ts` as a typed adapter for scanning current-window, all-windows, current-group, and explicit tab ID scopes.
  - Deterministic normalization of browser order by sorted window order and `tab.index`, plus explicit handling for missing URLs, pinned tabs, extension pages, and Chrome internal pages.
  - Safe API error mapping that prefers `runtime.lastError` when present and rejects malformed tab data instead of returning invalid payloads.
  - A validated `collector/scan-tabs` runtime message contract, background handler wiring, and client helper so the future UI can request scans without touching Chrome APIs directly.
  - Manifest permission update to add `tabs` only, with the decision and permission documentation recorded in `docs/DECISIONS.md` and `docs/API_SCOPES.md`.
- Verification:
  - `pnpm test -- src/collector/tab-scan.test.ts src/background/message-router.test.ts src/messaging/client.test.ts src/background/runtime.test.ts`.
  - `pnpm run compile`.
  - `pnpm check`.
  - `pnpm run build`.
  - Inspect `.output/chrome-mv3/manifest.json`.
  - `git diff --check`.
  - Diff review for adapter layering, message validation, and permission scope before checkpoint.
- Notes:
  - The generated manifest now contains only `sidePanel` and `tabs`; no `<all_urls>` or `tabGroups` permission was added.
  - React components still have no direct `chrome.tabs` or `browser.tabs` calls.
- Next:
  - Continue with `P02-T03 - Normalize and deduplicate`.

## 2026-06-22 - P02-T03 Normalize and deduplicate

- Started from:
  - Branch `phase/02-tab-collector`.
  - `P02-T03` moved from `READY` to `IN_PROGRESS`.
  - `P02-T02` checkpoint commit `772bb6d feat(collector): add browser tab scanning adapter`.
- Tasks completed:
  - `P02-T03 - Normalize and deduplicate`.
- Added:
  - `src/collector/normalize.ts` as a pure post-scan pipeline that produces parsed collector records, stable dedupe keys, filters, and summary statistics.
  - Support for dedupe modes `none`, `exact-url`, `workspace-file`, and `workspace-file-and-internal-item` while always keeping the first visible occurrence.
  - Filter support for file type, pinned state, window ID, tab group ID, search term, and unsupported item inclusion.
  - Summary helpers for total, selected, duplicates removed, and unsupported counts without mutating scanned source data.
- Verification:
  - `pnpm test -- src/collector/normalize.test.ts`.
  - `pnpm run compile`.
  - `pnpm check`.
  - `pnpm run build`.
  - `git diff --check`.
  - Diff review for pure-function behavior, stable ordering, and dedupe safety before checkpoint.
- Notes:
  - Non-Workspace URLs continue to dedupe by normalized URL in Workspace-file modes.
  - Missing URL tabs stay explicit and unsupported instead of being coerced into fake URL values.
- Next:
  - Continue with `P02-T04 - Collector UI`.

## 2026-06-22 - P02-T04 Collector UI

- Started from:
  - Branch `phase/02-tab-collector`.
  - `P02-T04` moved from `READY` to `IN_PROGRESS`.
  - `P02-T03` checkpoint commit `6e58b19 feat(collector): normalize filter and deduplicate tabs`.
- Tasks completed:
  - `P02-T04 - Collector UI`.
- Added:
  - A working Collect view in `entrypoints/sidepanel/App.tsx` driven by the `collector/scan-tabs` runtime message and the pure normalization/dedupe pipeline.
  - Scan controls for current window, all windows, and current tab group; filter controls for search, file type, pinned state, window, tab group, unsupported items, and grouping mode.
  - Selection controls for select visible, select all visible, invert visible, clear selection, plus selection counts and last scan metadata.
  - Safe display of favicon fallback, title, URL/domain, file type, browser order, window context, group context, and unsupported badges.
  - Integrated side panel tests for loading, scan error, filter behavior, dedupe behavior, selection actions, accessibility labels, and navigation regressions.
- Verification:
  - `pnpm test -- entrypoints/sidepanel/App.test.tsx`.
  - `pnpm run compile`.
  - `pnpm check`.
  - `pnpm run build`.
  - `git diff --check`.
  - Diff review for UI layering, empty/error states, and stable ordering before checkpoint.
- Notes:
  - The side panel still does not poll or auto-scan continuously.
  - React components continue to call the background only through the typed messaging client.
- Next:
  - Continue with `P02-T05 - Output formatter`.

## 2026-06-22 - P02-T05 Output formatter

- Started from:
  - Branch `phase/02-tab-collector`.
  - `P02-T05` moved from `READY` to `IN_PROGRESS`.
  - `P02-T04` checkpoint commit `4a7ac74 feat(collector): add browser tab collector interface`.
- Tasks completed:
  - `P02-T05 - Output formatter`.
- Added:
  - `src/collector/output-formatter.ts` as a pure output layer for URL-only, title-only, title + URL, Markdown list, Markdown table, CSV, JSON, HTML anchors, and custom templates.
  - Markdown, HTML, and CSV escaping helpers including spreadsheet-formula neutralization for risky CSV cells.
  - Warning emission for unknown custom template tokens without evaluating arbitrary code.
  - Preview controls in the Collect view for output format, newline mode, custom template entry, warning display, and read-only preview text.
- Verification:
  - `pnpm test -- src/collector/output-formatter.test.ts entrypoints/sidepanel/App.test.tsx`.
  - `pnpm run compile`.
  - `pnpm check`.
  - `pnpm run build`.
  - `git diff --check`.
  - Diff review for pure formatter behavior, escaping, and preview-only UI scope before checkpoint.
- Notes:
  - Clipboard and file downloads remain intentionally deferred to `P02-T06`.
  - The preview output preserves the current selected tab order from the deduplicated collector list.
- Next:
  - Continue with `P02-T06 - Clipboard and download`.

## 2026-06-23 - P02-T06 Clipboard and download

- Started from:
  - Branch `phase/02-tab-collector`.
  - `P02-T06` moved from `READY` to `IN_PROGRESS`.
  - `P02-T05` checkpoint commit `f41893c feat(collector): add tab list output formatters`.
- Tasks completed:
  - `P02-T06 - Clipboard and download`.
- Added:
  - `src/collector/export.ts` with least-privilege copy and download helpers for preview output, plus filename and MIME utilities for `.txt`, `.md`, `.csv`, `.json`, and `.html`.
  - `src/collector/export.test.ts` coverage for Clipboard API success and fallback, empty-output guards, filename sanitization, MIME selection, download cleanup, and download failure handling.
  - Copy and download actions in `entrypoints/sidepanel/App.tsx` wired to the current preview output with accessible status feedback.
  - A small collector helper text style in `entrypoints/sidepanel/style.css` for action feedback.
  - Phase state updates for clipboard/download scope decisions and the least-privilege Blob download approach.
- Verification:
  - `pnpm test -- src/collector/export.test.ts`.
  - `pnpm test -- src/collector/export.test.ts entrypoints/sidepanel/App.test.tsx`.
  - `pnpm run compile`.
  - `pnpm run build`.
  - `pnpm check`.
  - `git diff --check`.
  - Diff review for clipboard fallback behavior, filename sanitization, and download cleanup before checkpoint.
- Notes:
  - Phase 2 download export uses Blob/object URL downloads, so no `downloads` permission was added.
  - The preview output remains read-only and does not auto-copy or auto-download.
- Next:
  - Continue with `P02-T07 - Saved sessions`.

## 2026-06-23 - P02-T07 Saved sessions

- Started from:
  - Branch `phase/02-tab-collector`.
  - `P02-T07` moved from `READY` to `IN_PROGRESS`.
  - `P02-T06` checkpoint commit `c464578 feat(collector): copy and download collected tab lists`.
- Tasks in progress:
  - `P02-T07 - Saved sessions`.
- Next:
  - Implement persistent saved session storage, validation, import/export, and restore/open flows for selected tab lists.

## 2026-06-23 - P02-T07 Saved sessions complete

- Completed:
  - `P02-T07 - Saved sessions`.
- Added:
  - Persistent saved-session storage on the IndexedDB foundation with schema validation, rename/duplicate/delete, archive import/export, and safe URL reopening helpers.
  - Collect view controls for saving the current selection, listing saved sessions, restoring selection state, and copying/downloading session JSON.
  - IndexedDB migration support for the new `savedSessions` store and tests for persistence, restore matching, import/export, and safe open behavior.
- Verification:
  - `pnpm test -- src/collector/sessions.test.ts entrypoints/sidepanel/App.test.tsx`.
  - `pnpm run compile`.
  - `pnpm check`.
  - `pnpm run build`.
  - `git diff --check`.
  - Full Phase 2 quality gate passed with 14 test files and 112 tests.
- Notes:
  - The UI smoke test now exercises save, reload, and restore against an in-memory repository mock while the repository tests cover real IndexedDB persistence.
- Next:
  - Start `P03-T01 - Google Cloud setup guide`.

## 2026-06-23 - P03-T01 Google Cloud setup guide

- Started from:
  - Branch `phase/03-google-integration`.
  - `P03-T01` moved from `READY` to `IN_PROGRESS`.
  - Phase 2 tip `a0f33f5 Merge pull request #2 from hdphuc201/phase/02-tab-collector` present in history.
- Tasks completed:
  - `P03-T01 - Google Cloud setup guide`.
- Added:
  - `docs/GOOGLE_CLOUD_SETUP.md` covering separate development and production Google Cloud projects, required Workspace APIs, OAuth consent screen setup, extension ID stability, Chrome Extension OAuth client rules, local configuration placeholders, manual verification steps, and troubleshooting.
  - Official source references checked on 2026-06-23 for Chrome `chrome.identity`, manifest `oauth2`, Chrome's OAuth tutorial, Google Drive/Docs/Sheets/Slides scope pages, and Google OAuth verification requirements.
- Verification:
  - `pnpm check`.
  - `pnpm run build`.
  - `git diff --check`.
  - Diff review for secret-safe OAuth setup instructions, stable extension ID guidance, and no unsupported client-secret flow before checkpoint.
- Notes:
  - The guide intentionally keeps Google Picker in Phase 4 and does not instruct any backend or secret-based flow.
  - Scope selection is documented as pending the dedicated matrix task so the setup guide does not overstate current permissions.
- Next:
  - Continue with `P03-T02 - Scope matrix`.

## 2026-06-23 - P03-T02 Scope matrix

- Started from:
  - Branch `phase/03-google-integration`.
  - `P03-T02` moved from `READY` to `IN_PROGRESS`.
  - `P03-T01` checkpoint commit `9900281 docs(auth): add Google Cloud OAuth setup guide`.
- Tasks completed:
  - `P03-T02 - Scope matrix`.
- Added:
  - Replaced `docs/API_SCOPES.md` with a detailed least-privilege scope matrix covering Chrome permissions, `drive.file`, Drive metadata scopes, Docs/Sheets/Slides scopes, identity scopes, verification impact, and deferred review triggers.
  - Added `docs/adr/ADR-0012-phase-3-oauth-scope-strategy.md` to lock Phase 3 to `drive.file` only and defer `identity.email`, OIDC scopes, and broad Drive or Workspace content scopes.
  - Appended the ADR summary to `docs/DECISIONS.md`.
- Verification:
  - `pnpm check`.
  - `pnpm run build`.
  - `git diff --check`.
  - Diff review for least-privilege scope claims, verification impact wording, and explicit `drive.file` limitations before checkpoint.
- Notes:
  - The scope matrix intentionally does not claim that an open browser tab alone grants API access under `drive.file`.
  - Auth UI and auth service must therefore work without user email/profile data and must support future scope expansion only when justified.
- Next:
  - Continue with `P03-T03 - Auth service`.

## 2026-06-23 - P03-T03 Auth service

- Started from:
  - Branch `phase/03-google-integration`.
  - `P03-T03` moved from `READY` to `IN_PROGRESS`.
  - `P03-T02` checkpoint commit `77d0683 docs(auth): define least-privilege OAuth scope matrix`.
- Tasks completed:
  - `P03-T03 - Auth service`.
- Added:
  - `src/auth/config.ts` to resolve dev/prod/override OAuth client IDs from environment variables while allowing unconfigured builds for CI and mock mode.
  - `src/auth/identity.ts`, `src/auth/model.ts`, and `src/auth/service.ts` to isolate Chrome identity calls behind a mockable adapter and background-only Google auth service.
  - Runtime message contract and client support for `auth/status`, `auth/connect`, `auth/disconnect`, and `auth/retry`.
  - Background router and runtime wiring for auth requests without exposing access tokens to the side panel.
  - `.env.example`, `entrypoints/background.ts`, and `wxt.config.ts` updates for secret-safe OAuth configuration and manifest generation.
  - Auth-focused tests covering interactive success, non-interactive status, cancellation, denial, token invalidation, disconnect, retry, missing config, worker restart resilience, and token-safe runtime payloads.
- Verification:
  - `pnpm test -- src/auth/service.test.ts src/messaging/client.test.ts src/background/message-router.test.ts src/background/runtime.test.ts`.
  - `pnpm run compile`.
  - `pnpm check`.
  - `pnpm run build`.
  - Inspect `.output/chrome-mv3/manifest.json`.
  - `git diff --check`.
  - Diff review for background-only token handling, mockable identity boundaries, and no token leakage in runtime responses before checkpoint.
- Notes:
  - Unconfigured builds intentionally omit `manifest.oauth2` so CI and mock-mode verification can pass without real credentials.
  - The service currently supports auth state and token retrieval only; Google API HTTP behavior remains deferred to `P03-T04`.
- Next:
  - Continue with `P03-T04 - Google API base client`.

## 2026-06-23 - P03-T04 Google API base client

- Started from:
  - Branch `phase/03-google-integration`.
  - `P03-T04` moved from `READY` to `IN_PROGRESS`.
  - `P03-T03` checkpoint commit `e6b18ab feat(auth): add Google OAuth service`.
- Tasks completed:
  - `P03-T04 - Google API base client`.
- Added:
  - `src/google/client.ts` as a background-only Google API foundation with typed endpoint objects, host allowlisting, bearer token injection, timeout and cancellation handling, bounded exponential backoff with jitter, `Retry-After` support, one-time 401 refresh, and safe error mapping.
  - `src/google/client.test.ts` coverage for JSON, binary, empty response, timeout, cancel, 401 refresh, repeated 401 failure, 403 insufficient scope, 404, 429 retry, 500 retry, non-idempotent no-retry, network failure, malformed JSON, log redaction, and host allowlist rejection.
  - `wxt.config.ts` host permission generation limited to `www.googleapis.com`, `drive.googleapis.com`, `docs.googleapis.com`, `sheets.googleapis.com`, and `slides.googleapis.com`.
- Verification:
  - `pnpm test -- src/google/client.test.ts`.
  - `pnpm run compile`.
  - `pnpm check`.
  - `pnpm run build`.
  - `rg -n "host_permissions|all_urls|oauth2|client_secret|identity" .output\\chrome-mv3\\manifest.json`.
  - `git diff --check`.
  - Diff review for allowlisted hosts only, bounded retry logic, 401 refresh limit, safe cancellation, and redacted logging before checkpoint.
- Notes:
  - The generated manifest now includes only the required Google API host permissions and still omits `oauth2` when no valid client ID is configured locally.
  - No Drive metadata, Sheets, Docs, or Slides business adapters were added in this task.
- Next:
  - Continue with `P03-T05 - Mock server and fixtures`.

## 2026-06-23 - P03-T05 Mock server and fixtures

- Started from:
  - Branch `phase/03-google-integration`.
  - `P03-T05` moved from `READY` to implementation after `P03-T04`.
  - `P03-T04` checkpoint commit `81cb9fb feat(google): add resilient Google API client`.
- Tasks completed:
  - `P03-T05 - Mock server and fixtures`.
- Added:
  - `src/google/fixtures.ts` with representative auth, Drive, Sheets, Docs, and Slides fixtures plus lightweight validation schemas.
  - `src/google/mock.ts` with deterministic identity and fetch mock helpers for auth and Google API scenarios, including rate limits and binary export responses.
  - `src/google/mock.test.ts` coverage for fixture parsing, auth scenario switching, binary responses, handler reset behavior, and cross-instance state isolation.
  - A decision-log entry documenting why Phase 3 keeps Google mocks local and dependency-free instead of adding MSW.
- Verification:
  - `pnpm test -- src/google/mock.test.ts src/google/client.test.ts src/auth/service.test.ts`.
  - `pnpm run compile`.
  - `pnpm check`.
  - `pnpm run build`.
  - `git diff --check`.
  - Diff review for deterministic fixture data, no real content or tokens, resettable mock state, and no added network-mocking dependency before checkpoint.
- Notes:
  - The new fixtures are representative and phase-safe; they do not implement any Phase 4 business adapter.
  - The mock harness is ready to be reused by the upcoming auth UI tests and later Google adapter tests.
- Next:
  - Continue with `P03-T06 - Auth UI`.

## 2026-06-23 - P03-T06 Auth UI

- Started from:
  - Branch `phase/03-google-integration`.
  - `P03-T06` moved from `READY` to `IN_PROGRESS`.
  - `P03-T05` checkpoint commit `6b7170b test(google): add Google API mocks and fixtures`.
- Tasks completed:
  - `P03-T06 - Auth UI`.
- Added:
  - `entrypoints/sidepanel/GoogleAuthSettings.tsx` to render Google connection state, connect/retry/disconnect actions, scope summary, privacy messaging, and development setup help via typed runtime messaging only.
  - `entrypoints/sidepanel/GoogleAuthSettings.test.tsx` for not-configured, disconnected, connect success, cancelled, denied, network error, retry, disconnect, connected reload, accessible status, and duplicate-connect protection.
  - Settings view wiring in `entrypoints/sidepanel/App.tsx` and matching updates in `entrypoints/sidepanel/App.test.tsx`.
  - Side panel styles for the auth panel and alerts in `entrypoints/sidepanel/style.css`.
- Verification:
  - `pnpm test -- entrypoints/sidepanel/GoogleAuthSettings.test.tsx entrypoints/sidepanel/App.test.tsx`.
  - `pnpm run compile`.
  - `pnpm check`.
  - `pnpm run build`.
  - `git diff --check`.
  - Diff review for typed auth messaging only, no direct `chrome.identity` calls in React, no token rendering, and accessible status text before checkpoint.
- Notes:
  - The Settings view now owns the Google connection surface; the collector still works without auth.
  - Manual OAuth verification remains blocked until a valid local client ID is configured and the extension is rebuilt with `oauth2`.
- Next:
  - Run the Phase 3 review and quality gate.

## 2026-06-23 - Phase 3 review and quality gate

- Started from:
  - Branch `phase/03-google-integration`.
  - `P03-T06` checkpoint commit `e7b1968 feat(auth): add Google connection interface`.
  - No local `.env.local` file present for development OAuth credentials.
- Tasks completed:
  - Re-ran the full Phase 3 automated quality gate.
  - Reviewed generated manifest scope, token/secret safety, and Phase 3 scope boundaries.
  - Checkpointed the repository state to show that implementation is complete but manual OAuth verification is still pending.
- Updated:
  - `entrypoints/sidepanel/App.test.tsx` to restore real timers in `afterEach` so the full Vitest suite remains stable after the auth UI additions.
  - `docs/EXECUTION_STATE.md`, `docs/TASKS.md`, and `docs/TEST_MATRIX.md` to record the automated gate pass and the remaining manual OAuth blocker.
- Verification:
  - `pnpm format:check`.
  - `pnpm lint`.
  - `pnpm typecheck`.
  - `pnpm test`.
  - `pnpm run compile`.
  - `pnpm run build`.
  - `pnpm check`.
  - `git diff --check`.
  - `rg -n "host_permissions|all_urls|oauth2|client_secret|identity" .output\\chrome-mv3\\manifest.json`.
  - `Test-Path .env.local`.
  - `rg -n "client_secret|refresh_token|access_token|Bearer [A-Za-z0-9._-]+" src entrypoints docs .env.example`.
- Notes:
  - All automated checks passed; the final gate ran with 18 passing test files and 160 passing tests.
  - The unconfigured build still omits `oauth2` by design, so real consent and token lifecycle checks cannot be marked passed yet.
  - Phase 4 was not started, and `P04-T01` remains blocked from `READY` until manual OAuth verification succeeds.
- Next:
  - Create a local `.env.local` with a valid development OAuth client ID for the current extension ID, rebuild, and run the manual OAuth checklist from `docs/GOOGLE_CLOUD_SETUP.md`.

## 2026-06-23 - Phase 3 OAuth manifest env-loading fix

- Started from:
  - Branch `phase/03-google-integration`.
  - Phase 3 checkpoint commit `e536f07 docs(state): checkpoint Phase 3 manual auth verification`.
  - User reported that `.env.local` exists locally, but the generated manifest still omits `oauth2`.
- Root cause:
  - `wxt.config.ts` resolved OAuth config at module top-level from `process.env` before WXT finished loading `.env*`.
  - The old `WBF_*` variable names were inconsistent with WXT conventions, but they were not the primary reason `oauth2` was missing.
- Updated:
  - `wxt.config.ts` now uses `manifest: () => ({ ... })` and resolves OAuth config inside the manifest function.
  - `src/auth/config.ts` now prefers `WXT_GOOGLE_OAUTH_CLIENT_ID`, trims whitespace, ignores placeholders, rejects invalid configured IDs clearly, and keeps legacy `WBF_*` variables as migration fallbacks.
  - `.env.example`, `docs/GOOGLE_CLOUD_SETUP.md`, and dev UI guidance now point to `WXT_GOOGLE_OAUTH_CLIENT_ID`.
  - Added focused tests for config resolution and generated manifest behavior.
- Verification:
  - `pnpm test -- src/auth/config.test.ts wxt.config.test.ts`.
  - Full quality gate rerun after code and doc updates.
- Notes:
  - This fixes manifest generation, not manual OAuth verification itself.
  - Phase 4 remains untouched.
- Next:
  - Rebuild with the local client ID, confirm `manifest.oauth2` is present, and then rerun the manual OAuth checklist.

## 2026-06-23 - Phase 3 closeout

- Started from:
  - Branch `phase/03-google-integration`.
  - Manual OAuth verification already completed successfully on the local development Chrome Extension client.
  - `4a15098 fix(auth): load OAuth configuration into WXT manifest`.
- Tasks completed:
  - Marked Phase 3 `DONE`.
  - Marked `P03-T01` through `P03-T06` as `DONE`.
  - Marked `P04-T01 - Drive metadata adapter` as `READY`.
  - Moved the current phase to Phase 4 with no current task.
- Verification:
  - Phase 3 manual OAuth checklist passed: connect, cancel, accept, disconnect, reconnect, reload side panel, restart browser, and tab collector coexistence checks all passed.
  - Final manifest review confirmed `oauth2` is present, the client ID suffix is valid, the scope count is one, `identity` remains present, and no `client_secret` or `<all_urls>` entries exist.
- Notes:
  - The OAuth configuration fix remains in place and is now backed by tests and a successful real consent-flow verification.
  - Phase 4 was not started in this turn.
- Next:
  - Start `P04-T01 - Drive metadata adapter`.

## 2026-06-23 - P04-T01 Drive metadata adapter

- Started from:
  - Branch `phase/04-file-resolver-explorer`.
  - Phase 3 already `DONE`, manual OAuth verification already `PASSED`, and `P04-T01` marked `READY`.
  - Baseline rerun passed with `pnpm check` and `pnpm run build` before Phase 4 edits.
- Official research:
  - Reviewed current official sources on 2026-06-23 for Drive `files.get`, Drive shortcuts, shared-drive support, `drive.file` behavior, Sheets `spreadsheets.get`, Docs tabs and `documents.get`, Slides `presentations.get`, Google Picker guidance, and Chrome MV3 remotely hosted code policy.
  - Recorded the research baseline and resulting Phase 4 constraints in `docs/DECISIONS.md`.
- Tasks completed:
  - `P04-T01 - Drive metadata adapter`.
- Added:
  - `src/drive/metadata.ts` with a typed background-only Drive metadata resolver built on the Phase 3 Google API client.
  - Minimal `files.get` field selection, runtime schema validation, MIME mapping for Sheets/Docs/Slides/unsupported files, `supportsAllDrives=true`, shared-drive detection, read-only capability mapping, shortcut target resolution, shortcut cycle/depth guards, and per-file batch isolation.
  - Error mapping for auth required, authorization required for tab-discovered files under `drive.file`, insufficient scope, permission denied, not found, read-only, rate limited, quota exceeded, network errors, and invalid responses.
  - `src/drive/metadata.test.ts` with focused adapter coverage and redacted logging assertions.
- Verification:
  - `pnpm test -- src/drive/metadata.test.ts`.
  - `pnpm run compile`.
  - `pnpm check`.
  - `pnpm run build`.
  - `git diff --check`.
- Notes:
  - The resolver stays entirely in the background/domain layer and does not expose access tokens to UI payloads or storage.
  - For tab-discovered files, a Drive `404` under `drive.file` is intentionally mapped to `authorization-required` instead of `not-found` so the later explorer UI can prompt for explicit user authorization rather than misreporting file existence.
  - Google Picker integration remains the next task and still requires an ADR-backed, Chrome Web Store-compliant approach.
- Next:
  - Start `P04-T02 - Google Picker integration`.

## 2026-06-23 - P04-T02 Google Picker integration

- Started from:
  - Branch `phase/04-file-resolver-explorer`.
  - `P04-T01` checkpoint commit `235893f feat(drive): add Workspace file metadata resolver`.
  - Official research baseline for Picker, `drive.file`, and MV3 policy already recorded in `docs/DECISIONS.md`.
- Tasks completed:
  - Researched and checkpointed `P04-T02 - Google Picker integration`.
  - Added the reusable file-selection provider abstraction needed so Phase 4 can continue safely without a direct Picker implementation.
- Added:
  - `docs/adr/ADR-0013-phase-4-picker-architecture.md` comparing the official web Picker flow, the overview's desktop/mobile flow, and a companion-web architecture against Chrome MV3 policy and current repo constraints.
  - `src/explorer/file-selection.ts` with `FileSelectionProvider`, unavailable/not-configured provider helpers, static-provider test support, picker-file-to-Drive-reference conversion, and browser-first then picker-second dedupe/merge behavior.
  - `src/explorer/file-selection.test.ts` covering unavailable/not-configured states, static provider success, merge ordering, and supported kind checks.
- Verification:
  - `pnpm test -- src/explorer/file-selection.test.ts`.
  - `pnpm run compile`.
  - `pnpm check`.
  - `pnpm run build`.
  - `git diff --check`.
- Notes:
  - The official web Picker sample still depends on client-side Picker JavaScript and `setOAuthToken(...)`, which is not acceptable to run inside MV3 extension pages under current Chrome remotely hosted code policy.
  - A companion web page may be viable later, but the repository does not yet contain the required hosted origin, OAuth/API-key configuration, or extension handoff design.
  - `P04-T02` is therefore `BLOCKED`, not `DONE`.
  - Phase 4 can continue from browser tabs and fixtures; `P04-T03` is now the next `READY` task.
- Next:
  - Start `P04-T03 - Sheets structure resolver`.

## 2026-06-23 - P04-T03 Sheets structure resolver

- Started from:
  - Branch `phase/04-file-resolver-explorer`.
  - `P04-T02` checkpoint commit `f6dc43d docs(picker): checkpoint MV3 selection blocker`.
  - Browser-tab collection, the Drive metadata resolver, and the file-selection abstraction were already available.
- Tasks completed:
  - `P04-T03 - Sheets structure resolver`.
- Added:
  - `src/sheets/structure.ts` with a metadata-only Sheets resolver built on `spreadsheets.get` and a minimal field mask.
  - Active `gid` parsing through the existing Phase 2 URL parser instead of duplicating URL logic.
  - Stable sheet identities, hidden flags, sheet order/index preservation, named range extraction, per-sheet deep links, read-only carry-through, and per-file batch isolation.
  - `src/sheets/structure.test.ts` covering multiple sheets, hidden sheets, empty spreadsheets, active and invalid `gid` handling, named ranges, read-only state, permission failure, malformed responses, partial batch failure, deep-link formatting, and the guarantee that the resolver never requests grid data or ranges.
- Verification:
  - `pnpm test -- src/sheets/structure.test.ts`.
  - `pnpm run compile`.
  - `pnpm check`.
  - `pnpm run build`.
  - `git diff --check`.
- Notes:
  - The resolver stays strictly metadata-only and does not request cell content.
  - Deep links use the already-observed Sheets URL format `.../edit#gid=...`, keeping this task aligned with real URLs already handled by the tab collector.
  - `P04-T02` remains blocked, but that no longer prevents the rest of Phase 4 from continuing.
- Next:
  - Start `P04-T04 - Docs tabs resolver`.

## 2026-06-23 - P04-T04 Docs tabs resolver

- Started from:
  - Branch `phase/04-file-resolver-explorer`.
  - `P04-T03` checkpoint commit `f381d4f feat(sheets): resolve spreadsheet structure`.
  - The updated Picker research baseline was already recorded in `docs/adr/ADR-0013-phase-4-picker-architecture.md`.
- Tasks completed:
  - `P04-T04 - Docs tabs resolver`.
- Added:
  - `src/docs/tabs.ts` with a metadata-first Docs tabs resolver that requests `documents.get` using `includeTabsContent=true` and a minimal fields mask.
  - Recursive tabs-tree validation, stable tab IDs, parent-child relationships, active-tab parsing from the browser URL, legacy/no-tabs fallback handling, normalized deep links, and per-file batch isolation.
  - `src/docs/tabs.test.ts` covering single-tab documents, multiple root tabs, nested child tabs, stable IDs, ordering, missing titles, active and missing active tabs, permission failure, malformed responses, legacy fallback, deep-link formatting, and no heavy content fetches by default.
- Verification:
  - `pnpm test -- src/docs/tabs.test.ts`.
  - `pnpm run compile`.
  - `git diff --check`.
- Notes:
  - The resolver remains metadata-first; it does not fetch body content in the request path.
  - The ADR now records the official Google Picker desktop/mobile flow as a compliant browser-based path, but the repository still lacks the companion origin, callback, token exchange, and handoff infrastructure required to unblock it.
  - `P04-T05 - Slides resolver` is now the next ready task.
- Next:
  - Start `P04-T05 - Slides resolver`.

## 2026-06-23 - P04-T05 Slides resolver

- Started from:
  - Branch `phase/04-file-resolver-explorer`.
  - `P04-T04` checkpoint commit `52a824e feat(docs): resolve document tab structure`.
  - Docs tabs resolution and the existing Picker blocker checkpoint were already in place.
- Tasks completed:
  - `P04-T05 - Slides resolver`.
- Added:
  - `src/slides/structure.ts` with a metadata-first Slides resolver that requests `presentations.get` using a minimal fields mask.
  - Stable slide object IDs, order preservation, active-slide parsing from the browser URL, notes-presence detection from metadata only, lazy thumbnail strategy, normalized deep links, and per-file batch isolation.
  - `src/slides/structure.test.ts` covering multiple slides, ordering, stable object IDs, empty presentations, active and missing active slides, notes presence, permission failure, malformed responses, lazy thumbnail behavior, deep-link formatting, and metadata-only loading.
- Verification:
  - `pnpm test -- src/docs/tabs.test.ts src/slides/structure.test.ts`.
  - `pnpm run compile`.
  - `pnpm run build`.
  - `git diff --check`.
- Notes:
  - The resolver avoids requesting page elements or thumbnail content during initial resolution.
  - Deep links use the observed Slides URL format `.../edit#slide=id.{slideId}`.
  - `P04-T06 - Explorer UI` is now the next ready task.
- Next:
  - Start `P04-T06 - Explorer UI`.

## 2026-06-25 - P04-T02 hosted Picker bridge scaffold

- Started from:
  - Branch `phase/04-file-resolver-explorer`.
  - Phase 4 core implementation already complete through `dc6dada docs(state): checkpoint Phase 4 picker bridge`.
  - `P04-T02` still blocked on a compliant release architecture and deployment path.
- Tasks completed:
  - Implemented the repository-side hosted Picker bridge scaffold for `P04-T02`.
- Added:
  - `apps/picker-bridge/src/flow.ts` with typed picker session creation, state validation, short TTL handling, one-time consume protection, duplicate file-ID normalization, and callback/error result shaping.
  - `apps/picker-bridge/src/flow.test.ts` covering unauthorized extension IDs, successful callback flow, replay rejection, invalid state, expired sessions, malformed callback payloads, and exchange failures.
  - `src/picker-bridge/config.ts` for extension-safe public bridge URL configuration and `src/picker-bridge/client.ts` plus tests for session creation, polling, timeout/expiry, and token-free result handling.
  - `picker/select-files` runtime messaging, background bridge wiring, and Explorer UI integration that keeps all bridge and OAuth work outside React and preserves browser-tab-first dedupe behavior.
  - `docs/PICKER_BRIDGE_DEPLOY.md` and updates to `docs/GOOGLE_CLOUD_SETUP.md` plus `docs/adr/ADR-0013-phase-4-picker-architecture.md` for deployment requirements, server-only secrets, and the remaining grant-verification risk.
- Verification:
  - `pnpm run compile`.
  - `pnpm test -- src/messaging/client.test.ts src/background/runtime.test.ts src/explorer/file-selection.test.ts src/picker-bridge/client.test.ts apps/picker-bridge/src/flow.test.ts`.
  - `pnpm test -- entrypoints/sidepanel/ExplorerWorkspace.test.tsx`.
  - `pnpm run build`.
  - `pnpm check`.
  - `git diff --check`.
- Notes:
  - The repository now contains a compliant hosted-bridge scaffold and Explorer integration.
  - `P04-T02` is still not `DONE` because the bridge is not deployed and the selected-file access path still needs manual proof with real credentials and a real picked file.
  - If deployed verification shows that Picker-granted file access does not transfer to the extension's own `drive.file` token path, the bridge will need to proxy picked-file metadata or the architecture must be revised before Phase 4 can be marked complete.
- Next:
  - Deploy the hosted bridge and run the `P04-T02` manual verification matrix.
# Session Log

## 2026-06-30 - Phase 4 closure checkpoint

- Manual verification passed for native Workspace browser-tab resolution, public Office link-shared `.xlsx`, `.docx`, and `.pptx` resolution, Picker-backed private Office authorization, unsupported-tab ignore behavior, deduplication, copy-link actions, persistence, and secret-free UI/storage/logs.
- Phase 4 closing quality gate passed:
  - `pnpm format:check`
  - `pnpm lint`
  - `pnpm typecheck`
  - `pnpm test`
  - `pnpm run build`
  - `git diff --check`
- Phase 4 is complete. `P05-T01 - Export domain model` is the only `READY` task.

## 2026-07-01 - Phase 4 final manual verification checkpoint

- Verified manual closeout for runtime-captured Office XLSX worksheet deep links: each selected worksheet now copies only its unique URL, multiple selections copy unique URLs one per line, the correct worksheet opens for every copied URL, the previously active worksheet is restored after mapping, hidden worksheets do not fall back to duplicate parent links, and native Workspace plus public/Picker-authorized Office resolution remain intact.
- Re-ran the Phase 4 closing gate successfully:
  - `pnpm format:check`
  - `pnpm lint`
  - `pnpm typecheck`
  - `pnpm test`
  - `pnpm run build`
  - `git diff --check`
- Phase 4 remains complete and `P05-T01 - Export domain model` remains the only `READY` task.

## 2026-06-30 - P04-T02 public Office link-shared resolution checkpoint

- Preserved `resourceKey` from browser-scanned Workspace URLs through `parseWorkspaceUrl`, collector normalization, Explorer resolution requests, persistence snapshots, and the hosted bridge client.
- Reordered browser Office resolution so anonymous hosted-bridge resolution runs before Picker authorization fallback for `.xlsx`, `.docx`, and `.pptx` files opened in Google editors.
- Updated the hosted bridge public Office resolver to send `X-Goog-Drive-Resource-Keys` on both Drive metadata and `alt=media` download requests, while keeping the API key server-only and still returning normalized structure payloads only.
- Added typed public Office failure states for missing resource keys, API-key misconfiguration, download-disabled files, corrupted Office blobs, and genuine Office authorization fallback.
- Verification:
  - `pnpm exec vitest run --pool threads --maxWorkers 1 src/collector/url-parser.test.ts src/explorer/persistence.test.ts src/picker-bridge/client.test.ts apps/picker-bridge/src/public.test.ts apps/picker-bridge/src/app.test.ts src/background/message-router.test.ts entrypoints/sidepanel/ExplorerWorkspace.test.tsx`.
  - `pnpm typecheck`.
  - `pnpm --dir apps/picker-bridge run build`.
  - `pnpm run build`.
  - `git diff --check`.
- Notes:
  - Public link-shared Office files should now resolve without Picker when anonymous Drive download is allowed and the correct resource key is present.
  - `P04-T02` remains `BLOCKED` on real bridge deployment, real Google credentials, and manual proof for both native Workspace and public Office browser-tab resolution.
- Next:
  - Deploy the bridge with real credentials and manually verify browser-tab resolution for native Workspace files plus public `.xlsx`, `.docx`, and `.pptx` links.

## 2026-06-25 - P04-T02 deployable bridge implementation

- Converted `apps/picker-bridge` from a pure scaffold into a deployable Node.js bridge app for Vercel using `apps/picker-bridge/server.ts` plus `apps/picker-bridge/src/app.ts`.
- Added required HTTP routes for health, session create/status/consume, browser start, and OAuth callback.
- Replaced production session storage assumptions with a `PickerSessionStore` abstraction and implemented:
  - Upstash Redis REST storage for deployed environments with TTL-backed session persistence and scripted atomic consume/rate-limit operations.
  - Memory storage only for unit tests and explicit local development.
- Added signed session binding tokens and signed OAuth `state` values so session polling and consume do not trust extension IDs from JSON payloads alone.
- Added server-side Google OAuth code exchange and allowlisted Drive metadata resolution for selected Docs, Sheets, and Slides files only.
- Kept the current data plane on Path A semantics: bridge returns selected file IDs and minimal metadata, without returning tokens or creating a generic Google API proxy.
- Updated the extension bridge client to create sessions with the exact extension origin, poll status without file payloads, and consume results once only after the bridge reports `selected`.
- Updated picker bridge build config and `wxt.config.ts` so `WXT_PICKER_BRIDGE_PUBLIC_URL` adds only the exact configured host permission and never `<all_urls>` or wildcard HTTPS hosts.
- Added focused coverage for bridge routes, store adapters, rate limiting, one-time consume, signed state handling, manifest host permission generation, and token/code-free responses.
