# Architecture

## Planned Stack

- WXT.
- Chrome Manifest V3.
- React.
- Strict TypeScript.
- pnpm.
- Tailwind CSS.
- shadcn/ui or accessible headless primitives.
- Zustand for small UI/domain state.
- Zod for runtime validation.
- Native `fetch` for API clients.
- IndexedDB for persistent jobs.
- `chrome.storage.local` for non-sensitive settings.
- `chrome.storage.session` for temporary data when appropriate.
- `chrome.identity` for OAuth.
- `chrome.sidePanel` for the primary UI.

## Planned Layers

- UI: side panel, result center, explorer, review flows.
- Domain: URL parsing, file resolution, selection model, job state machine, export and translation models.
- Background service worker: Chrome adapters, Google API request routing, alarms, recovery.
- Persistence: IndexedDB jobs, Chrome storage settings, schema migrations.
- Providers: translation provider adapters, mock provider, future backend proxy.

## Manifest V3 Rules

- Background service worker cannot be treated as always alive.
- Persist job state before and after meaningful transitions.
- Use request timeout and `AbortController`.
- Retry with bounded exponential backoff and jitter.
- Make UI reload and background restart recoverable.
- Add IndexedDB migrations when persistence schema changes.
