# ADR-0013 - Phase 4 Google Picker architecture under MV3

## Status

Accepted as the implementation path for `P04-T02`, with deployment and manual verification still pending.

## Date

2026-06-25

## Context

Phase 4 needs two distinct capabilities:

- browser-tab resolution for Docs, Sheets, and Slides files the signed-in user can already view;
- a user-driven file-selection flow for additional Drive files that are not already discoverable from browser tabs.

Manual testing on 2026-06-25 confirmed that `drive.file` alone does not satisfy the browser-tab requirement. Picker-selected files can resolve under `drive.file`, but tab-discovered Workspace files often cannot.

The current repository and user constraints require all of the following:

- No broad Drive scopes such as `drive`, `drive.readonly`, or `drive.metadata.readonly`.
- No remotely hosted executable code inside extension pages, the popup, the side panel, or the MV3 service worker.
- No access token exposure to React UI state, URLs, IndexedDB, or `chrome.storage`.
- No release architecture that would fail Chrome Web Store review.

Official documentation reviewed on 2026-06-25:

- Drive scope guidance: <https://developers.google.com/workspace/drive/api/guides/api-specific-auth>
- Google Picker overview: <https://developers.google.com/workspace/drive/picker/guides/overview>
- Google Picker web sample: <https://developers.google.com/workspace/drive/picker/guides/web-picker-sample>
- Google Picker desktop and mobile flow: <https://developers.google.com/workspace/drive/picker/guides/desktop-mobile-picker>
- Chrome `chrome.identity`: <https://developer.chrome.com/docs/extensions/reference/api/identity>
- Chrome MV3 remotely hosted code policy: <https://developer.chrome.com/docs/extensions/develop/migrate/remote-hosted-code>

The current official guidance states:

- `drive.file` is the recommended non-sensitive per-file scope for Drive-backed app integrations.
- The Google Picker web flow is a client-side JavaScript integration for web apps.
- The official web sample still builds the picker in page JavaScript with `google.picker.PickerBuilder()` and passes an OAuth token through `setOAuthToken(...)`.
- The official sample requires the client ID and the app ID to live in the same Google Cloud project because that project is used to authorize access to the user's files.
- The desktop/mobile Picker flow is official and browser-based: it opens a public HTTPS redirect URI, requests `drive.file` with `prompt=consent` and `trigger_onepick=true`, can optionally set `allow_multiple=true`, and returns `picked_file_ids`, `code`, and `scope` or an `error` result.
- The desktop/mobile flow requires the authorization code to be exchanged for tokens after redirect.
- The desktop/mobile flow does not require executing remote Google JavaScript inside the extension package.
- Chrome `chrome.identity.launchWebAuthFlow()` supports extension redirects under `https://<extension-id>.chromiumapp.org/*`, but the reviewed Google Picker desktop/mobile documentation does not provide enough official evidence that a Chrome Extension OAuth client plus that redirect path is a supported end-to-end replacement for the documented public HTTPS web callback.
- Chrome Web Store policy still treats remotely loaded JavaScript or WASM as remotely hosted code and rejects extensions that execute it from outside the extension package.

## Options considered

### 1. Run the official Google Picker web JavaScript flow directly inside the extension UI

Rejected.

Reason:

- The official web integration still depends on client-side Picker JavaScript intended for web apps.
- Embedding that flow inside extension pages would require remotely hosted executable code, which remains disallowed by Chrome MV3 policy.

### 2. Treat the extension like an official desktop/mobile Picker client through `chrome.identity.launchWebAuthFlow()`

Rejected for the current repository state.

Reason:

- The official overview describes a distinct desktop/mobile flow based on OAuth URL parameters, redirects, and a system-browser flow.
- The reviewed official sources did not prove that a Chrome Extension OAuth client using a Chromium App redirect can complete the documented Picker desktop/mobile flow without introducing an unsupported client or secret-handling path.
- The reviewed official sources also did not prove that the resulting per-file grant would automatically apply to the extension's separate Drive API access path after Picker completion.
- Shipping that path in Phase 4 would still be speculative.

