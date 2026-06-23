# ADR-0013 - Phase 4 Google Picker architecture under MV3

## Status

Accepted as a blocker/architecture decision for `P04-T02`.

## Date

2026-06-23

## Context

Phase 4 needs a user-driven file-selection flow that can authorize individual Google Docs, Sheets, and Slides files for `drive.file` access.

The current repository and user constraints require all of the following:

- No broad Drive scopes such as `drive`, `drive.readonly`, or `drive.metadata.readonly`.
- No remotely hosted executable code inside extension pages, the popup, the side panel, or the MV3 service worker.
- No access token exposure to React UI state, URLs, IndexedDB, or `chrome.storage`.
- No release architecture that would fail Chrome Web Store review.

Official documentation reviewed on 2026-06-23:

- Drive scope guidance: <https://developers.google.com/workspace/drive/api/guides/api-specific-auth>
- Google Picker overview: <https://developers.google.com/workspace/drive/picker/guides/overview>
- Google Picker web sample: <https://developers.google.com/workspace/drive/picker/guides/web-picker-sample>
- Google Picker desktop and mobile flow: <https://developers.google.com/workspace/drive/picker/guides/desktop-mobile-picker>
- Chrome MV3 remotely hosted code policy: <https://developer.chrome.com/docs/extensions/develop/migrate/remote-hosted-code>

The current official guidance states:

- `drive.file` is the recommended non-sensitive per-file scope for Drive-backed app integrations.
- The Google Picker web flow is a client-side JavaScript integration for web apps.
- The official web sample still builds the picker in page JavaScript with `google.picker.PickerBuilder()` and passes an OAuth token through `setOAuthToken(...)`.
- The official sample requires the client ID and the app ID to live in the same Google Cloud project because that project is used to authorize access to the user's files.
- The desktop/mobile Picker flow is official and browser-based: it opens a public HTTPS redirect URI, requests `drive.file` with `prompt=consent` and `trigger_onepick=true`, can optionally allow multiple files, and returns `picked_file_ids`, `code`, and `scope` or an `error` result.
- The desktop/mobile flow requires the authorization code to be exchanged for tokens after redirect.
- The desktop/mobile flow does not require executing remote Google JavaScript inside the extension package.
- Chrome Web Store policy still treats remotely loaded JavaScript or WASM as remotely hosted code and rejects extensions that execute it from outside the extension package.

## Options considered

### 1. Run the official Google Picker web JavaScript flow directly inside the extension UI

Rejected.

Reason:

- The official web integration still depends on client-side Picker JavaScript intended for web apps.
- Embedding that flow inside extension pages would require remotely hosted executable code, which remains disallowed by Chrome MV3 policy.

### 2. Treat the extension like an official desktop/mobile Picker client

Rejected for current Phase 4 scope.

Reason:

- The official overview describes a distinct desktop/mobile flow based on OAuth URL parameters, redirects, and a system-browser flow.
- The current extension codebase does not have an official documented return-path implementation, release config, or user flow for that pattern.
- Shipping a custom approximation here would be speculative and risky for store review.

### 3. Use a project-controlled companion web page outside the extension

Conditionally viable and now officially supported by Google Picker guidance, but blocked for the current repository state.

Reason:

- The desktop/mobile Picker flow and a companion web origin can both avoid remotely executing Google JavaScript inside the extension package.
- A project-controlled web page can use its own OAuth/web callback setup and receive the redirect with `picked_file_ids`, `code`, and `scope`.
- The extension would receive only the selected file references, not the web page's access token.
- However, this requires product and release decisions that do not exist in the repository yet:
  - a hosted web origin under project control;
  - production and development authorized origins for that origin;
  - a web OAuth client and API key policy for the companion page;
  - a secure, documented handoff mechanism back to the extension;
  - Chrome Web Store review validation for the final architecture.

### 4. Skip Picker for now and rely on browser tabs only

Accepted as the current Phase 4 blocker outcome.

Reason:

- It keeps the extension compliant.
- It allows the rest of Phase 4 to proceed with browser-tab-discovered files and fixtures.
- It avoids pretending that an in-extension Picker exists when the current official guidance does not support that implementation path under MV3.

## Decision

Do not implement Google Picker directly inside the MV3 extension UI in `P04-T02`.

Instead:

- Add a `FileSelectionProvider` abstraction in the repo.
- Ship an unavailable/not-configured provider for now.
- Keep browser-tab collection as the active Phase 4 selection source.
- Treat `P04-T02` as blocked until the project chooses and provisions a companion web page architecture or another officially documented, Chrome Web Store-compliant path.

## Consequences

- `P04-T02` must not be marked `DONE` yet.
- Phase 4 can continue with `P04-T03` through `P04-T07` using browser tabs and mocks.
- The explorer UI in later tasks must surface a safe `Picker unavailable` or `Picker not configured` state instead of attempting a non-compliant flow.
- The eventual unblock decision must document:
  - the selected companion origin;
  - dev/prod OAuth and API-key configuration;
  - authorized origins and extension handoff design;
  - the code-exchange path for the redirect result;
  - why the final approach stays within MV3 and Chrome Web Store policy.
