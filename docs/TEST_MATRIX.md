# Test Matrix

## Phase 0

| Area | Verification | Status | Evidence |
|---|---|---|---|
| Repository bootstrap | `git status --short` | PASSED | Expected Phase 0 files present before commit |
| Whitespace checks | `git diff --check` | PASSED | No whitespace errors |
| Scope guard | Review diff for no extension code | PASSED | Documentation and repo safety files only |
| Secret guard | Review diff and secret pattern scan | PASSED | Placeholder variable names only; no secret values |

## Future Gates

After Phase 1 scaffold, expected quality commands include format check, lint, typecheck, unit tests, build, extension E2E, `git diff --check`, and `git status --short`.

## Phase 1

| Area | Verification | Status | Evidence |
|---|---|---|---|
| Scaffold baseline | `pnpm run compile`, `pnpm run build` | PASSED | Passed before P01-T02 changes |
| Formatting | `pnpm format:check` | PASSED | Source/config files pass Prettier |
| Lint | `pnpm lint` | PASSED | ESLint flat config passes |
| Typecheck | `pnpm typecheck`, `pnpm run compile` | PASSED | TypeScript strict scaffold passes |
| Unit tests | `pnpm test` | PASSED | 1 popup render test passed |
| Aggregate check | `pnpm check` | PASSED | Format, lint, typecheck, and unit tests pass |
| Build | `pnpm run build` | PASSED | WXT Chrome MV3 production build passes |
| pnpm build scripts | `pnpm ignored-builds` | REVIEWED | `esbuild` and `spawn-sync` remain ignored; no approval needed |
| Diff hygiene | `git diff --check` | PASSED | No whitespace errors |
| Side panel shell | `pnpm test` | PASSED | Shell, app name, navigation, default Collect tab, nav switching, empty state, error boundary, and popup fallback covered |
| Side panel manifest | `pnpm run build`; inspect `.output/chrome-mv3/manifest.json` | PASSED | `side_panel.default_path` is `sidepanel.html`; `sidePanel` permission present |
| Background service worker | `pnpm test` | PASSED | Top-level listener registration, install/update handling, startup handling, ping response, unsupported message ignore, and sync/async side panel failure logging covered |
| Background manifest | `pnpm run build`; inspect `.output/chrome-mv3/manifest.json` | PASSED | `background.service_worker` is `background.js`; side panel and popup remain configured |
| Secret-safe logging | `pnpm test`; diff review | PASSED | Logger redacts `token`, `accessToken`, `apiKey`, and `authorization`; no raw secret values logged in new code |
| Runtime messaging foundation | `pnpm test` | PASSED | Typed request/response envelope, request ID matching, timeout, invalid payload, unsupported message, serialized errors, async background routing, listener cleanup, and side panel health ping covered |
| Runtime messaging build | `pnpm run compile`, `pnpm run build`, `pnpm check` | PASSED | Messaging modules, background router, and side panel ping integration pass strict typecheck and production build |
| Settings storage foundation | `pnpm test` | PASSED | Default settings, round trip, partial merge, invalid data fallback, and storage adapter error mapping covered without Chrome |
| IndexedDB foundation | `pnpm test` | PASSED | Initialization, schema migration, persistence across reopen, managed-store reset, and storage open error mapping covered with `fake-indexeddb` |
| Storage build | `pnpm run compile`, `pnpm run build`, `pnpm check` | PASSED | Storage repositories and adapters pass strict typecheck and production build without adding Phase 6 job logic |
| CI workflow | Workflow YAML review; local command parity check; `.output/chrome-mv3` artifact path review | PASSED | `.github/workflows/quality.yml` runs frozen-lockfile install, format, lint, typecheck, unit tests, compile, build, and uploads the built extension directory with concurrency enabled |
| Phase 1 manifest review | Inspect `.output/chrome-mv3/manifest.json` after build | PASSED | `background.service_worker` is `background.js`, `side_panel.default_path` is `sidepanel.html`, popup is `popup.html`, and only `sidePanel` permission is present |
| Phase 1 scope review | `git log --oneline ee4bd40..HEAD`; `git diff --stat ee4bd40..HEAD`; targeted search review | PASSED | No Phase 2 implementation, no OAuth/Google API/backend code, no long-running timers, no extra host permissions, and no committed build output or WXT demo leftovers found |
| E2E placeholder | `pnpm test:e2e` | REVIEWED | Command intentionally exits with `Playwright E2E is not configured yet.` Real extension E2E remains deferred to the planned later phase |
| Secret and debug scan | `rg -n "(apiKey|accessToken|authorization|Bearer |client_secret|token)" ...`; `rg -n "console\\.log|debugger|TODO|FIXME|WXT starter|Hello world|Counter"` ... | PASSED | Secret-pattern hits are limited to redaction logic and test fixtures; no debug leftovers were found in source, entrypoints, tests, or CI workflow |

