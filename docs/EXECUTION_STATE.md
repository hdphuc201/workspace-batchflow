# Execution State

## Current State

- Phase: Phase 4 - File resolver and internal structure explorer
- Task: `P05-T01 - Export domain model`
- Status: `READY`
- Latest completed: `Phase 4 - File resolver and internal structure explorer`
- Blocker: None
- Exact next action: Start `P05-T01 - Export domain model` without beginning implementation for later Phase 5 tasks.

## Current phase

Phase 4 - File resolver and internal structure explorer.

Status: Phase 3 is complete on branch `phase/03-google-integration`. `P03-T01 - Google Cloud setup guide`, `P03-T02 - Scope matrix`, `P03-T03 - Auth service`, `P03-T04 - Google API base client`, `P03-T05 - Mock server and fixtures`, and `P03-T06 - Auth UI` are complete. Phase 4 is now complete on branch `phase/04-file-resolver-explorer`. Browser-tab Workspace resolution, public Office link-shared resolution, Picker-backed private Office authorization, runtime-captured Office worksheet deep links, Explorer deduplication, copy-link actions, and persistence all passed manual verification. Phase 5 has not started; only `P05-T01` is `READY`.

## Current task

`P05-T01 - Export domain model`

Main task status: `READY`.

## Completed this session

- Reopened the Phase 4 authorization architecture after manual testing proved `drive.file` alone does not make browser-tab scanning viable for Docs, Sheets, and Slides files the user can already open.
- Expanded extension OAuth scope usage to include:
  - `documents.readonly`
  - `spreadsheets.readonly`
  - `presentations.readonly`
  while keeping `drive.file` for Picker-selected or app-scoped Drive files.
- Updated the background resolver flow so browser-tab Workspace files now resolve in deterministic order:
  - authenticated product resolver first;
  - hosted public bridge fallback second;
  - typed per-file error state if neither succeeds.
- Added a narrow hosted public Workspace resolver route on the bridge plus a server-only `GOOGLE_PUBLIC_API_KEY` configuration path. The bridge still returns only normalized structure payloads and never exposes the key, OAuth code, or tokens to the extension.
- Updated Explorer scan behavior so unsupported tabs are ignored by default, browser-tab resolution no longer implies “use Picker” as the only fix, and scan summaries distinguish supported Workspace files from ignored tabs.
- Added focused coverage for the new public bridge client path, bridge route handling, browser-tab public fallback in the background router, and updated Explorer status assertions.
- Preserved `resourceKey` from browser-scanned URLs through normalization, messaging, Explorer requests, persistence, and bridge public resolution so link-shared Office files can resolve anonymously when Google Drive requires the resource key.
- Reordered browser Office resolution so the hosted public bridge runs before Picker authorization fallback, and added typed public Office failures for `resource_key_required`, `api_key_misconfigured`, `download_disabled`, `office_authorization_required`, and corrupted Office blobs.
- Completed manual verification for:
  - native Google Sheets, Docs, and Slides browser-tab resolution without Picker;
  - public link-shared `.xlsx`, `.docx`, and `.pptx` resolution;
  - private Office authorization through Picker;
  - unsupported-tab ignore behavior;
  - browser/Picker deduplication;
  - copy-link actions and persistence;
  - secret-free UI, storage, and logs.
- Passed the Phase 4 closing quality gate:
  - `pnpm format:check`
  - `pnpm lint`
  - `pnpm typecheck`
  - `pnpm test`
  - `pnpm run build`
  - `git diff --check`

- Converted `apps/picker-bridge` into a deployable Node.js bridge app for Vercel with `server.ts`, real HTTP routes, signed session binding, signed OAuth state, server-side code exchange, MIME-filtered Drive metadata validation, and token/code-free extension responses.
- Replaced production in-memory session assumptions with a `PickerSessionStore` abstraction plus:
  - Upstash Redis REST storage for deployed environments with TTL-backed persistence and scripted atomic consume/rate-limit operations.
  - memory storage only for unit tests and explicit local development.
