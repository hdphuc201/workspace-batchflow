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
