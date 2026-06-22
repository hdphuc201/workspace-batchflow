# Privacy Draft

Workspace BatchFlow is intended to process Google Workspace file links and selected file content only when the user chooses an action.

Planned privacy principles:

- Request the minimum permissions needed for the active workflow.
- Do not store OAuth tokens or provider secrets in repository files.
- Do not send document content to translation providers without explicit user action.
- Keep job history and diagnostics free of secrets.
- Provide data clearing and retention controls before release.

This draft must be updated during the security and release phases before any public distribution.