- Updated the extension bridge client so session creation uses the exact extension origin, status polling does not return selection payloads, and one-time consume returns selected file IDs plus minimal metadata only after the bridge reaches `selected`.
- Updated picker bridge config and manifest generation so `WXT_PICKER_BRIDGE_PUBLIC_URL` adds only the exact configured bridge host permission, with tests for valid, invalid, localhost, credentialed, and placeholder URLs.
- Added focused automated coverage for bridge routes, store adapters, one-time consume replay rejection, concurrent consume behavior, rate limiting, signed state validation, and manifest host-permission generation.

- Implemented the repository-side hosted Picker bridge scaffold for `P04-T02`.
- Added `apps/picker-bridge/src/flow.ts` plus focused tests for short-lived picker sessions, state validation, one-time consume, timeout/expiry, malformed callbacks, duplicate file-ID normalization, and exchange-failure handling.
- Added `src/picker-bridge/config.ts` and `src/picker-bridge/client.ts` plus focused tests for extension-safe public bridge configuration, bridge session creation, polling, timeout handling, and token-free bridge results.
- Extended runtime messaging with `picker/select-files`, added background bridge wiring, and kept all Picker I/O behind the background layer instead of React.
- Updated `entrypoints/sidepanel/ExplorerWorkspace.tsx` to surface bridge-configured Picker state, preserve browser-tab-first ordering, dedupe Picker files by Drive file ID, and keep the button disabled whenever the bridge is unavailable or not configured.
- Added `docs/PICKER_BRIDGE_DEPLOY.md` and updated `docs/GOOGLE_CLOUD_SETUP.md` plus `ADR-0013` with the hosted deployment requirements, server-only secrets, and the remaining proof obligation around picked-file resolution under `drive.file`.
- Re-ran the full quality gate after the Picker scaffold: `pnpm check`, `pnpm run compile`, `pnpm run build`, and `git diff --check` all passed.

- Completed `P04-T05 - Slides resolver`.
- Added `src/slides/structure.ts` as a metadata-first Slides resolver built on the Phase 3 Google API client, with minimal `presentations.get` fields, active-slide parsing from the browser URL, stable slide IDs, ordering, notes-presence detection from metadata only, lazy thumbnail strategy, deep-link formatting, and per-file batch isolation.
- Added `src/slides/structure.test.ts` with focused coverage for multiple slides, ordering, stable object IDs, empty presentations, active and missing active slides, notes presence, permission failure, malformed responses, lazy thumbnail behavior, deep-link formatting, and metadata-only loading.
- Marked `P04-T07 - Selection persistence` as `DONE` after adding Explorer draft persistence and reload rehydration.

- Completed `P04-T04 - Docs tabs resolver`.
- Added `src/docs/tabs.ts` as a metadata-first Docs tabs resolver built on the Phase 3 Google API client, with recursive tabs-tree validation, `includeTabsContent=true` plus a minimal fields mask, active-tab parsing from the browser URL, legacy/no-tabs fallback handling, stable tab IDs, nested parent-child tabs, deep-link formatting, and per-file batch isolation.
- Added `src/docs/tabs.test.ts` with focused coverage for single-tab documents, multiple root tabs, nested child tabs, stable IDs, order preservation, missing titles, active and missing active tabs, permission failure, malformed responses, legacy fallback, deep-link formatting, and no heavy content fetches by default.
- Updated `docs/adr/ADR-0013-phase-4-picker-architecture.md` with the 2026-06-23 official Google Picker desktop/mobile flow research showing a compliant browser-based companion path and confirming the current repository still lacks the hosted origin, OAuth callback, code-exchange, and extension handoff pieces needed to unblock Picker.
- Marked `P04-T04` as `DONE` and promoted `P04-T05 - Slides resolver` to the next `READY` task.

