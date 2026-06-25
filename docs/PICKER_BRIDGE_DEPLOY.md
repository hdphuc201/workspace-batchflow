# Picker Bridge Deploy

This guide covers the deployable hosted bridge required for `P04-T02`.

## Status

Repository implementation now includes:

- `apps/picker-bridge/server.ts`
- `apps/picker-bridge/src/app.ts`
- `apps/picker-bridge/src/flow.ts`
- `apps/picker-bridge/src/store.ts`
- `src/picker-bridge/client.ts`
- `src/picker-bridge/config.ts`

`P04-T02` is still not `DONE`. Deployment credentials and manual proof remain user-owned and uncommitted.

## 1. Vercel project setup

Create a separate Vercel project for the bridge.

- Framework preset: `Other`
- Runtime target: Node.js Functions
- Project root: `apps/picker-bridge`
- Build command: optional; this app is captured directly from `server.ts`
- Install command: Vercel default is fine

## 2. Root Directory

Use `apps/picker-bridge` as the Vercel Root Directory.

The app is intentionally self-contained under that directory so deployment does not depend on importing source files from outside the root.

The bridge package uses:

- `tsconfig.json` for local development and test type checking
- `tsconfig.build.json` for production build compilation

## 3. Redis/KV provisioning

Use Upstash Redis through the Vercel Marketplace integration.

Checked on June 25, 2026:

- Vercel Marketplace `Upstash` integration: <https://vercel.com/marketplace/upstash>
- Upstash Vercel integration guide: <https://upstash.com/docs/redis/howto/vercelintegration>
- Upstash REST API: <https://upstash.com/docs/redis/features/restapi>

Why this provider:

- serverless and durable
- works with Vercel Functions
- exposes REST credentials that fit multi-instance Node.js functions
- supports transactions and scripting needed for atomic consume/rate-limit operations

The bridge does not use process-local `Map` storage in deployed mode.

## 4. Environment variables

Bridge server variables for Vercel:

```env
PICKER_WEB_OAUTH_CLIENT_ID=
PICKER_WEB_OAUTH_CLIENT_SECRET=
PICKER_SESSION_SECRET=
PICKER_ALLOWED_EXTENSION_IDS=
PICKER_PUBLIC_ORIGIN=
GOOGLE_PUBLIC_API_KEY=
UPSTASH_REDIS_REST_URL=
UPSTASH_REDIS_REST_TOKEN=
```

Notes:

- `PICKER_ALLOWED_EXTENSION_IDS` is a comma-separated allowlist of exact extension IDs.
- `PICKER_PUBLIC_ORIGIN` must be the stable bridge origin, for example `https://picker.example.com`.
- `PICKER_SESSION_SECRET` is used to sign session binding tokens and OAuth `state`.
- `GOOGLE_PUBLIC_API_KEY` is optional and enables the bridge's narrow public Workspace fallback route for validated Docs, Sheets, and Slides file IDs only.
- `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` are the Redis REST credentials used by the bridge.
- Do not use any `PUBLIC_` prefix for secrets.

Extension build variable:

```env
WXT_PICKER_BRIDGE_PUBLIC_URL=
```

Examples:

- local extension `.env.local`: `WXT_PICKER_BRIDGE_PUBLIC_URL=http://localhost:3000`
- Vercel Preview extension build: preview bridge HTTPS origin
- Vercel Production extension build: stable production bridge HTTPS origin

## 5. Stable production HTTPS origin

Use one stable HTTPS origin for production, such as:

```text
https://picker.example.com
```

The bridge requires HTTPS in production. Only explicit localhost development may use `http://localhost:<port>`.

## 6. Exact OAuth callback route

Configure the Web OAuth client callback as:

```text
https://<your-bridge-origin>/oauth/callback
```

Example:

```text
https://picker.example.com/oauth/callback
```

## 7. Google Web OAuth Client setup

Use a Google **Web application** OAuth client for the bridge. Do not reuse the Chrome Extension OAuth client.

The bridge flow currently requests only:

```text
https://www.googleapis.com/auth/drive.file
```

The bridge start route builds an OAuth URL with:

- `response_type=code`
- exact `redirect_uri`
- signed `state`
- `prompt=consent`
- `trigger_onepick=true`
- `allow_multiple=true`
- `mimetypes=` filtered to Docs, Sheets, and Slides