## Phase 2

| Area | Verification | Status | Evidence |
|---|---|---|---|
| URL parser fixtures | `pnpm test -- src/collector/url-parser.test.ts` | PASSED | 18 table-driven parser tests passed for Docs, Sheets, Slides, Forms, Drive, invalid URLs, duplicate params, Unicode, unsupported protocols, and browser-internal URLs |
| URL parser build gate | `pnpm run compile`, `pnpm check`, `pnpm run build`, `git diff --check` | PASSED | Parser module and tests passed strict typecheck, full unit suite, production build, and whitespace checks after `P02-T01` |
| Tab scan adapter | `pnpm test -- src/collector/tab-scan.test.ts src/background/message-router.test.ts src/messaging/client.test.ts src/background/runtime.test.ts` | PASSED | 32 tests passed for current window, all windows, current group, explicit tab IDs, missing URLs, pinned/internal tabs, API failure, runtime lastError, malformed data, runtime routing, and client response validation |
| Tab scan build and manifest gate | `pnpm run compile`, `pnpm check`, `pnpm run build`, inspect `.output/chrome-mv3/manifest.json`, `git diff --check` | PASSED | Adapter, background route, and client contracts passed full verification; generated MV3 manifest contains only `sidePanel` and `tabs` permissions after `P02-T02` |
| Normalize, filter, and dedupe pipeline | `pnpm test -- src/collector/normalize.test.ts` | PASSED | 7 tests passed for missing URLs, stable order, all dedupe modes, internal item handling, mixed windows, filter combinations, stats, and input immutability |
| Normalize pipeline build gate | `pnpm run compile`, `pnpm check`, `pnpm run build`, `git diff --check` | PASSED | Normalization helpers passed strict typecheck, full unit suite, production build, and whitespace checks after `P02-T03` |
| Collector UI interactions | `pnpm test -- entrypoints/sidepanel/App.test.tsx` | PASSED | 10 tests passed for empty state, scan success, loading, scan error, search, file type filter, dedupe selection, visible selection controls, accessible labels, and stable browser-order rendering |
| Collector UI build gate | `pnpm run compile`, `pnpm check`, `pnpm run build`, `git diff --check` | PASSED | Side panel collector UI passed strict typecheck, full unit suite, production build, and whitespace checks after `P02-T04` |
| Output formatter cases | `pnpm test -- src/collector/output-formatter.test.ts` | PASSED | 9 formatter tests passed for URL/title variants, Markdown escaping, HTML escaping, CSV quoting and injection protection, valid JSON, custom template warnings, and empty selection handling |
| Output formatter preview wiring | `pnpm test -- entrypoints/sidepanel/App.test.tsx` | PASSED | Side panel tests cover output preview updates from the current selection without adding clipboard or download side effects |
| Output formatter build gate | `pnpm run compile`, `pnpm check`, `pnpm run build`, `git diff --check` | PASSED | Formatter module and preview UI passed strict typecheck, full unit suite, production build, and whitespace checks after `P02-T05` |
| Clipboard and download helpers | `pnpm test -- src/collector/export.test.ts` | PASSED | Clipboard success/fallback, empty-output guards, MIME selection, filename sanitization, download cleanup, and download failure coverage passed for `P02-T06` |
| Clipboard and download UI wiring | `pnpm test -- src/collector/export.test.ts entrypoints/sidepanel/App.test.tsx` | PASSED | Preview copy flow passed with accessible status feedback and no regression in the collector side panel tests |
| Clipboard and download build gate | `pnpm run compile`, `pnpm check`, `pnpm run build`, `git diff --check` | PASSED | Clipboard and download helpers plus preview actions passed strict typecheck, full unit suite, production build, and whitespace checks after `P02-T06` |
| Saved session repository | `pnpm test -- src/collector/sessions.test.ts` | PASSED | 7 tests passed for save, list, rename, duplicate, delete, persistence, archive import/export, restore matching, and safe URL opening |
| Saved session UI wiring | `pnpm test -- src/collector/sessions.test.ts entrypoints/sidepanel/App.test.tsx` | PASSED | 20 tests passed across repository and side panel smoke coverage for save, reload, and restore |
| Saved session build gate | `pnpm run compile`, `pnpm check`, `pnpm run build`, `git diff --check` | PASSED | Saved sessions, IndexedDB migration, and collector UI passed the full Phase 2 quality gate |