- Completed `P04-T03 - Sheets structure resolver`.
- Added `src/sheets/structure.ts` as a metadata-only Sheets resolver on top of the Phase 3 Google API client, using a minimal `spreadsheets.get` field mask, active `gid` parsing from the Phase 2 URL parser, stable sheet selection IDs, named range extraction, per-sheet deep links, read-only carry-through, and per-file batch isolation.
- Added `src/sheets/structure.test.ts` with focused coverage for multiple sheets, hidden sheets, order/index preservation, empty spreadsheets, active and invalid `gid` handling, named ranges, read-only state, permission failure, malformed responses, partial batch failure, deep-link formatting, and the guarantee that no grid data or ranges are requested.
- Marked `P04-T03` as `DONE` and promoted `P04-T04 - Docs tabs resolver` to the next `READY` task.

- Researched `P04-T02 - Google Picker integration` against the current official Google Picker and Chrome MV3 remotely hosted code documentation on 2026-06-23.
- Added `docs/adr/ADR-0013-phase-4-picker-architecture.md` and concluded that a direct in-extension Google Picker implementation is currently blocked under Chrome MV3 policy and current repo constraints.
- Added `src/explorer/file-selection.ts` plus `src/explorer/file-selection.test.ts` to define the `FileSelectionProvider` abstraction, unavailable/not-configured provider behavior, and canonical browser-first then picker-second merge policy without exposing tokens.
- Marked `P04-T02` as `BLOCKED` and promoted `P04-T03 - Sheets structure resolver` to the next `READY` task so Phase 4 can continue safely from browser tabs and fixtures.

- Completed `P04-T01 - Drive metadata adapter`.
- Added `src/drive/metadata.ts` as a typed background-only Drive metadata resolver built on the Phase 3 Google API client, with minimal `files.get` fields, runtime schema validation, MIME mapping, shared-drive support, shortcut target resolution, cycle/depth guards, read-only detection, per-file error mapping, batch isolation, and redacted adapter logging.
- Added `src/drive/metadata.test.ts` with focused coverage for Sheets/Docs/Slides MIME mapping, unsupported MIME, minimal field requests, shared drives, read-only flags, shortcut success, shortcut target missing, shortcut cycle/depth failures, permission denied, not found, `drive.file` authorization-required mapping for tab-discovered files, malformed responses, network/rate/quota errors, partial batch failure, and redacted logging.
- Recorded the current official Phase 4 API and policy research baseline in `docs/DECISIONS.md`, including Drive `files.get`, shortcuts, shared drives, `drive.file`, Sheets `spreadsheets.get`, Docs tabs, Slides `presentations.get`, Google Picker guidance, and Chrome MV3 remotely hosted code policy sources reviewed on 2026-06-23.
- Marked `P04-T01` as `DONE` and `P04-T02 - Google Picker integration` as the next `READY` task.

- Completed Phase 3 and marked manual OAuth verification `PASSED`.
- Confirmed the generated manifest now includes `oauth2` with `identity`, the Phase 3 `drive.file` scope, no `client_secret`, and no `<all_urls>`.
- Prepared Phase 4 handoff by marking `P04-T01 - Drive metadata adapter` as `READY` and setting the exact next action to start that task.

- Fixed the Phase 3 manifest OAuth configuration bug.
- Moved manifest OAuth resolution into `manifest: () => ({ ... })` so WXT reads `.env*` before `oauth2` is generated.
- Standardized the preferred local OAuth variable to `WXT_GOOGLE_OAUTH_CLIENT_ID` while keeping legacy `WBF_*` fallback support for local migration.
- Added coverage for OAuth config resolution, invalid/placeholder handling, and generated manifest behavior so `oauth2` is now tested directly.

- Completed the Phase 3 review and quality gate.
- Confirmed the implementation remains within Phase 3 scope: no Google Picker, no Drive metadata adapter, no Sheets/Docs/Slides readers, no backend, no `<all_urls>`, no client secret, and no persistent access-token storage.
- Re-ran `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm run compile`, `pnpm run build`, `pnpm check`, and `git diff --check`; all passed after stabilizing the full side panel suite with real-timer cleanup in `App.test.tsx`.
- Rebuilt the extension and reviewed `.output/chrome-mv3/manifest.json`; the generated MV3 manifest still contains only `sidePanel`, `tabs`, and `identity` permissions plus the allowlisted Google API host permissions, with no `<all_urls>`, `oauth2`, or `client_secret` in the unconfigured build.
- Manual OAuth verification is still pending. The manifest bug is fixed, but the consent flow still needs to be rerun with the local development client ID after rebuilding the extension.

