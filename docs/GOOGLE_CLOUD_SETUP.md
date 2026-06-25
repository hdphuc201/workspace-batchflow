# Google Cloud Setup for Workspace BatchFlow

This guide covers the manual Google Cloud setup required for the extension OAuth client, the hosted Picker bridge, and later production release preparation.

Checked against official documentation on 2026-06-23:

- Chrome Extensions `chrome.identity` API: <https://developer.chrome.com/docs/extensions/reference/api/identity>
- Chrome Extensions manifest `oauth2`: <https://developer.chrome.com/docs/extensions/reference/manifest/oauth2>
- Chrome OAuth extension tutorial: <https://developer.chrome.com/docs/extensions/how-to/integrate/oauth>
- Drive API scope guidance: <https://developers.google.com/workspace/drive/api/guides/api-specific-auth>
- Docs API scopes: <https://developers.google.com/workspace/docs/api/auth>
- Sheets API scopes: <https://developers.google.com/workspace/sheets/api/scopes>
- Slides API scopes: <https://developers.google.com/workspace/slides/api/scopes>
- Google OAuth verification requirements: <https://support.google.com/cloud/answer/13464321>

## Scope of this guide

- The extension uses a Chrome Extension OAuth client.
- The hosted Picker bridge uses a separate Web OAuth client.
- The extension must never embed an OAuth client secret.
- The hosted bridge may optionally use a server-only Google API key for public Workspace fallback.

## Google Cloud project

Create separate Google Cloud projects:

1. Create a development project for local testing and unpacked builds.
2. Create a separate production project for the Chrome Web Store build.
3. Avoid sharing one project between development and production unless you have a documented reason.

Record these non-secret values outside Git:

- Google Cloud project name
- Google Cloud project ID
- OAuth client ID for the development extension
- OAuth client ID for the production extension

Do not commit:

- Client secret
- Downloaded OAuth JSON
- Access token
- Refresh token

## Enable APIs

Enable these APIs in each project:

- Google Drive API
- Google Sheets API
- Google Docs API
- Google Slides API

Enable Google Picker API only for the hosted bridge project that serves the Phase 4 companion flow. Do not assume the extension OAuth client can replace the bridge web client.

## OAuth consent screen

Configure the OAuth consent screen before creating the extension OAuth client.

Required fields:

- App name: use a truthful name such as `Workspace BatchFlow Dev` for development and `Workspace BatchFlow` for production.
- User support email
- Developer contact email

Recommended setup:

- Development project: use `External` unless you fully control all test accounts in a Google Workspace organization and can use `Internal`.
- Production project: choose the app type that matches your release plan and organization ownership.

Additional setup notes:

- Add test users for development if the app is `External` and not yet published.
- Add authorized domains only when Google Cloud requires them for the consent screen configuration you use.
- Declare only the OAuth scopes that the current extension build actually needs.
- Expect `Publishing status` to remain testing or unverified until your verification path is complete.

Verification implications:

- `drive.file` is currently documented by Google as a recommended non-sensitive scope.
- `documents.readonly`, `spreadsheets.readonly`, and `presentations.readonly` are sensitive and require additional OAuth app verification for public release.
- Restricted scopes require stricter review and may require a security assessment.
- Public production use should stay on the narrowest documented scope set possible.

## Chrome extension ID

Google OAuth for Chrome extensions is tied to the extension ID.

How to get the current ID:

1. Load the unpacked extension in `chrome://extensions`.
2. Enable Developer mode.
3. Copy the extension ID shown for the unpacked build.

How to keep the development ID stable:

- Chrome's manifest `oauth2` documentation explicitly recommends setting the manifest `key` when developing an extension that uses OAuth.
- The Chrome OAuth tutorial documents one supported way to keep a consistent ID: upload the extension package to the Chrome Developer Dashboard, open the package public key, and place that public key into the manifest `key` field.
- Only commit the public key value if your team accepts that workflow and understands it is not a private secret.
- Never commit a private signing key, `.pem`, client secret, or downloaded credential bundle.

Development vs production IDs:

- The unpacked development build may use one stable extension ID.
- The published Chrome Web Store build will have its own production ID.
- Create a separate OAuth client ID for each extension ID.

## OAuth client

Create an OAuth client that is intended for a Chrome extension.

Rules:

- Use the Chrome Extension OAuth client type if Google Cloud Console offers it.
- The OAuth client must be associated with the exact extension ID.
- Use the extension client ID in the manifest `oauth2.client_id`.
- Do not create a Web Application client and do not embed its client secret in the extension.

If the console UI changes:

- Re-check the current Google Cloud Console flow against official Chrome and Google documentation before choosing an alternative.
- Do not switch to a client type that requires a secret in the extension package.

## Local configuration

Workspace BatchFlow should store only non-secret OAuth identifiers in local build configuration.

Planned local configuration for Phase 3 implementation:

- `.env.example`: placeholder values only
- `.env.local`: local developer override, gitignored
- `wxt.config.ts`: reads environment values inside `manifest: () => ({ ... })` after WXT loads `.env*`, then writes `manifest.oauth2.client_id`

