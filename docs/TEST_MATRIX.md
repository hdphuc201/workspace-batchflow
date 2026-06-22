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