- Completed `P03-T06 - Auth UI`.
- Added a Google connection panel in Settings that resolves auth state from the background layer, supports connect/retry/disconnect flows, explains least-privilege scope and privacy behavior, and exposes development setup help without calling `chrome.identity` from React.
- Added side panel UI coverage for disconnected, not-configured, connect success, cancelled, denied, network error, retry, disconnect, reload persistence, accessible status text, and duplicate-connect prevention.

- Completed `P03-T05 - Mock server and fixtures`.
- Added representative auth, Drive, Sheets, Docs, and Slides fixtures plus dependency-free identity and fetch mock helpers for deterministic Phase 3 and later Google tests.
- Recorded the testing decision to keep Google mocks local and dependency-free instead of adding MSW in Phase 3.

- Completed `P03-T04 - Google API base client`.
- Added an allowlisted Google API HTTP client with typed endpoints, bounded retry/backoff, timeout and external cancellation handling, one-time 401 token refresh, redacted logging, and JSON/binary/empty-response foundations.
- Updated manifest generation to emit only the specific Google API host permissions required for Drive, Docs, Sheets, and Slides endpoints, with no `<all_urls>` and no client secret.
- Added focused Google API client coverage for JSON, binary, empty responses, timeout, cancellation, 401 refresh, repeated 401 stop, 403 insufficient scope, 404, 429 `Retry-After`, 500 retry, malformed JSON, network failure, redacted logging, and non-allowlisted host rejection.

- Completed `P03-T03 - Auth service`.
- Added build-time Google OAuth config resolution, Chrome identity adapter abstractions, a background-only Google auth service, and typed runtime auth messaging for `auth/status`, `auth/connect`, `auth/disconnect`, and `auth/retry`.
- Updated the extension manifest pipeline to add the `identity` permission and emit `oauth2` only when a valid client ID is configured, so CI and mock builds can stay unconfigured without embedding secrets.
- Added auth service, messaging client, router, and background runtime coverage for connected/disconnected/not-configured states, consent cancellation/denial, token invalidation, worker restart resilience, and token-safe message payloads.

- Completed `P03-T02 - Scope matrix`.
- Rewrote `docs/API_SCOPES.md` into a least-privilege scope matrix with official source citations, Phase 3 request rationale, verification impact, and explicit deferrals for sensitive or restricted scopes.
- Added `ADR-0012` to lock Phase 3 to `drive.file` only and defer email/profile or broad Drive access until a later phase proves the need.

- Completed `P03-T01 - Google Cloud setup guide`.
- Added `docs/GOOGLE_CLOUD_SETUP.md` with official Chrome and Google sources checked on 2026-06-23, separate development/production project guidance, extension-ID stability notes, Chrome Extension OAuth client guidance, least-privilege setup rules, manual verification steps, and troubleshooting.
- Confirmed current official guidance still supports manifest `oauth2`, `chrome.identity`, extension-ID-bound OAuth clients, and `drive.file` as the recommended non-sensitive starting scope.