Use the WXT-prefixed variable:

- `WXT_GOOGLE_OAUTH_CLIENT_ID`

Migration note:

- Phase 3 now standardizes on `WXT_GOOGLE_OAUTH_CLIENT_ID`.
- Legacy `WBF_GOOGLE_OAUTH_CLIENT_ID`, `WBF_GOOGLE_OAUTH_CLIENT_ID_DEV`, `WBF_GOOGLE_OAUTH_CLIENT_ID_PROD`, and `WBF_GOOGLE_OAUTH_ENV` are still accepted as temporary local fallbacks so existing `.env.local` files do not break immediately.
- Remove the legacy variables after local migration so future builds rely on one deterministic client ID input.

Important:

- `client_id` is not a secret.
- `client_secret` must not exist in the extension codebase, manifest, runtime storage, or tests.
- Do not store access tokens or refresh tokens in `.env.local`.

## Current extension scope set

The extension build now expects:

- `https://www.googleapis.com/auth/drive.file`
- `https://www.googleapis.com/auth/documents.readonly`
- `https://www.googleapis.com/auth/spreadsheets.readonly`
- `https://www.googleapis.com/auth/presentations.readonly`

Why:

- `drive.file` remains for Picker-selected or app-scoped Drive files.
- The read-only Docs, Sheets, and Slides scopes are required for browser-tab resolution without forcing users to reselect every file through Picker.

## Manual verification checklist

Use this checklist after the extension is built with a real development OAuth client ID.

1. Load the unpacked extension.
2. Open the side panel and confirm the app renders without Google auth.
3. Start `Connect Google`.
4. Cancel the consent flow and confirm the UI reports a safe cancelled state.
5. Start `Connect Google` again and accept consent.
6. Confirm the UI shows a connected state without revealing any token.
7. Disconnect from the extension UI.
8. Confirm local auth state resets.
9. Remove the app's access from the Google Account permissions page.
10. Reconnect and confirm re-authorization works.
11. Wait for token expiration or simulate token invalidation, then retry.
12. Reload the side panel and confirm auth state is re-resolved through the background layer.
13. Restart the browser and confirm the extension can recover by requesting a fresh token instead of relying on stale memory.
14. Open a private Sheet tab the connected user can access and confirm the extension resolves it without Picker.
15. Repeat for a Doc tab and a Slides tab.
16. Re-run consent after a scope change and confirm the new read-only Workspace scopes are granted.

## Troubleshooting

### `OAuth2 request failed`

- Confirm the extension has the `identity` permission.
- Confirm `manifest.oauth2.client_id` is populated.
- Confirm `wxt.config.ts` is reading `WXT_GOOGLE_OAUTH_CLIENT_ID` from the current `.env.local` and rebuilding after config changes.
- Confirm the requested scopes are declared in Google Cloud and in the current build configuration.

### Invalid client

- Confirm you created a Chrome Extension OAuth client, not a web client that expects a secret.
- Confirm the client ID belongs to the Google Cloud project you are testing.

### Extension ID mismatch

- Confirm the OAuth client is bound to the same extension ID shown in `chrome://extensions`.
- Confirm the unpacked build uses the expected manifest `key` if you are trying to keep the ID stable.

### User not in test users

- Add the Google account to the OAuth consent screen test user list for the development project.
- Wait a few minutes and retry if the change was just made.

### API not enabled

- Enable Drive, Sheets, Docs, and Slides APIs in the active Google Cloud project.

### Scope not declared

- Confirm the scope is allowed on the OAuth consent screen.
- Confirm the scope is present in the built manifest when the extension requests it.
- If the extension was already connected before the scope change, disconnect and reconnect so Chrome requests fresh consent for the added scopes.

### Unverified app during development

- This can be expected for test projects and non-published apps.
- Keep testing limited to approved test users until verification is complete.

### Permission denied

- Re-check whether the signed-in account has access to the Google Workspace files or APIs you are testing.
- Re-check whether the scope set is sufficient for the exact API call.

## Hosted bridge notes

- The hosted Picker bridge described in [PICKER_BRIDGE_DEPLOY.md](/D:/Coding/Phuc-Huynh/workspace-batchflow/docs/PICKER_BRIDGE_DEPLOY.md) requires a separate Web OAuth client, public HTTPS callback origin, and server-only client secret. Do not reuse the Chrome Extension OAuth client for that bridge.
- The bridge callback URI must be the exact hosted route `https://<bridge-origin>/oauth/callback`.
- The bridge expects exact extension-ID allowlisting through `PICKER_ALLOWED_EXTENSION_IDS` and exact bridge host permission generation through `WXT_PICKER_BRIDGE_PUBLIC_URL`.
- For Vercel deployment with shared session storage, provision Upstash Redis and provide `UPSTASH_REDIS_REST_URL` plus `UPSTASH_REDIS_REST_TOKEN` to the bridge project only.
- If public Workspace fallback is enabled, provide `GOOGLE_PUBLIC_API_KEY` to the bridge project only and restrict that key to the exact Google APIs required by the bridge.