## Phase 3

| Area | Verification | Status | Evidence |
|---|---|---|---|
| Google Cloud setup guide | Official documentation review; `pnpm check`, `pnpm run build`, `git diff --check` | PASSED | `docs/GOOGLE_CLOUD_SETUP.md` records the 2026-06-23 Chrome and Google source set, keeps secrets out of repo guidance, and documents extension-ID-bound OAuth setup plus manual verification steps |
| OAuth scope matrix | Official documentation review; `pnpm check`, `pnpm run build`, `git diff --check` | PASSED | `docs/API_SCOPES.md` and `docs/adr/ADR-0012-phase-3-oauth-scope-strategy.md` now record the Phase 4 split between `drive.file` for Picker/app-scoped files and sensitive read-only Docs/Sheets/Slides scopes for browser-tab resolution, while still rejecting restricted Drive scopes |
| Auth service and runtime auth messaging | `pnpm test -- src/auth/service.test.ts src/messaging/client.test.ts src/background/message-router.test.ts src/background/runtime.test.ts`, `pnpm run compile`, `pnpm check`, `pnpm run build`, inspect `.output/chrome-mv3/manifest.json`, `git diff --check` | PASSED | Connected, disconnected, cancelled, denied, not-configured, disconnect, retry, token invalidation, worker restart, and token-safe runtime payload coverage passed; generated manifest includes `identity` and omits `oauth2` when client ID is absent |
| Google API base client | `pnpm test -- src/google/client.test.ts`, `pnpm run compile`, `pnpm check`, `pnpm run build`, inspect `.output/chrome-mv3/manifest.json`, `git diff --check` | PASSED | JSON, binary, empty, timeout, cancel, 401 refresh, repeated 401 stop, 403 insufficient scope, 404, 429 `Retry-After`, 500 retry, malformed JSON, network failure, log redaction, and host allowlist coverage passed; manifest host permissions stay limited to Google API domains |
| Google fixture and mock harness | `pnpm test -- src/google/mock.test.ts src/google/client.test.ts src/auth/service.test.ts`, `pnpm run compile`, `pnpm check`, `pnpm run build`, `git diff --check` | PASSED | Representative auth, Drive, Sheets, Docs, and Slides fixtures parse successfully; identity and fetch mock helpers switch scenarios deterministically, support binary and rate-limit cases, and reset cleanly without test-state leakage |
| Auth UI | `pnpm test -- entrypoints/sidepanel/GoogleAuthSettings.test.tsx entrypoints/sidepanel/App.test.tsx`, `pnpm run compile`, `pnpm check`, `pnpm run build`, `git diff --check` | PASSED | Settings view resolves auth state via runtime messaging, covers not-configured/disconnected/connected/error transitions, keeps tokens out of UI, announces status accessibly, and prevents duplicate connect requests |
| OAuth manifest env loading fix | `pnpm test -- src/auth/config.test.ts wxt.config.test.ts`, `pnpm typecheck`, inspect `.output/chrome-mv3/manifest.json` after build | PASSED | OAuth config now resolves inside `manifest: () => ({ ... })`, prefers `WXT_GOOGLE_OAUTH_CLIENT_ID`, keeps legacy `WBF_*` fallback support, omits `oauth2` when unconfigured, rejects invalid configured IDs clearly, and emits deterministic Phase 3 scopes with no client secret |
| Phase 3 automated quality gate | `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm run compile`, `pnpm run build`, `pnpm check`, `git diff --check`, inspect `.output/chrome-mv3/manifest.json` | PASSED | Full gate passed with 20 test files and 175 tests; the latest local build keeps `sidePanel`, `tabs`, and `identity`, includes only allowlisted Google API hosts, emits `oauth2` when a valid local client ID is present, and still includes no `<all_urls>` or `client_secret` |
| Phase 3 manual OAuth verification | Run the manual checklist in `docs/GOOGLE_CLOUD_SETUP.md` against the development Chrome Extension client ID | PASSED | Connect, cancel, accept, disconnect, reconnect, reload side panel, restart, and privacy/logging checks all passed with no token leakage and no collector regression |
| Phase 3 closeout | Update execution state, task board, session log, and handoff to Phase 4 | PASSED | Phase 3 marked complete, P04-T01 marked READY, and exact next action set to start the Drive metadata adapter |

