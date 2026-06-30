# Tasks

Status values: `TODO`, `READY`, `IN_PROGRESS`, `BLOCKED`, `DONE`, `DEFERRED`.

## Current Task Summary

| ID | Title | Status | Note |
|---|---|---|---|
| P04-T02 | Google Picker integration | BLOCKED | Deploy bridge, reconnect with added read-only scopes, and complete manual browser-tab proof for native Workspace files plus public link-shared `.xlsx`, `.docx`, and `.pptx` |

Only one main task may be `IN_PROGRESS` at any time. Phase 0 is complete after this checkpoint, so no task is left `IN_PROGRESS`.

Phase 3 is complete and Phase 4 is now in progress. `P04-T01`, `P04-T03`, `P04-T04`, `P04-T05`, `P04-T06`, and `P04-T07` are `DONE`. `P04-T02` now has a deployable hosted bridge app in the repository, but it remains `BLOCKED` on deployment credentials and manual verification.

| ID | Phase | Task | Status | Depends on | Evidence |
|---|---:|---|---|---|---|
| P00-T01 | 0 | Inspect environment | DONE |  | Git initialized; tool versions recorded in session log |
| P00-T02 | 0 | Create durable Codex files | DONE | P00-T01 | `AGENTS.md`, `PLANS.md`, and state docs created |
| P00-T03 | 0 | Extract stable product docs | DONE | P00-T02 | Product, architecture, scopes, data, release, and ADR docs created |
| P00-T04 | 0 | Create repository safety files | DONE | P00-T03 | `.gitignore`, `.env.example`, README, contributing, security, privacy files created |
| P00-T05 | 0 | Initialize task board | DONE | P00-T04 | Full roadmap converted into this task board |
| P01-T01 | 1 | Scaffold project | DONE | P00-T05 | WXT 0.20.26 React TypeScript scaffold; `pnpm install`, `pnpm run compile`, `pnpm run build`, dev smoke |
| P01-T02 | 1 | Configure quality tools | DONE | P01-T01 | ESLint flat config, Prettier, Vitest, React Testing Library; `pnpm check`, compile, build |
| P01-T03 | 1 | Side panel shell | DONE | P01-T02 | WXT sidepanel entrypoint, accessible shell/nav/placeholders/error boundary; `pnpm check`, build |
| P01-T04 | 1 | Background service worker | DONE | P01-T03 | MV3 service worker entrypoint, top-level listeners, safe logger, lifecycle handlers, health ping; `pnpm check`, compile, build |
| P01-T05 | 1 | Runtime messaging foundation | DONE | P01-T04 | Typed `core/ping` request/response envelopes, runtime validation, background router, timeout/error serialization, side panel health check, and unit tests; `pnpm check`, compile, build |
| P01-T06 | 1 | Storage foundation | DONE | P01-T05 | Versioned settings repository, IndexedDB managed stores with migration/reset support, and unit tests; `pnpm check`, compile, build |
| P01-T07 | 1 | CI | DONE | P01-T06 | GitHub Actions quality workflow with frozen-lockfile install, checks, build, artifact upload, and concurrency; local workflow validation completed |
| P02-T01 | 2 | URL parser | DONE | P01-T07 | Pure Workspace URL parser with table-driven tests; `pnpm check`, `pnpm run build`, and `git diff --check` passed |
| P02-T02 | 2 | Scan tabs adapter | DONE | P02-T01 | Background tab scanner, validated runtime message contract, `tabs` permission review; `pnpm check`, `pnpm run build`, and `git diff --check` passed |
| P02-T03 | 2 | Normalize and deduplicate | DONE | P02-T02 | Pure normalization, filter, dedupe, and stats pipeline with tests; `pnpm check`, `pnpm run build`, and `git diff --check` passed |
| P02-T04 | 2 | Collector UI | DONE | P02-T03 | Collect view wired to scan/filter/select pipeline with UI tests; `pnpm check`, `pnpm run build`, and `git diff --check` passed |
| P02-T05 | 2 | Output formatter | DONE | P02-T04 | Pure output formatters and preview with escaping tests; `pnpm check`, `pnpm run build`, and `git diff --check` passed |
| P02-T06 | 2 | Clipboard and download | DONE | P02-T05 | Clipboard fallback, safe download helpers, preview actions, and least-privilege blob downloads are complete |
| P02-T07 | 2 | Saved sessions | DONE | P02-T06 | Persistent saved sessions, import/export JSON, and restore/open flows are complete |
| P03-T01 | 3 | Google Cloud setup guide | DONE | P02-T07 | `docs/GOOGLE_CLOUD_SETUP.md`; `pnpm check`, `pnpm run build`, and `git diff --check` passed |
| P03-T02 | 3 | Scope matrix | DONE | P03-T01 | `docs/API_SCOPES.md`; `docs/adr/ADR-0012-phase-3-oauth-scope-strategy.md`; `pnpm check`, `pnpm run build`, and `git diff --check` passed |
| P03-T03 | 3 | Auth service | DONE | P03-T02 | Auth config, identity adapter, auth service, runtime auth messages, and tests are complete; `pnpm check`, `pnpm run build`, and `git diff --check` passed |
| P03-T04 | 3 | Google API base client | DONE | P03-T03 | Resilient Google API client, allowlisted host policy, and tests are complete; `pnpm check`, `pnpm run build`, and `git diff --check` passed |
| P03-T05 | 3 | Mock server/fixtures | DONE | P03-T04 | Local Google fixture and mock harness is complete; `pnpm check`, `pnpm run build`, and `git diff --check` passed |
| P03-T06 | 3 | Auth UI | DONE | P03-T05 | Google connection UI, accessibility coverage, and typed runtime integration are complete; `pnpm check`, `pnpm run build`, and `git diff --check` passed |
| P04-T01 | 4 | Drive metadata adapter | DONE | P03-T06 | `src/drive/metadata.ts` adds a typed background-only Drive metadata resolver with minimal `files.get` fields, runtime validation, shortcut/shared-drive handling, and focused tests; `pnpm check`, `pnpm run build`, and `git diff --check` passed |
| P04-T02 | 4 | Google Picker integration | BLOCKED | P04-T01 | `apps/picker-bridge/server.ts`, `apps/picker-bridge/src/app.ts`, `apps/picker-bridge/src/public.ts`, `apps/picker-bridge/src/flow.ts`, `apps/picker-bridge/src/store.ts`, `src/picker-bridge/client.ts`, and the Explorer/background wiring now provide a deployable hosted bridge app plus a reopened Phase 4 authorization model: browser-tab files resolve through product-specific read-only scopes first, then a typed public bridge fallback, while Picker remains supplemental for additional Drive files; public Office link-shared `.xlsx`, `.docx`, and `.pptx` resolution now preserves `resourceKey` end to end and tries the hosted bridge before Picker fallback; deployment, credentials, OAuth verification, and manual proof are still required before this task can be marked `DONE` |
| P04-T03 | 4 | Sheets structure resolver | DONE | P04-T02 | `src/sheets/structure.ts` adds a metadata-only Sheets resolver with field masks, active `gid` parsing, named ranges, stable sheet identities, deep links, and focused tests; `pnpm check`, `pnpm run build`, and `git diff --check` passed |
| P04-T04 | 4 | Docs tabs resolver | DONE | P04-T03 | `src/docs/tabs.ts` adds a metadata-first Docs tabs resolver with recursive tabs-tree validation, active-tab parsing, legacy fallback handling, and focused tests; `pnpm test -- src/docs/tabs.test.ts`, `pnpm run compile`, and `git diff --check` passed |
| P04-T05 | 4 | Slides resolver | DONE | P04-T04 | `src/slides/structure.ts` adds a metadata-first Slides resolver with minimal `presentations.get` fields, active-slide parsing, lazy thumbnail strategy, deep-link formatting, and focused tests; `pnpm test -- src/slides/structure.test.ts`, `pnpm run compile`, `pnpm run build`, and `git diff --check` passed |
| P04-T06 | 4 | Explorer UI | DONE | P04-T05 | Explorer side-panel UI now supports browser-tab file lists, independent file resolution, internal item selection, copy-link actions, and compliant Picker-unavailable fallback; `pnpm test -- entrypoints/sidepanel/ExplorerWorkspace.test.tsx entrypoints/sidepanel/App.test.tsx`, `pnpm run compile`, and `git diff --check` passed |
| P04-T07 | 4 | Selection persistence | DONE | P04-T06 | Explorer draft state now persists browser-tab file records, resolved metadata, internal selections, and reload rehydration; `pnpm test -- src/explorer/persistence.test.ts entrypoints/sidepanel/ExplorerWorkspace.test.tsx entrypoints/sidepanel/App.test.tsx`, `pnpm run compile`, and `git diff --check` passed |
| P05-T01 | 5 | Export domain model | TODO | P04-T07 | |
| P05-T02 | 5 | Full file Drive export | TODO | P05-T01 | |
| P05-T03 | 5 | Single sheet export | TODO | P05-T02 | |
| P05-T04 | 5 | Selected sheets export | TODO | P05-T03 | |
| P05-T05 | 5 | Separate artifact mode | TODO | P05-T04 | |
| P05-T06 | 5 | PDF options model | TODO | P05-T05 | |
| P05-T07 | 5 | Destination adapter | TODO | P05-T06 | |
| P05-T08 | 5 | Temporary file cleanup | TODO | P05-T07 | |
| P06-T01 | 6 | Job state machine | TODO | P05-T08 | |
| P06-T02 | 6 | Persistent job repository | TODO | P06-T01 | |
| P06-T03 | 6 | Job runner | TODO | P06-T02 | |
| P06-T04 | 6 | Service worker restart recovery | TODO | P06-T03 | |
| P06-T05 | 6 | Progress UI | TODO | P06-T04 | |
| P06-T06 | 6 | Result Center | TODO | P06-T05 | |
| P06-T07 | 6 | History and retention | TODO | P06-T06 | |
| P07-T01 | 7 | Provider interface | TODO | P06-T07 | |
| P07-T02 | 7 | Mock provider | TODO | P07-T01 | |
| P07-T03 | 7 | Provider configuration | TODO | P07-T02 | |
| P07-T04 | 7 | Secret strategy | TODO | P07-T03 | |
| P07-T05 | 7 | Segmenter | TODO | P07-T04 | |
| P07-T06 | 7 | Protected tokens | TODO | P07-T05 | |
| P07-T07 | 7 | Glossary | TODO | P07-T06 | |
| P07-T08 | 7 | Translation review model | TODO | P07-T07 | |
| P07-T09 | 7 | Estimation | TODO | P07-T08 | |
| P07-T10 | 7 | Real provider adapter | TODO | P07-T09 | |
| P08-T01 | 8 | Sheets content extractor | TODO | P07-T10 | |
| P08-T02 | 8 | Duplicate target spreadsheet | TODO | P08-T01 | |
| P08-T03 | 8 | Translation write-back | TODO | P08-T02 | |
| P08-T04 | 8 | Sheet name translation | TODO | P08-T03 | |
| P08-T05 | 8 | Layout optimizer: Strict | TODO | P08-T04 | |
| P08-T06 | 8 | Layout optimizer: Balanced | TODO | P08-T05 | |
| P08-T07 | 8 | Layout optimizer: Fit content | TODO | P08-T06 | |
| P08-T08 | 8 | Preserve structures | TODO | P08-T07 | |
| P08-T09 | 8 | Translation preview | TODO | P08-T08 | |
| P08-T10 | 8 | Post-translation export | TODO | P08-T09 | |
| P09-T01 | 9 | Docs content model | TODO | P08-T10 | |
| P09-T02 | 9 | Range mapping | TODO | P09-T01 | |
| P09-T03 | 9 | Segment extraction | TODO | P09-T02 | |
| P09-T04 | 9 | Duplicate and write | TODO | P09-T03 | |
| P09-T05 | 9 | Style preservation | TODO | P09-T04 | |
| P09-T06 | 9 | RTL support | TODO | P09-T05 | |
| P09-T07 | 9 | Docs review | TODO | P09-T06 | |
| P09-T08 | 9 | Docs export | TODO | P09-T07 | |
| P10-T01 | 10 | Slides content model | TODO | P09-T08 | |
| P10-T02 | 10 | Extract segments | TODO | P10-T01 | |
| P10-T03 | 10 | Duplicate and write | TODO | P10-T02 | |
| P10-T04 | 10 | Overflow detection | TODO | P10-T03 | |
| P10-T05 | 10 | Layout modes | TODO | P10-T04 | |
| P10-T06 | 10 | Visual regression workflow | TODO | P10-T05 | |
| P10-T07 | 10 | Slides export | TODO | P10-T06 | |
| P11-T01 | 11 | Multi-language fan-out | TODO | P10-T07 | |
| P11-T02 | 11 | Action pipeline builder | TODO | P11-T01 | |
| P11-T03 | 11 | Presets | TODO | P11-T02 | |
| P11-T04 | 11 | History | TODO | P11-T03 | |
| P11-T05 | 11 | Batch limits | TODO | P11-T04 | |
| P11-T06 | 11 | Result manifest | TODO | P11-T05 | |
| P12-T01 | 12 | Threat model | TODO | P11-T06 | |
| P12-T02 | 12 | Content Security Policy | TODO | P12-T01 | |
| P12-T03 | 12 | Permission audit | TODO | P12-T02 | |
| P12-T04 | 12 | Secret handling | TODO | P12-T03 | |
| P12-T05 | 12 | Data retention | TODO | P12-T04 | |
| P12-T06 | 12 | Privacy documents | TODO | P12-T05 | |
| P12-T07 | 12 | OAuth verification evidence | TODO | P12-T06 | |
| P13-T01 | 13 | Unit coverage | TODO | P12-T07 | |
| P13-T02 | 13 | Integration tests | TODO | P13-T01 | |
| P13-T03 | 13 | Extension E2E | TODO | P13-T02 | |
| P13-T04 | 13 | Real Google manual matrix | TODO | P13-T03 | |
| P13-T05 | 13 | Performance | TODO | P13-T04 | |
| P13-T06 | 13 | Fault injection | TODO | P13-T05 | |
| P13-T07 | 13 | Accessibility | TODO | P13-T06 | |
| P14-T01 | 14 | Information architecture | TODO | P13-T07 | |
| P14-T02 | 14 | Onboarding | TODO | P14-T01 | |
| P14-T03 | 14 | Localization | TODO | P14-T02 | |
| P14-T04 | 14 | Empty/error states | TODO | P14-T03 | |
| P14-T05 | 14 | Diagnostics export | TODO | P14-T04 | |
| P15-T01 | 15 | Versioning | TODO | P14-T05 | |
| P15-T02 | 15 | Production build | TODO | P15-T01 | |
| P15-T03 | 15 | Store assets | TODO | P15-T02 | |
| P15-T04 | 15 | Release checklist | TODO | P15-T03 | |
| P15-T05 | 15 | Rollout | TODO | P15-T04 | |
| P16-T01 | 16 | Backend ADR | TODO | P15-T05 | |
| P16-T02 | 16 | Auth handoff | TODO | P16-T01 | |
| P16-T03 | 16 | Translation proxy | TODO | P16-T02 | |
| P16-T04 | 16 | Long-running queue | TODO | P16-T03 | |
| P16-T05 | 16 | Teams | TODO | P16-T04 | |
| P16-T06 | 16 | Billing | TODO | P16-T05 | |
| P17-T01 | 17 | Discovery: Google Forms | DEFERRED | P16-T06 | Requires validated demand, ADR, task breakdown, and acceptance criteria |
| P17-T02 | 17 | Discovery: OCR image translation | DEFERRED | P16-T06 | Requires validated demand, ADR, task breakdown, and acceptance criteria |
| P17-T03 | 17 | Discovery: PDF document translation | DEFERRED | P16-T06 | Requires validated demand, ADR, task breakdown, and acceptance criteria |
| P17-T04 | 17 | Discovery: Scheduling | DEFERRED | P16-T06 | Requires validated demand, ADR, task breakdown, and acceptance criteria |
| P17-T05 | 17 | Discovery: Email delivery | DEFERRED | P16-T06 | Requires validated demand, ADR, task breakdown, and acceptance criteria |
| P17-T06 | 17 | Discovery: Slack/Teams | DEFERRED | P16-T06 | Requires validated demand, ADR, task breakdown, and acceptance criteria |
| P17-T07 | 17 | Discovery: Drive folder batch | DEFERRED | P16-T06 | Requires validated demand, ADR, task breakdown, and acceptance criteria |
| P17-T08 | 17 | Discovery: Watch folders | DEFERRED | P16-T06 | Requires validated demand, ADR, task breakdown, and acceptance criteria |
| P17-T09 | 17 | Discovery: Team templates | DEFERRED | P16-T06 | Requires validated demand, ADR, task breakdown, and acceptance criteria |
| P17-T10 | 17 | Discovery: Firefox/Edge | DEFERRED | P16-T06 | Requires validated demand, ADR, task breakdown, and acceptance criteria |
| P17-T11 | 17 | Discovery: Enterprise policy deployment | DEFERRED | P16-T06 | Requires validated demand, ADR, task breakdown, and acceptance criteria |
| P17-T12 | 17 | Discovery: Admin audit | DEFERRED | P16-T06 | Requires validated demand, ADR, task breakdown, and acceptance criteria |
| P17-T13 | 17 | Discovery: Offline translation provider | DEFERRED | P16-T06 | Requires validated demand, ADR, task breakdown, and acceptance criteria |
