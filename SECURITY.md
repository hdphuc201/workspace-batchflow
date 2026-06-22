# Security Policy

## Secret Handling

Never commit API keys, OAuth tokens, refresh tokens, client secrets, private keys, exported credentials, or sensitive user document content.

`.env.example` must contain placeholders only.

## Reporting

Until a formal reporting channel exists, record security findings in `docs/RISKS.md` and do not include live credentials or private user data.

## Product Security Baseline

- Use least-privilege Chrome permissions and Google API scopes.
- Do not edit source Workspace files by default.
- Redact secrets from logs, diagnostics, manifests, and telemetry.
- Treat service worker restarts as normal and persist recoverable job state.
- Keep export, translation, and diagnostics outputs reviewable by the user.