## Phase 4

| Area | Verification | Status | Evidence |
|---|---|---|---|
| Explorer UI integration | `pnpm test -- entrypoints/sidepanel/ExplorerWorkspace.test.tsx entrypoints/sidepanel/App.test.tsx`, `pnpm run compile`, `git diff --check` | PASSED | Explorer side-panel UI renders browser-tab file lists, ignores unsupported tabs by default, resolves Docs/Sheets/Slides independently, supports internal item selection and copy-link actions, shows updated typed resolution states, and keeps the Picker fallback compliant and non-blocking |
| Explorer persistence | `pnpm test -- src/explorer/persistence.test.ts entrypoints/sidepanel/ExplorerWorkspace.test.tsx entrypoints/sidepanel/App.test.tsx`, `pnpm run compile`, `git diff --check` | PASSED | Explorer draft state now persists browser-tab snapshots, resolved metadata, selected internal IDs, and reload rehydration with a shared storage backend in tests |
| Phase 4 quality gate | `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm run compile`, `pnpm run build`, `pnpm check`, `git diff --check`, inspect `.output/chrome-mv3/manifest.json`, run redacted secret scan | PASSED | Full gate passed with 32 test files and 239 tests; generated manifest keeps `sidePanel`, `tabs`, and `identity`, only the approved Google API host allowlist, and the current OAuth scope set (`drive.file` plus read-only Docs/Sheets/Slides scopes); no `<all_urls>`, `client_secret`, OAuth code, access-token, or bridge API-key leakage found |
| Drive metadata adapter | `pnpm test -- src/drive/metadata.test.ts`, `pnpm run compile`, `pnpm check`, `pnpm run build`, `git diff --check` | PASSED | 11 focused tests cover Sheets/Docs/Slides MIME mapping, unsupported MIME, minimal `files.get` fields, shared drives, read-only flags, shortcut success and target failure, shortcut cycle/depth guards, permission denied, not found, `drive.file` authorization-required mapping for tab-discovered files, malformed responses, partial batch failure, and redacted adapter logging; full repo gate passed with 21 test files and 186 tests |
| Picker hosted bridge deployable app | `pnpm exec vitest run --pool threads --maxWorkers 1 apps/picker-bridge/src/app.test.ts apps/picker-bridge/src/flow.test.ts apps/picker-bridge/src/store.test.ts src/picker-bridge/client.test.ts src/picker-bridge/config.test.ts wxt.config.test.ts`, `pnpm exec tsc --noEmit --pretty false`, `pnpm --dir apps/picker-bridge run typecheck`, `pnpm --dir apps/picker-bridge run build` | PASSED as implementation checkpoint | The repository now contains a deployable Node.js bridge app for Vercel with real HTTP routes, signed session binding, exact CORS allowlists, exact manifest host permissions, server-side OAuth code exchange, an allowlisted public Workspace resolver route behind a server-only API key, shared Redis adapter coverage, atomic one-time consume behavior, and token/code-free extension responses. Manual deployed verification is still required before `P04-T02` can be marked `DONE`. |
| Sheets structure resolver | `pnpm test -- src/sheets/structure.test.ts`, `pnpm run compile`, `pnpm check`, `pnpm run build`, `git diff --check` | PASSED | 5 focused tests cover multiple sheets, hidden sheet flags, order/index preservation, empty spreadsheets, active and invalid `gid` handling, named ranges, read-only carry-through, permission failure, malformed responses, partial batch failure, deep-link formatting, and the guarantee that no grid data or ranges are requested; full repo gate passed with 23 test files and 195 tests |
| Docs tabs resolver | `pnpm test -- src/docs/tabs.test.ts`, `pnpm run compile`, `git diff --check` | PASSED | 5 focused tests cover nested tabs, stable IDs, legacy fallback documents, active and missing active tabs, permission failure, malformed responses, and metadata-only `documents.get` loading with `includeTabsContent=true`; the docs resolver keeps body content out of the request path |
| Slides resolver | `pnpm test -- src/docs/tabs.test.ts src/slides/structure.test.ts`, `pnpm run compile`, `pnpm run build`, `git diff --check` | PASSED | 4 focused tests cover multiple slides, ordering, stable object IDs, empty presentations, active and missing active slides, notes presence, permission failure, malformed responses, lazy thumbnail behavior, and deep-link formatting; the slides resolver keeps initial resolution metadata-only |