### 3. Use a project-controlled companion web page outside the extension

Conditionally viable and now implemented as a deployable repository app, but not yet deployed or manually verified.

Reason:

- The desktop/mobile Picker flow and a companion web origin can both avoid remotely executing Google JavaScript inside the extension package.
- A project-controlled web page can use its own OAuth/web callback setup and receive the redirect with `picked_file_ids`, `code`, and `scope`.
- The extension would receive only the selected file references, not the web page's access token.
- The repository now contains a deployable hosted bridge app:
  - `apps/picker-bridge/server.ts` captures a Node.js Vercel service;
  - `apps/picker-bridge/src/app.ts` provides the real HTTP routes;
  - `apps/picker-bridge/src/flow.ts` handles signed session creation, callback validation, TTL, and one-time consumption;
  - `apps/picker-bridge/src/store.ts` provides shared Redis storage for deployed environments and memory storage only for tests or explicit local development;
  - `src/picker-bridge/client.ts` provides the background bridge client;
  - `src/picker-bridge/config.ts` adds extension-safe public bridge configuration plus exact host-permission generation;
  - updated Explorer wiring keeps OAuth and bridge I/O out of React.
- Release-critical pieces still remain outside the repository:
  - a deployed public HTTPS origin;
  - real production credentials;
  - manual proof that the selected architecture can resolve picked files under `drive.file`.

### 4. Skip Picker entirely and rely on browser tabs only

Rejected as the final `P04-T02` outcome now that a compliant scaffold exists.

Reason:

- It was appropriate as the first checkpoint, but it no longer reflects the current repository state.
- The repository now has a compliant extension-side abstraction and hosted-bridge scaffold, so the remaining work is deployment and proof, not architecture discovery from scratch.

## Decision

Do not implement Google Picker directly inside the MV3 extension UI in `P04-T02`.

Instead:

- Treat browser-tab resolution and Picker as separate authorization paths.
- Use product-specific read-only extension scopes for authenticated browser-tab resolution:
  - `documents.readonly`
  - `spreadsheets.readonly`
  - `presentations.readonly`
- Keep `drive.file` for Picker-selected files and app-scoped Drive access.
- Use the hosted bridge for two narrow responsibilities only:
  - Picker flow orchestration;
  - optional public Workspace resolution for validated canonical Docs, Sheets, and Slides file IDs.
- Keep the extension-side `FileSelectionProvider` abstraction and typed background messaging.
- Use a hosted companion bridge as the only approved Phase 4 architecture for Picker.
- Keep all authorization-code exchange and secrets on the hosted bridge, not in the extension.
- Allow the Explorer UI to show a configured Picker state only when `WXT_PICKER_BRIDGE_PUBLIC_URL` is configured.
- Keep browser-tab collection functional when the bridge is not configured.
- Do not present Picker as the only solution for every scanned browser-tab file.
- Do not mark `P04-T02` `DONE` until deployed verification proves the selected architecture can resolve picked files safely and without leaking secrets.
- For deployed environments, require shared durable session storage rather than process memory.
- Keep bridge CORS and host access on exact allowlists only; no wildcard origin or host permission is permitted.
- Keep the current repository implementation on Path A semantics first: bridge returns selected file IDs and minimal metadata, while Path B remains a documented fallback if manual proof shows the extension token cannot later resolve those files.

## Consequences

- `P04-T02` is no longer just a Picker deployment task; it now includes a reopened authorization model for browser-tab files.
- The repository must keep three resolver layers aligned:
  - authenticated browser-tab resolution with sensitive read-only Workspace scopes;
  - typed public fallback through the hosted bridge;
  - Picker for additional Drive files.
- `P04-T02` remains blocked on deployment, credentials, and manual verification.
- The current repository state is `IMPLEMENTATION_UPDATED — DEPLOYMENT_AND_MANUAL_VERIFICATION_PENDING`.
- If deployed verification shows that Picker-granted file access does not transfer to the extension's existing `drive.file` token path, the project must either proxy picked-file metadata through the bridge or redesign the OAuth/client boundary before `P04-T02` can be marked `DONE`.