- Confirmed Phase 1 remained complete and `P02-T01 - URL parser` was the exact next ready task.
- Re-ran the baseline quality gate with `pnpm check` and `pnpm run build`; both passed before Phase 2 changes.
- Switched to `develop`, observed that the initial Phase 2 branch creation had not inherited the Phase 1 tip, and corrected the branch lineage with a fast-forward-only merge from `phase/01-foundation`.
- Created and checked out `phase/02-tab-collector`.
- Completed `P02-T01 - URL parser`.
- Added a pure `src/collector/url-parser.ts` module that classifies Google Docs, Sheets, Slides, Forms, Drive, browser-internal, invalid, and non-Workspace URLs without network calls or UI dependencies.
- Added table-driven parser coverage for Docs, Sheets, Slides, Forms, Drive, invalid URLs, duplicate query parameters, Unicode, internal item IDs, unsupported protocols, and Chrome internal URLs.
- Completed `P02-T02 - Scan tabs adapter`.
- Added a typed `src/collector/tab-scan.ts` adapter that scans the current window, all normal windows, the current tab group, or explicit tab IDs with deterministic browser ordering and safe error mapping.
- Extended the validated runtime messaging foundation with `collector/scan-tabs` request and response schemas plus a client helper and background routing.
- Added the Chrome `tabs` permission after documenting why `activeTab` is insufficient and why `tabGroups` plus host permissions remain unnecessary in this phase.
- Completed `P02-T03 - Normalize and deduplicate`.
- Added a pure `src/collector/normalize.ts` pipeline that turns scanned tabs into parsed collector records, then applies deterministic filter, dedupe, and statistics helpers without mutating input data.
- Added normalization coverage for missing URLs, Workspace internal item IDs, stable first-occurrence dedupe across all supported modes, mixed-window filtering, and unsupported item counting.
- Completed `P02-T04 - Collector UI`.
- Replaced the Collect placeholder with a scan-driven side panel interface that consumes the background adapter and pure normalization pipeline without direct Chrome API calls.
- Added scan controls, filters, grouping, selection actions, metadata display, unsupported badges, loading/error states, and accessible labels in the side panel.
- Added integrated side panel tests for empty state, scan success, loading, scan error, filter controls, dedupe behavior, selection controls, keyboard-accessible controls, and browser-order rendering.
- Completed `P02-T05 - Output formatter`.
- Added a pure formatter module covering URL, title, Markdown, CSV, JSON, HTML, and custom-template outputs plus newline selection, character counts, and warning emission for unknown template tokens.
- Added preview wiring to the Collect view so the current selection renders through the formatter without introducing clipboard or download side effects yet.
- Added formatter coverage for Markdown escaping, HTML escaping, CSV injection neutralization, JSON validity, custom template warnings, Unicode-safe handling, and empty selections.
- Added Clipboard API copy fallback helpers and Blob/object URL download helpers for preview output, with filename/MIME utilities and focused tests.
- Wired the side panel preview actions to copy or download the current selection output with accessible success/error feedback.
- Updated phase state docs to mark `P02-T06` complete and prepare `P02-T07` as the next task.
- Moved phase state to `P02-T07 - Saved sessions` and marked the task `IN_PROGRESS` before implementing persistent saved collection storage.
- Added a versioned saved-session repository on the IndexedDB foundation with session restore, duplicate, delete, import/export, and safe URL opening helpers.
- Added saved-session controls to the Collect view for save, list, rename, duplicate, delete, restore, copy/export JSON, and open-in-window actions.
- Completed `P02-T07 - Saved sessions`, ran the Phase 2 quality gate, and prepared the branch for Phase 3 readiness.

## Environment

- OS: Windows environment using PowerShell. Direct OS version command was blocked by sandbox during exploration.
- Node: `v22.15.0`.
- pnpm: `10.18.3`.
- Git: `2.48.1.windows.1`.
- Git remote: none configured.
- WXT: `0.20.26`.
- React: `19.2.7`.
- React DOM: `19.2.7`.
- TypeScript: `5.9.3`.
- ESLint: `10.5.0`.
- Prettier: `3.8.4`.
- Vitest: `4.1.9`.
- jsdom: `29.1.1`.

## Verification

- `pnpm test -- src/drive/metadata.test.ts`: passed with 11 focused tests for Drive metadata resolution, shortcut handling, error mapping, batch isolation, and redacted logging.
- `pnpm test -- src/explorer/file-selection.test.ts`: passed with 4 focused tests for the unavailable/not-configured provider flow, static provider contract, browser-first dedupe ordering, and picker-supported-kind checks.
- `pnpm test -- src/sheets/structure.test.ts`: passed with 5 focused tests for metadata-only sheet structure resolution, active `gid` handling, named ranges, deep links, error mapping, and no-grid-data requests.
- `pnpm run compile`: passed after adding the Drive metadata resolver.
- `pnpm check`: passed after the `P04-T01`, `P04-T02`, and `P04-T03` checkpoints; 23 test files and 195 tests passed.
- `pnpm run build`: passed after the `P04-T01`, `P04-T02`, and `P04-T03` checkpoints.
- `git diff --check`: passed after the `P04-T01`, `P04-T02`, and `P04-T03` checkpoints.
- Diff review: passed for `P04-T01`, the `P04-T02` blocker checkpoint, and `P04-T03`; the Sheets resolver stays metadata-only, does not request grid data or cell values, reuses the existing URL parser for `gid` detection, and returns stable per-sheet links for later explorer UI work.

