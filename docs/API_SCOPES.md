# API Scopes

This file tracks intended Chrome permissions and Google API scopes. Final scopes must be proven during security and OAuth readiness work.

## Chrome Permissions

Planned:

- `tabs`: scan browser tabs selected by the user workflow.
- `tabGroups`: support grouped tab collection when implemented.
- `storage`: store non-sensitive settings and local state.
- `identity`: authenticate with Google APIs.
- `sidePanel`: primary extension UI.
- `downloads`: export/download workflows when implemented.

Implemented now:

- `sidePanel`: required for the primary extension UI.
- `tabs`: required in Phase 2 to read tab titles, URLs, pinned state, active state, and `groupId` across the current window or all normal windows.

Not added yet:

- `downloads`: deferred because Phase 2 download export uses Blob/object URL downloads from the side panel without privileged download APIs.
- `tabGroups`: deferred because current Phase 2 collection only needs `groupId` from tab metadata and does not read or mutate tab group objects.
- Host permissions such as `<all_urls>`: not required for tab collection and must remain absent.

## Google API Areas

Planned:

- Drive metadata and file copy/export.
- Sheets metadata, read/write, and export flows.
- Docs structure and write flows where supported.
- Slides structure, write, and export flows.

## Rules

- Add only scopes needed by the current implemented workflow.
- Record scope decisions in `docs/DECISIONS.md` or an ADR.
- Do not store OAuth tokens in Git, logs, or diagnostics.
