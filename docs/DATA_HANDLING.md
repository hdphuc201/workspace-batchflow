# Data Handling

## Data Categories

- Browser tab metadata: title, URL, window/group/index, favicon reference.
- Workspace file metadata: file ID, type, title, modified time, permission status.
- Internal item metadata: sheet, document tab, child tab, or slide references.
- Job state: selected actions, status, retries, progress, result links.
- Translation data: selected source segments and translated output when user starts translation.

## Storage Rules

- Use IndexedDB for persistent recoverable jobs.
- Use `chrome.storage.local` for non-sensitive settings.
- Use `chrome.storage.session` for temporary data when appropriate.
- Do not persist provider secrets unless a reviewed secret strategy allows it.

## Redaction Rules

- Do not log OAuth tokens, API keys, client secrets, refresh tokens, or provider secrets.
- Do not include sensitive document content in diagnostics by default.
- Result manifests may include provider names and configuration labels, but not secrets.
