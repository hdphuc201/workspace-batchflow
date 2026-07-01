# API Scopes

This document tracks Chrome permissions, extension OAuth scopes, and bridge-only server credentials for Workspace BatchFlow.

Checked against official documentation on 2026-06-25:

- Chrome `chrome.identity`: <https://developer.chrome.com/docs/extensions/reference/api/identity>
- Chrome manifest `oauth2`: <https://developer.chrome.com/docs/extensions/reference/manifest/oauth2>
- Drive API scope guidance: <https://developers.google.com/workspace/drive/api/guides/api-specific-auth>
- Docs API auth scopes: <https://developers.google.com/workspace/docs/api/auth>
- Sheets API auth scopes: <https://developers.google.com/workspace/sheets/api/scopes>
- Slides API auth scopes: <https://developers.google.com/workspace/slides/api/scopes>
- Google OAuth verification requirements: <https://support.google.com/cloud/answer/13464321>

## Current extension permissions

Implemented now:

- `sidePanel`
- `tabs`
- `identity`

Still deferred:

- `identity.email`
- `downloads`
- `tabGroups`

Still explicitly disallowed unless a later ADR proves they are required:

- `<all_urls>`
- wildcard host permissions
- `https://*/*`
- unrelated Google API hosts

## Phase 4 authorization model

Manual testing on 2026-06-25 confirmed that `drive.file` alone is not sufficient for the core browser-tab workflow:

- Picker-selected files can resolve under `drive.file`.
- Browser-tab-discovered Workspace files frequently cannot resolve unless the user selected them again through Picker.
- An open browser tab is not evidence that the extension's `drive.file` token may read that file.

The Phase 4 resolver model is therefore split into three layers:

1. Authenticated Workspace resolver for browser tabs.
2. Public Workspace resolver on the hosted bridge for genuinely public files.
3. Picker for user-selected Drive files and supplemental additions.

Picker remains supported, but it is no longer the intended authorization step for every scanned Workspace tab.

## Extension OAuth scopes

The extension now requests these Google OAuth scopes:

- `https://www.googleapis.com/auth/drive.file`
- `https://www.googleapis.com/auth/documents.readonly`
- `https://www.googleapis.com/auth/spreadsheets.readonly`
- `https://www.googleapis.com/auth/presentations.readonly`

Why:

- `drive.file` remains the least-privilege per-file Drive scope for Picker-selected files and app-scoped Drive access.
- Browser-tab Sheets resolution requires the Sheets read-only scope documented by the Sheets API.
- Browser-tab Docs resolution requires the Docs read-only scope documented by the Docs API.
- Browser-tab Slides resolution requires the Slides read-only scope documented by the Slides API.

Important implications:

- `documents.readonly`, `spreadsheets.readonly`, and `presentations.readonly` are sensitive scopes.
- Public release with these scopes requires Google OAuth app verification beyond the basic `drive.file` path.
- No restricted Drive scope is currently justified.

## Hosted bridge server credential

The hosted bridge may optionally use:

- `GOOGLE_PUBLIC_API_KEY`

Rules:

- It is server-only and must never be placed in extension code, manifest output, React state, runtime messages, logs, IndexedDB, or `chrome.storage`.
- It exists only to attempt allowlisted public Workspace resolution for canonical Docs, Sheets, and Slides file IDs.
- It does not replace extension OAuth scopes.
- It does not justify a generic Google API proxy.

## Scope matrix

