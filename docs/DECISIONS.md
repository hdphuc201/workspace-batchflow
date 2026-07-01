# Decisions

Append-only decision log. Use ADR files for decisions that need full context.

## ADR-0001 - Use WXT

- Date: 2026-06-22
- Status: Accepted by master plan
- Context: Workspace BatchFlow is a Chrome extension using Manifest V3 and needs clear extension entrypoints, side panel UI, service worker support, and future browser portability.
- Decision: Use WXT as the extension framework.
- Consequences: Phase 1 scaffolds WXT with React, strict TypeScript, and pnpm. Architecture must treat Manifest V3 service worker restarts as normal.
- ADR: `docs/adr/ADR-0001-use-wxt.md`

## ADR-0002 - Use client-side extension first

- Date: 2026-06-22
- Status: Accepted by master plan
- Context: The MVP should avoid unnecessary backend complexity.
- Decision: Do not add a backend in Phase 1. Keep backend and team features deferred to Phase 16.
- Consequences: OAuth, Google API clients, job persistence, and provider configuration start in the extension. Provider secret strategy must be reviewed before real providers.

## ADR-0003 - Use persistent job state

- Date: 2026-06-22
- Status: Accepted by master plan
- Context: Manifest V3 service workers are not long-lived, and jobs must resume after reload or restart.
- Decision: Use IndexedDB for persistent jobs and Chrome storage for non-sensitive settings or temporary session data.
- Consequences: Job state machine, migrations, recovery, and restart tests are required before long-running workflows are trusted.

## ADR-0004 - Use ESLint flat config and Vitest jsdom

- Date: 2026-06-22
- Status: Accepted
- Context: Phase 1 requires current TypeScript/React linting, formatting, unit tests, and React Testing Library without browser or Google account dependencies.
- Decision: Use ESLint flat config with TypeScript ESLint, React Hooks, React Refresh, Prettier, Vitest, jsdom, and React Testing Library.
- Consequences: `pnpm check` gates format, lint, typecheck, and unit tests. Playwright E2E remains a placeholder until explicitly configured.

## ADR-0005 - Use WXT sidepanel entrypoint for the primary shell

- Date: 2026-06-22
- Status: Accepted
- Context: Workspace BatchFlow's primary UI is the Chrome side panel, but background service worker behavior is not in scope until `P01-T04`.
- Decision: Use WXT's `entrypoints/sidepanel/` HTML entrypoint for the primary shell and keep the popup as a guarded launcher. Defer direct toolbar-click side panel behavior to the background service worker task.
- Consequences: The build generates `sidepanel.html` and `side_panel.default_path`. `P01-T04` must wire action-click behavior safely in the service worker.

## ADR-0006 - Keep background worker registration synchronous and minimal

- Date: 2026-06-22
- Status: Accepted
- Context: Manifest V3 service workers can be suspended and restarted at any time, so listener registration must survive worker restarts and avoid relying on in-memory state.
- Decision: Register `onInstalled`, `onStartup`, and `onMessage` listeners at top level in the WXT background entrypoint, keep handlers small and testable, expose only a minimal `core/ping` health message in `P01-T04`, and redact common secret fields in background logs.
- Consequences: No storage, job state, timers, router framework, or domain messaging is introduced in `P01-T04`. `P01-T05` can build on these small modules without replacing listener registration patterns.

## ADR-0007 - Use validated runtime message envelopes

- Date: 2026-06-22
- Status: Accepted
- Context: Phase 1 needs a minimal but durable runtime messaging foundation between the side panel UI and the MV3 background worker without exposing raw errors or relying on Chrome-specific integration tests.
- Decision: Use a typed request/response envelope with `requestId`, discriminated message types, `zod` runtime validation, safe error serialization, and an async background router. Keep message scope limited to `core/ping` in Phase 1.
- Consequences: UI requests fail fast on invalid/mismatched responses and timeouts, unsupported or malformed messages receive explicit error envelopes, and future domain messages must extend the same validated contract instead of ad hoc payloads.

## ADR-0008 - Use versioned storage adapters with managed extension stores

- Date: 2026-06-22
- Status: Accepted
- Context: Phase 1 needs durable settings and a persistent storage foundation that survives MV3 worker restarts without introducing Phase 6 job orchestration early.
- Decision: Store non-sensitive settings in a versioned `chrome.storage.local` repository validated by `zod`, and expose a separate IndexedDB adapter that opens connections on demand, manages only extension-owned stores, applies explicit migrations, and offers a safe development reset.
- Consequences: Settings self-heal invalid data, OAuth tokens and document content stay out of storage schemas, IndexedDB can evolve through migrations, and future job persistence must build on the managed adapter instead of ad hoc in-memory state.

## ADR-0009 - Use the `tabs` permission for Phase 2 tab collection

- Date: 2026-06-22
- Status: Accepted
- Context: `P02-T02` must scan titles, URLs, pinned state, active state, and group IDs across the current window or all normal browser windows. `activeTab` is insufficient because it only exposes the active page temporarily and does not authorize full-window or multi-window scans.
- Decision: Add the Chrome `tabs` permission in Phase 2 and keep host permissions empty. Do not add `tabGroups` yet because the current collector scope only needs `groupId` metadata already available on tab records.
- Consequences: The extension can read tab metadata needed for local collection workflows without requesting `<all_urls>`. If future tasks require tab group titles, colors, or mutation APIs, they must justify `tabGroups` separately.

## ADR-0010 - Use Clipboard API plus Blob downloads before requesting `downloads`

