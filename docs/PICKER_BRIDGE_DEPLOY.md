# Picker Bridge Deploy

This document covers the hosted companion bridge required for `P04-T02`.

## Status

Implementation scaffold exists in:

- `apps/picker-bridge/src/flow.ts`
- `src/picker-bridge/config.ts`
- `src/picker-bridge/client.ts`

The bridge is not deployable from this repository alone yet because production credentials and hosting are intentionally not committed.

## Required configuration

Extension build configuration:

- `WXT_PICKER_BRIDGE_PUBLIC_URL`

Bridge server environment:

- `PICKER_WEB_OAUTH_CLIENT_ID`
- `PICKER_WEB_OAUTH_CLIENT_SECRET`
- `PICKER_SESSION_SECRET`
- `PICKER_ALLOWED_EXTENSION_IDS`
- `PICKER_PUBLIC_ORIGIN`

## Deployment requirements

1. Provision a public HTTPS origin controlled by the project.
2. Create a Google Web OAuth client for that origin and callback path.
3. Add the production and development bridge origins to Google Cloud.
4. Add the development and production extension IDs to `PICKER_ALLOWED_EXTENSION_IDS`.
5. Implement the server routes expected by the extension client:
   - `POST /api/picker/sessions`
   - `GET /api/picker/sessions/:sessionId`
   - browser start route under `/picker/start`
   - OAuth callback route
6. Keep the OAuth client secret and session secret only in server environment variables.
7. Do not return raw Google access tokens or authorization codes to the extension UI.

## Manual verification required

Before `P04-T02` can be marked `DONE`, verify all of the following against a deployed bridge:

1. The extension opens the hosted bridge and the bridge completes Picker selection.
2. Cancel, timeout, and expired-session paths map to safe UI states.
3. Multiple Sheets/Docs/Slides selections appear in Explorer without duplicates.
4. A picked file can be resolved successfully with the selected architecture.
5. No token, authorization code, or client secret is exposed in the extension UI, storage, logs, or manifest.
6. Replay attempts are rejected and one-time results are consumed only once.

## Open architecture check

The current scaffold assumes picked files can later be resolved by the extension's existing `drive.file` flow after the user selects them through the hosted bridge.

That assumption is not yet proven in this repository. If deployed verification shows that file grants are isolated to the bridge's OAuth client, the project must either:

- proxy metadata resolution through the bridge for picked files; or
- redesign the handoff so the same authorized client performs both selection and metadata access.
