# ADR-0012 - Use `drive.file` as the only Phase 3 Google OAuth scope

## Status

Accepted.

## Date

2026-06-23

## Context

Phase 3 adds Google OAuth and a base Google API client foundation, but it does not yet implement Google Picker, Drive metadata adapters, or Docs/Sheets/Slides structure reads.

The product's security rules require least-privilege permissions. The current user request explicitly prohibits adding broad Drive scopes unless they are truly necessary and forbids implementing Phase 4 capabilities during Phase 3.

Official documentation reviewed on 2026-06-23:

- Chrome `chrome.identity`: <https://developer.chrome.com/docs/extensions/reference/api/identity>
- Chrome manifest `oauth2`: <https://developer.chrome.com/docs/extensions/reference/manifest/oauth2>
- Drive API scope guidance: <https://developers.google.com/workspace/drive/api/guides/api-specific-auth>
- Docs API scopes: <https://developers.google.com/workspace/docs/api/auth>
- Sheets API scopes: <https://developers.google.com/workspace/sheets/api/scopes>
- Slides API scopes: <https://developers.google.com/workspace/slides/api/scopes>
- Google OAuth verification requirements: <https://support.google.com/cloud/answer/13464321>

Those sources currently document:

- `drive.file` is a recommended non-sensitive scope.
- Docs, Sheets, and Slides each document `drive.file` as a recommended option.
- Broader Drive scopes such as `drive`, `drive.readonly`, and `drive.metadata.readonly` are restricted.
- `chrome.identity.getAuthToken()` can request scopes, and provided scopes can override the manifest list for a given request.

## Decision

Request only `https://www.googleapis.com/auth/drive.file` in Phase 3.

Do not request any of the following in Phase 3:

- `drive`
- `drive.readonly`
- `drive.metadata.readonly`
- `documents`
- `documents.readonly`
- `spreadsheets`
- `spreadsheets.readonly`
- `presentations`
- `presentations.readonly`
- `userinfo.email`
- `userinfo.profile`
- `openid`

Also do not add the Chrome `identity.email` permission in Phase 3.

## Consequences

- OAuth verification impact stays narrower than it would with sensitive or restricted scopes.
- The Phase 3 UI must not depend on the user's email address or profile.
- The Phase 3 auth layer must support future incremental authorization or scope overrides without assuming the initial scope set is final.
- Phase 4 must validate whether `drive.file` alone is sufficient for tab-discovered file access before shipping metadata adapters that assume arbitrary file visibility.
- If a later phase proves that `drive.file` is insufficient, the repository must update `docs/API_SCOPES.md`, document the exact justification, and re-review verification and privacy impact before expanding scope.