- Date: 2026-06-22
- Status: Accepted
- Context: `P02-T06` must let the user copy and download locally generated tab lists, but the product still aims for least privilege in Phase 2.
- Decision: Use `navigator.clipboard.writeText` with a local document fallback for copy, and use Blob/object URL downloads from the side panel instead of requesting the Chrome `downloads` permission.
- Consequences: Phase 2 copy and download flows work without expanding manifest permissions beyond `sidePanel` and `tabs`. If a later phase needs download lifecycle management or privileged download APIs, it must justify `downloads` separately.

## ADR-0011 - Use IndexedDB for saved collector sessions

- Date: 2026-06-23
- Status: Accepted
- Context: `P02-T07` must persist user-named tab collections across reloads without introducing a backend, OAuth, or additional Chrome permissions.
- Decision: Store saved collector sessions in a versioned `savedSessions` IndexedDB object store managed by the Phase 1 storage foundation, and treat import/export JSON as the portable interchange format.
- Consequences: Saved sessions survive side panel reloads and browser restarts, can be renamed/duplicated/deleted locally, and remain isolated from browser history, content data, and authentication material.

## ADR-0012 - Use `drive.file` as the only Phase 3 Google OAuth scope

- Date: 2026-06-23
- Status: Accepted
- Context: Phase 3 adds OAuth and a base Google API client but does not yet implement Picker or Workspace content adapters. The product requires least privilege, and official Google scope guidance still recommends `drive.file` as the non-sensitive starting point for Drive-backed file integrations.
- Decision: Request only `https://www.googleapis.com/auth/drive.file` in Phase 3, and defer `identity.email`, OIDC scopes, Docs/Sheets/Slides sensitive scopes, and Drive restricted scopes until a later phase proves they are necessary.
- Consequences: Phase 3 auth UI cannot depend on user email or profile data, manifest scopes stay narrow, and Phase 4 must explicitly validate whether `drive.file` is sufficient for tab-discovered file access before requesting broader scopes.
- ADR: `docs/adr/ADR-0012-phase-3-oauth-scope-strategy.md`

## Testing decision - Keep Google API mocks local and dependency-free

- Date: 2026-06-23
- Status: Accepted
- Context: Phase 3 needs deterministic auth and Google API fixtures for background/service tests, but the current architecture already injects `fetch` and identity adapters directly.
- Decision: Use in-repo fixture and mock helpers instead of adding MSW in Phase 3.
- Consequences: Tests stay dependency-light, background requests remain easy to simulate in Vitest, and later phases can reuse the same fixtures without introducing browser-service-worker mocking complexity unless new requirements justify it.

## Phase 4 research baseline - Drive metadata and Picker constraints

- Date: 2026-06-23
- Status: Accepted for `P04-T01`; informs `P04-T02` ADR work
- Context: Phase 4 needs a Drive metadata adapter plus a file-selection flow that stays within the existing `drive.file` scope and Chrome MV3 policy. The user explicitly prohibited broad Drive scopes, remotely hosted code, and unsafe token exposure.
- Official sources reviewed:
  - Drive `files.get`: <https://developers.google.com/workspace/drive/api/reference/rest/v3/files/get>
  - Drive file resource fields: <https://developers.google.com/workspace/drive/api/reference/rest/v3/files>
  - Drive shortcuts: <https://developers.google.com/workspace/drive/api/guides/shortcuts>
  - Shared drive support: <https://developers.google.com/workspace/drive/api/guides/enable-shareddrives>
  - Drive scope guidance: <https://developers.google.com/workspace/drive/api/guides/api-specific-auth>
  - Google Picker overview: <https://developers.google.com/workspace/drive/picker/guides/overview>
  - Google Picker web sample: <https://developers.google.com/workspace/drive/picker/guides/web-picker-sample>
  - Chrome MV3 remotely hosted code policy: <https://developer.chrome.com/docs/extensions/develop/migrate/remote-hosted-code>
  - Sheets `spreadsheets.get`: <https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets/get>
  - Docs tabs guide: <https://developers.google.com/workspace/docs/api/how-tos/tabs>
  - Docs `documents.get`: <https://developers.google.com/workspace/docs/api/reference/rest/v1/documents/get>
  - Slides `presentations.get`: <https://developers.google.com/workspace/slides/api/reference/rest/v1/presentations/get>
- Decision:
  - Use Drive `files.get` with a minimal `fields` mask and `supportsAllDrives=true` for the Phase 4 metadata adapter.
  - Treat browser-tab-discovered file IDs as untrusted for `drive.file` authorization purposes; a visible browser tab is not proof that the Drive API may read that file for this app.
  - Reopen the authorization model for browser-tab files instead of treating Picker as the only remediation. Browser tabs must resolve through product-specific read-only Workspace scopes first, then a typed public fallback when appropriate.
  - Keep Sheets `spreadsheets.get` metadata-only with field masks and without grid data by default.
  - Keep Docs tab resolution metadata-first; `includeTabsContent` should stay off unless a later task proves content is necessary.
  - Keep Slides resolution metadata-first and do not fetch thumbnails during the initial resolve.
  - Do not embed the Google Picker web JavaScript flow directly inside MV3 extension pages because the official web guidance still depends on a client-side JavaScript Picker integration with an OAuth token passed into the picker, while Chrome MV3 still forbids remotely hosted executable code.
- Consequences:
  - `P04-T01` can ship on the current least-privilege scope set.
  - `P04-T02` must produce an ADR-backed compliant architecture or an explicit blocker; it cannot silently fall back to remotely hosted scripts or broader Drive scopes.
