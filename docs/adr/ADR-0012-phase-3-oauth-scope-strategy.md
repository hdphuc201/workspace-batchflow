# ADR-0012 - Phase 3 `drive.file` baseline, superseded for Phase 4 browser-tab resolution

## Status

Accepted for Phase 3. Superseded in Phase 4 for browser-tab file resolution.

## Date

2026-06-25

## Context

Phase 3 intentionally started with only:

- `https://www.googleapis.com/auth/drive.file`

That was correct for Phase 3 because the product had not yet shipped:

- browser-tab Workspace structure resolution;
- Picker deployment;
- Drive metadata adapters;
- Docs, Sheets, or Slides structure readers.

Phase 4 manual testing later confirmed an important limit:

- `drive.file` is sufficient for Picker-selected files and app-scoped file flows;
- `drive.file` is not sufficient to guarantee access to arbitrary Workspace files discovered only from open browser tabs.

Official documentation reviewed on 2026-06-25:

- Drive API scope guidance: <https://developers.google.com/workspace/drive/api/guides/api-specific-auth>
- Docs API scopes: <https://developers.google.com/workspace/docs/api/auth>
- Sheets API scopes: <https://developers.google.com/workspace/sheets/api/scopes>
- Slides API scopes: <https://developers.google.com/workspace/slides/api/scopes>
- Chrome manifest `oauth2`: <https://developer.chrome.com/docs/extensions/reference/manifest/oauth2>

## Decision

Keep ADR-0012 as the historical Phase 3 baseline, but do not treat it as the Phase 4 end state.

Phase 4 browser-tab resolution now requires these additional extension OAuth scopes:

- `https://www.googleapis.com/auth/documents.readonly`
- `https://www.googleapis.com/auth/spreadsheets.readonly`
- `https://www.googleapis.com/auth/presentations.readonly`

Keep `https://www.googleapis.com/auth/drive.file` for:

- Picker-selected files;
- app-scoped Drive access;
- least-privilege Drive-backed flows that do not require broader Drive scopes.

Do not add:

- `drive.readonly`
- `drive.metadata.readonly`
- `drive`

unless a separate ADR proves they are unavoidable and the user explicitly approves the expansion.

## Consequences

- Phase 3 documentation remains historically correct but is no longer the current Phase 4 resolver architecture.
- OAuth consent and privacy materials must now explain that browser-tab resolution uses sensitive read-only Workspace scopes.
- Public release will require Google OAuth app verification appropriate for those sensitive scopes.
- Picker remains part of the product, but it is no longer the intended authorization step for every scanned Workspace tab.
- The current scope source of truth for implementation is now `docs/API_SCOPES.md`, with ADR-0013 covering Picker's narrower role inside the broader Phase 4 authorization model.