| Feature | API | Credential or scope | Classification | Requested now | Reason | Alternative rejected |
| ------- | --- | ------------------- | -------------- | ------------- | ------ | -------------------- |
| Browser-tab Docs resolution | Google Docs API | `https://www.googleapis.com/auth/documents.readonly` | Sensitive | Yes | Required for authenticated Docs structure reads without reselecting the file through Picker | `drive.file` does not reliably authorize arbitrary tab-discovered Docs files |
| Browser-tab Sheets resolution | Google Sheets API | `https://www.googleapis.com/auth/spreadsheets.readonly` | Sensitive | Yes | Required for authenticated Sheets structure reads from browser tabs | `drive.file` does not reliably authorize arbitrary tab-discovered Sheets files |
| Browser-tab Slides resolution | Google Slides API | `https://www.googleapis.com/auth/presentations.readonly` | Sensitive | Yes | Required for authenticated Slides structure reads from browser tabs | `drive.file` does not reliably authorize arbitrary tab-discovered Slides files |
| Picker-selected and app-scoped Drive files | Drive API and Picker flow | `https://www.googleapis.com/auth/drive.file` | Non-sensitive | Yes | Retains narrow per-file Drive access for Picker-selected files and app-driven file selection flows | `drive.readonly` and `drive` are broader than required |
| Public Workspace fallback | Docs, Sheets, Slides APIs | `GOOGLE_PUBLIC_API_KEY` on hosted bridge only | Server credential, not OAuth scope | Optional | Supports typed public-file attempts without extension OAuth when the file is genuinely public | Putting the key in the extension or using a generic proxy is disallowed |
| Drive metadata for all user files | Drive API | `https://www.googleapis.com/auth/drive.metadata.readonly` | Restricted | No | Broad Drive metadata access is still out of bounds | Keep product-specific read-only scopes plus Picker |
| Full Drive read-only | Drive API | `https://www.googleapis.com/auth/drive.readonly` | Restricted | No | Still broader than the Phase 4 requirement | Keep least-privilege product scopes |
| Full Drive read/write | Drive API | `https://www.googleapis.com/auth/drive` | Restricted | No | Explicitly outside current product rules | Keep least-privilege product scopes |
| Docs read/write | Google Docs API | `https://www.googleapis.com/auth/documents` | Sensitive | No | Current resolver only needs read access | Keep `documents.readonly` |
| Sheets read/write | Google Sheets API | `https://www.googleapis.com/auth/spreadsheets` | Sensitive | No | Current resolver only needs read access | Keep `spreadsheets.readonly` |
| Slides read/write | Google Slides API | `https://www.googleapis.com/auth/presentations` | Sensitive | No | Current resolver only needs read access | Keep `presentations.readonly` |
| Account email in UI | Google OAuth2 API | `https://www.googleapis.com/auth/userinfo.email` | Identity scope | No | The UI still does not require the user's email address | Keep omitted |
| OpenID identity | Google OAuth2 API | `openid` | Identity scope | No | No backend identity-token flow exists | Keep omitted |

## Verification impact

- `drive.file` is documented by Google as non-sensitive.
- `documents.readonly`, `spreadsheets.readonly`, and `presentations.readonly` are sensitive and raise the OAuth verification burden.
- Restricted Drive scopes remain intentionally out of scope because they would materially expand product access and review requirements.

The product must state clearly in privacy and verification materials:

- browser-tab resolution now uses sensitive read-only Workspace scopes;
- the hosted public resolver uses a server-side API key only for allowlisted public Workspace operations;
- Picker is supplemental and no longer the only path for browser-tab authorization.

## Manifest and build alignment targets

Extension build output must keep these aligned:

- `manifest.permissions`: `sidePanel`, `tabs`, `identity`
- `manifest.oauth2.scopes`:
  - `https://www.googleapis.com/auth/drive.file`
  - `https://www.googleapis.com/auth/documents.readonly`
  - `https://www.googleapis.com/auth/spreadsheets.readonly`
  - `https://www.googleapis.com/auth/presentations.readonly`
- no `identity.email`
- no wildcard host permission
- no client secret in extension code

Bridge deployment must keep these aligned:

- `PICKER_WEB_OAUTH_CLIENT_SECRET` stays server-only
- `GOOGLE_PUBLIC_API_KEY` stays server-only
- exact extension-ID allowlist only
- exact bridge origin host permission only

## Deferred review triggers

Re-open this matrix before approving any of these changes:

- adding any restricted Drive scope
- adding any write-capable Docs, Sheets, or Slides scope
- exposing user identity data in the extension UI
- turning the public bridge into a generic Google API proxy
- claiming that every public Workspace URL is API-readable without official confirmation