The bridge exchanges the authorization code on the server and does not return the code or token to the extension.

## 8. Extension ID allowlist

Set `PICKER_ALLOWED_EXTENSION_IDS` to the exact development and production extension IDs.

Example:

```env
PICKER_ALLOWED_EXTENSION_IDS=abcdefghijklmnopabcdefghijklmnop,ponmlkjihgfedcbaponmlkjihgfedcba
```

The bridge CORS policy does not use wildcards. It only echoes exact `chrome-extension://<id>` origins that are allowlisted.

## 9. Extension `.env.local` setup

Local extension development:

```env
WXT_GOOGLE_OAUTH_CLIENT_ID=<chrome-extension-client-id>
WXT_PICKER_BRIDGE_PUBLIC_URL=http://localhost:3000
```

Preview extension build:

```env
WXT_PICKER_BRIDGE_PUBLIC_URL=https://<preview-bridge-origin>
```

Production extension build:

```env
WXT_PICKER_BRIDGE_PUBLIC_URL=https://<production-bridge-origin>
```

When `WXT_PICKER_BRIDGE_PUBLIC_URL` is configured, the generated manifest adds only the exact bridge origin as a host permission, for example:

```text
https://picker.example.com/*
```

It does not add `<all_urls>` or `https://*/*`.

## 10. Deploy and redeploy commands

Typical commands from `apps/picker-bridge`:

```bash
vercel
vercel --prod
vercel redeploy <deployment-url-or-id>
```

After connecting Upstash or changing environment variables, redeploy the bridge so the functions see the new values.

## 11. Health check

After deployment, verify:

```text
GET https://<bridge-origin>/api/health
```

Expected response:

- HTTP `200`
- JSON with `status: "ok"`
- no secrets
- no environment variable values

## 12. Manual Picker matrix

Manual verification is still required before `P04-T02` can move beyond `DEPLOYMENT_AND_MANUAL_VERIFICATION_PENDING`.

Required matrix:

1. Create session from the extension and confirm the hosted tab opens.
2. Successful Picker selection returns only selected file IDs plus minimal metadata.
3. Cancel returns a safe cancelled state.
4. Invalid state returns a safe failure state.
5. Expired session returns a safe expired state.
6. Replay consume is rejected.
7. Multiple Docs/Sheets/Slides selection dedupes repeated file IDs.
8. Unsupported MIME types are filtered out.
9. No token, authorization code, or client secret appears in UI, logs, storage, or manifest.
10. Selected file metadata can be resolved and file structures can be loaded end to end.

Current data-plane decision:

- implemented path: Path A bootstrap, where the bridge returns normalized file IDs plus minimal metadata
- fallback if manual proof fails: Path B bridge-owned allowlisted resolver operations for selected files only

Path B is not implemented as a generic proxy and must stay narrowly allowlisted if activated later.

## 13. Rollback

Rollback procedure:

1. Redeploy the previous working Vercel deployment.
2. Restore previous bridge environment variables if they changed.
3. If the issue is host mismatch, revert `WXT_PICKER_BRIDGE_PUBLIC_URL` in the extension build and rebuild the extension.
4. Rotate `PICKER_SESSION_SECRET` if signed session/state leakage is suspected.

## 14. Secret rotation

Rotate immediately if any bridge secret is suspected to be exposed.

Secrets to rotate:

- `PICKER_WEB_OAUTH_CLIENT_SECRET`
- `PICKER_SESSION_SECRET`
- `UPSTASH_REDIS_REST_TOKEN`

After rotation:

1. update Vercel environment variables
2. redeploy bridge
3. invalidate old sessions by waiting out TTL or clearing the Redis namespace
4. rerun health check
5. rerun manual Picker verification

## Runtime routes

The deployable bridge currently serves:

- `GET /api/health`
- `POST /api/picker/sessions`
- `GET /picker/start`
- `GET /oauth/callback`
- `GET /api/picker/sessions/:id`
- `POST /api/picker/sessions/:id/consume`

Behavior guarantees:

- create returns a typed session ID, signed binding token, and start URL
- start validates the session and redirects to the Google OAuth Picker flow
- callback validates signed state, expiry, and session integrity
- status never returns the authorization code or token
- consume returns one-time typed file IDs plus minimal metadata
- consume replay is rejected
- TTL is enforced at the session store layer
- deployed storage uses shared Redis rather than process memory