- `pnpm test -- src/auth/config.test.ts wxt.config.test.ts`: passed after the env-loading fix; config resolution and manifest generation now cover missing, valid, placeholder, invalid, and deterministic scope cases.

- `pnpm format:check`: passed during the Phase 3 quality gate.
- `pnpm lint`: passed during the Phase 3 quality gate.
- `pnpm typecheck`: passed during the Phase 3 quality gate.
- `pnpm test`: passed during the Phase 3 quality gate; 20 test files and 175 tests passed.
- `pnpm run compile`: passed during the Phase 3 quality gate.
- `pnpm run build`: passed during the Phase 3 quality gate.
- `pnpm check`: passed during the Phase 3 quality gate; 20 test files and 175 tests passed.
- `git diff --check`: passed during the Phase 3 quality gate.
- Generated manifest review after the final rebuild: `oauth2` configured `yes`, valid client ID suffix `yes`, scope count `1`, `identity` present `yes`, `client_secret` `no`, `<all_urls>` `no`.
- Manual OAuth verification checklist passed locally against the development Chrome Extension client ID.
- `rg -n "client_secret|refresh_token|access_token|Bearer [A-Za-z0-9._-]+" src entrypoints docs .env.example`: reviewed matching lines and confirmed hits are limited to documentation, redaction logic, and test fixtures; no real secrets or tokens are committed.
- Diff review: passed for the Phase 3 closeout; the implementation stays within scope, does not leak access tokens to UI or storage, and does not start Phase 4 work.

- `pnpm test -- entrypoints/sidepanel/GoogleAuthSettings.test.tsx entrypoints/sidepanel/App.test.tsx`: passed with 24 focused UI tests.
- `pnpm run compile`: passed after `P03-T06`.
- `pnpm check`: passed after `P03-T06`; 18 test files and 160 tests passed.
- `pnpm run build`: passed after `P03-T06`.
- `git diff --check`: passed after `P03-T06`.
- Diff review: passed for `P03-T06`; the side panel uses typed background messages for auth state, does not render tokens, disables duplicate connect requests, and keeps the collector usable without login.

- `pnpm test -- src/google/mock.test.ts src/google/client.test.ts src/auth/service.test.ts`: passed with 33 focused tests for fixtures, mock harness behavior, auth mocks, and Google API client integration with the new helpers.
- `pnpm run compile`: passed after `P03-T05`.
- `pnpm check`: passed after `P03-T05`; 17 test files and 149 tests passed.
- `pnpm run build`: passed after `P03-T05`.
- `git diff --check`: passed after `P03-T05`.
- Diff review: passed for `P03-T05`; fixtures contain no real user content or tokens, mock state resets cleanly, and the harness stays local without introducing network interception dependencies.

- `pnpm test -- src/google/client.test.ts`: passed with 17 focused tests for the Google API client foundation.
- `pnpm run compile`: passed after `P03-T04`.
- `pnpm check`: passed after `P03-T04`; 16 test files and 143 tests passed.
- `pnpm run build`: passed after `P03-T04`.
- Generated manifest review after `P03-T04`: `host_permissions` contains only `https://www.googleapis.com/*`, `https://drive.googleapis.com/*`, `https://docs.googleapis.com/*`, `https://sheets.googleapis.com/*`, and `https://slides.googleapis.com/*`; `permissions` contains `sidePanel`, `tabs`, and `identity`; no `<all_urls>`, `oauth2`, or `client_secret` entries are present in the unconfigured build.
- `git diff --check`: passed after `P03-T04`.
- Diff review: passed for `P03-T04`; the client only accepts allowlisted Google hosts, avoids arbitrary URL fetches, keeps retry bounded, and does not log authorization headers or document bodies.

