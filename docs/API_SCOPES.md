# API Scopes

This document tracks Chrome permissions and Google OAuth scopes for Workspace BatchFlow.

Checked against official documentation on 2026-06-23:

- Chrome `chrome.identity`: <https://developer.chrome.com/docs/extensions/reference/api/identity>
- Chrome manifest `oauth2`: <https://developer.chrome.com/docs/extensions/reference/manifest/oauth2>
- Drive API scope guidance: <https://developers.google.com/workspace/drive/api/guides/api-specific-auth>
- Docs API scopes: <https://developers.google.com/workspace/docs/api/auth>
- Sheets API scopes: <https://developers.google.com/workspace/sheets/api/scopes>
- Slides API scopes: <https://developers.google.com/workspace/slides/api/scopes>
- Google OAuth verification requirements: <https://support.google.com/cloud/answer/13464321>

## Chrome permissions

Implemented now:

- `sidePanel`: primary UI
- `tabs`: Phase 2 browser tab collection

Planned for current phase:

- `identity`: required for Chrome extension OAuth token flows in Phase 3

Deferred:

- `identity.email`: do not add in Phase 3 because the UI can show connected/disconnected state without the user's email address
- `downloads`: still deferred; Phase 2 uses Blob/object URL downloads
- `tabGroups`: still deferred

Explicitly disallowed unless justified by a later task:

- `<all_urls>` host permissions
- unrelated Google API hosts

## Phase 3 OAuth scope decision

Phase 3 requests only one Google OAuth scope:

- `https://www.googleapis.com/auth/drive.file`

Reason:

- Google currently documents `drive.file` as the recommended non-sensitive scope for Drive, Docs, Sheets, and Slides integrations that should avoid broad file access.
- Phase 3 implements auth and a base client foundation only. It does not yet ship Picker, Drive metadata reading, or Workspace structure adapters.
- Requesting only `drive.file` keeps OAuth verification impact lower and avoids prematurely asking for sensitive or restricted scopes.

What `drive.file` allows:

- Access only to files the user uses with the app.
- Google documents this as applying to specific files opened with the app or shared with the app through Google Picker or the app's own file picker.

Important limitation:

- `drive.file` is not evidence that the extension can read every file merely because the user has a browser tab open for it.
- Phase 4 must validate the real file-access path for tab-discovered files before claiming broad metadata coverage.

## Scope matrix

| Feature | API | Scope candidate | Classification | Requested now | Reason | Alternative |
| ------- | --- | --------------- | -------------- | ------------- | ------ | ----------- |
| Phase 3 OAuth connection and future per-file Workspace access | Drive API and Workspace APIs via Drive-backed files | `https://www.googleapis.com/auth/drive.file` | Non-sensitive; recommended by Google for Drive, Docs, Sheets, and Slides app integrations | Yes | Narrowest documented cross-Workspace scope that can support app-scoped file access without asking for all Drive content | `drive`, `drive.readonly`, `documents`, `spreadsheets`, `presentations` are broader and not justified in Phase 3 |
| Drive metadata for all user files | Drive API | `https://www.googleapis.com/auth/drive.metadata.readonly` | Restricted | No | Phase 3 does not read Drive metadata yet, and this scope expands beyond app-scoped files | Re-evaluate only if a later phase proves `drive.file` cannot support the required metadata path |
| Full Drive read/write | Drive API | `https://www.googleapis.com/auth/drive` | Restricted | No | Broad access to all Drive files is explicitly out of bounds for current scope strategy | Keep `drive.file`; introduce Picker or another documented per-file flow first |
| Full Drive read-only | Drive API | `https://www.googleapis.com/auth/drive.readonly` | Restricted | No | Still broad access to all user files and not needed for Phase 3 | Keep `drive.file` |
| Drive app config data | Drive API | `https://www.googleapis.com/auth/drive.appdata` | Non-sensitive | No | The extension does not store app configuration in Drive | Use local extension storage |
| Docs document-wide read/write | Google Docs API | `https://www.googleapis.com/auth/documents` | Sensitive | No | Phase 3 does not read or write Docs content | Prefer `drive.file` until a later phase proves sensitive Docs scope is required |
| Docs document-wide read-only | Google Docs API | `https://www.googleapis.com/auth/documents.readonly` | Sensitive | No | Phase 3 does not read Docs content | Prefer `drive.file` |
| Sheets spreadsheet-wide read/write | Google Sheets API | `https://www.googleapis.com/auth/spreadsheets` | Sensitive | No | Phase 3 does not read or write spreadsheet content | Prefer `drive.file` |
| Sheets spreadsheet-wide read-only | Google Sheets API | `https://www.googleapis.com/auth/spreadsheets.readonly` | Sensitive | No | Phase 3 does not read spreadsheet content | Prefer `drive.file` |
| Slides presentation-wide read/write | Google Slides API | `https://www.googleapis.com/auth/presentations` | Sensitive | No | Phase 3 does not read or write presentation content | Prefer `drive.file` |
| Slides presentation-wide read-only | Google Slides API | `https://www.googleapis.com/auth/presentations.readonly` | Sensitive | No | Phase 3 does not read presentation content | Prefer `drive.file` |
| Google account email in UI | Google OAuth2 API | `https://www.googleapis.com/auth/userinfo.email` | Google account scope; increases data access beyond current UI need | No | Phase 3 can provide a connected state without showing the email address | If a later UI must show account identity, request it explicitly with updated privacy copy |
| Google account profile in UI | Google OAuth2 API | `https://www.googleapis.com/auth/userinfo.profile` | Google account scope; increases data access beyond current UI need | No | No current product requirement for profile name or avatar | Keep omitted |
| OpenID identity | Google OAuth2 API | `openid` | Identity scope | No | No backend session or identity token flow exists in Phase 3 | Keep omitted |

## Verification impact

- `drive.file` is currently documented as non-sensitive and should require only the basic verification track compared with sensitive or restricted Workspace scopes.
- Sensitive scopes would require additional OAuth verification.
- Restricted scopes would require stricter review and can trigger security assessment requirements.

## Manifest and code alignment targets

Phase 3 implementation should keep these values aligned:

- `manifest.permissions`: `sidePanel`, `tabs`, `identity`
- `manifest.oauth2.scopes`: only `https://www.googleapis.com/auth/drive.file`
- No `identity.email` manifest permission
- No `<all_urls>` host permission
- No Google OAuth client secret anywhere in the extension

## Deferred scope review points

Re-open this matrix before approving any of these changes:

- adding Picker in Phase 4
- reading metadata from arbitrary tab-discovered files
- showing the signed-in email address in the UI
- adding Docs, Sheets, or Slides content scopes
- adding any Drive restricted scope