- `pnpm test -- src/auth/service.test.ts src/messaging/client.test.ts src/background/message-router.test.ts src/background/runtime.test.ts`: passed with 36 focused tests for auth service and runtime message behavior.
- `pnpm run compile`: passed after `P03-T03`.
- `pnpm check`: passed after `P03-T03`; 15 test files and 126 tests passed.
- `pnpm run build`: passed after `P03-T03`.
- Generated manifest review after `P03-T03`: `permissions` contains `sidePanel`, `tabs`, and `identity`; `oauth2` is omitted when no valid client ID is configured; no client secret is present.
- `git diff --check`: passed after `P03-T03`.
- Diff review: passed for `P03-T03`; auth logic stays in the background layer behind an identity adapter, access tokens stay out of runtime responses, and builds remain functional without real OAuth credentials.

- `pnpm check`: passed after `P03-T02`; 14 test files and 112 tests passed.
- `pnpm run build`: passed after `P03-T02`.
- `git diff --check`: passed after `P03-T02`.
- Diff review: passed for `P03-T02`; scope claims stay within official Chrome and Google documentation, avoid unjustified broad Drive access, and explicitly document the remaining `drive.file` limitation for tab-discovered files.

- `git status --short --branch`: confirmed branch `phase/03-google-integration` with a clean worktree before starting edits.
- `git log -10 --oneline`: confirmed Phase 2 tip `a0f33f5 Merge pull request #2 from hdphuc201/phase/02-tab-collector`.
- `git branch --show-current`: confirmed the active branch is `phase/03-google-integration`.
- Official OAuth research on 2026-06-23: reviewed Chrome `chrome.identity`, Chrome manifest `oauth2`, Chrome OAuth tutorial, Drive scope guidance, Docs/Sheets/Slides scope pages, and Google OAuth verification requirements.
- `pnpm check`: passed before Phase 3 edits with 14 test files and 112 tests, and passed again after `P03-T01`.
- `pnpm run build`: passed before Phase 3 edits and passed again after `P03-T01`.
- `git diff --check`: passed after `P03-T01`.
- Diff review: passed for `P03-T01`; the setup guide keeps OAuth instructions secret-safe, avoids unsupported client-secret flows, and does not introduce Phase 4 implementation.

- `git status --short --branch`: confirmed a clean Phase 1 worktree before starting and a clean `phase/02-tab-collector` branch after correcting lineage.
- `git log -10 --oneline`: confirmed `ef7578f docs(state): complete Phase 1 foundation` was the current tip before Phase 2 work began.
- `pnpm check`: passed before Phase 2 changes; 8 test files and 40 tests passed.
- `pnpm run build`: passed before Phase 2 changes.
- `git merge --ff-only phase/01-foundation`: passed on `phase/02-tab-collector` to correct the branch base after the initial branch creation inherited stale `develop`.
- `pnpm test -- src/collector/url-parser.test.ts`: passed with 18 tests.
- `pnpm run compile`: passed after adding the parser module and tests.
- `pnpm check`: passed after `P02-T01`; 9 test files and 58 tests passed.
- `pnpm run build`: passed after `P02-T01`.
- `git diff --check`: passed after `P02-T01`.
- Diff review: passed for the parser scope; URL parsing stays pure and outside React components.
- `pnpm test -- src/collector/tab-scan.test.ts src/background/message-router.test.ts src/messaging/client.test.ts src/background/runtime.test.ts`: passed with 32 tests.
- `pnpm run compile`: passed after adding the tab scanning adapter and message contract.
- `pnpm check`: passed after `P02-T02`; 10 test files and 72 tests passed.
- `pnpm run build`: passed after `P02-T02`.
- Generated manifest review after `P02-T02`: `permissions` contains only `sidePanel` and `tabs`; no host permissions were added.
- `git diff --check`: passed after `P02-T02`.
- Diff review: passed for the adapter scope; Chrome APIs remain outside React components and tab scanning stays behind the background messaging contract.
- `pnpm test -- src/collector/normalize.test.ts`: passed with 7 tests.
- `pnpm run compile`: passed after adding normalization, filter, dedupe, and stats helpers.
- `pnpm check`: passed after `P02-T03`; 11 test files and 79 tests passed.
- `pnpm run build`: passed after `P02-T03`.
- `git diff --check`: passed after `P02-T03`.
- Diff review: passed for the normalization scope; helpers stay pure, keep first occurrence ordering, and do not mutate scanned input arrays.
- `pnpm test -- entrypoints/sidepanel/App.test.tsx`: passed with 10 tests.
- `pnpm run compile`: passed after wiring the collector UI to scan, filter, dedupe, and selection behavior.
- `pnpm check`: passed after `P02-T04`; 11 test files and 82 tests passed.
- `pnpm run build`: passed after `P02-T04`.
- `git diff --check`: passed after `P02-T04`.
- Diff review: passed for the UI scope; the Collect view uses runtime messaging plus pure helpers and does not call `chrome.tabs` directly.
- `pnpm test -- src/collector/output-formatter.test.ts entrypoints/sidepanel/App.test.tsx`: passed with 20 focused tests.
- `pnpm run compile`: passed after adding the formatter module and preview wiring.
- `pnpm check`: passed after `P02-T05`; 12 test files and 92 tests passed.
- `pnpm run build`: passed after `P02-T05`.
- `git diff --check`: passed after `P02-T05`.
- Diff review: passed for the formatter scope; output generation stays pure and UI preview remains read-only.

## Decisions pending

- `ADR-0007`: validated runtime message envelopes.
- `ADR-0008`: versioned storage adapters with managed extension stores.
- `ADR-0012`: Phase 3 uses only `drive.file` and defers broader Google OAuth scopes.
- `ADR-0013`: hosted Picker bridge architecture is chosen, but deployed proof is still pending for the picked-file access path.
- No additional Phase 1 review ADR was required.

## Known failures

- `pnpm install` emitted a pnpm 10 warning that dependency build scripts for `esbuild` and `spawn-sync` were ignored. Compile and build still passed.
- WXT dev mode auto-opened a browser during smoke; the WXT process was stopped and no repo WXT process remained.
- Prettier ignores `docs/` and the master plan to avoid formatting churn in Phase 0 documentation; source/config files are still checked.
- `P01-T05` keeps message scope limited to `core/ping`; no OAuth, Google API, tab collection, or job messaging was introduced.
- `P01-T06` keeps settings scope non-sensitive and does not introduce any real job manager, Phase 6 business logic, or OAuth/token persistence.
- `P01-T07` adds only quality automation; it does not publish, call external product APIs, or approve pnpm build scripts.
- Prettier and Git ignore local `.codex/` and `.serena/` directories so local agent metadata does not pollute quality checks or repository status.
- No Phase 1 review findings required a follow-up code fix commit.
- The hosted Picker bridge is not deployed yet, so the extension still cannot complete a real file-selection flow outside tests and scaffold wiring.
- The repository still lacks proof that a file selected through the hosted bridge can always be resolved later through the extension's own `drive.file` token path; if that proof fails after deployment, the architecture must shift to bridge-side metadata proxying for picked files.

## Exact next action

Deploy the hosted Picker bridge, configure its Web OAuth credentials and extension-ID allowlist, then run the `P04-T02` manual verification matrix with a real selected file.

## Resume instructions

1. Run `git status --short --branch` and `git log -5 --oneline`.
2. Read `AGENTS.md`.
3. Read this file.
4. Read `docs/TASKS.md`.
5. Read `docs/GOOGLE_CLOUD_SETUP.md`.
6. Read `docs/PICKER_BRIDGE_DEPLOY.md`.
7. Deploy the bridge and configure `WXT_PICKER_BRIDGE_PUBLIC_URL` plus the bridge server secrets outside Git.
8. Run the `P04-T02` manual verification matrix with a real Google account and real picked files.
9. Keep exactly one main task `IN_PROGRESS` at a time and checkpoint each task with verification plus a local commit before moving on.
