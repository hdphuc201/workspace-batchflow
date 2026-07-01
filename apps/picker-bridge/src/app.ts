import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

import {
  PICKER_ALLOWED_MIME_TYPES,
  type Logger,
  type PickerAllowedMimeType,
  type PickerBridgeCreateSessionInput,
  type PickerBridgeSessionRecord,
  type PickerSelectedFile,
  type PickerRateLimiter,
  type PickerSessionStore,
} from './contracts';
import { createPickerBridgeFlow } from './flow';
import {
  createMemoryRateLimiter,
  createMemoryPickerSessionStore,
  createUpstashRedisRateLimiter,
  createUpstashRedisSessionStore,
} from './store';
import { type PublicWorkspaceKind, resolvePublicWorkspaceFile } from './public';

type PickerBridgeEnv = {
  NODE_ENV?: string;
  PICKER_ALLOWED_EXTENSION_IDS?: string;
  PICKER_PUBLIC_ORIGIN?: string;
  PICKER_SESSION_NAMESPACE?: string;
  PICKER_SESSION_SECRET?: string;
  GOOGLE_PUBLIC_API_KEY?: string;
  PICKER_WEB_OAUTH_CLIENT_ID?: string;
  PICKER_WEB_OAUTH_CLIENT_SECRET?: string;
  UPSTASH_REDIS_REST_TOKEN?: string;
  UPSTASH_REDIS_REST_URL?: string;
};

type PickerBridgeConfig = {
  allowedExtensionIds: readonly string[];
  isDevelopment: boolean;
  namespace: string;
  googlePublicApiKey?: string;
  publicOrigin: string;
  sessionSecret: string;
  webOAuthClientId: string;
  webOAuthClientSecret: string;
  redis?: {
    token: string;
    url: string;
  };
};

type PickerBridgeAppDependencies = {
  env: PickerBridgeEnv;
  fetchImpl?: typeof fetch;
  logger?: Logger;
  now?: () => Date;
  random?: () => string;
  rateLimiter?: PickerRateLimiter;
  store?: PickerSessionStore;
};

type GoogleDriveFile = {
  id: string;
  mimeType: string;
  name?: string;
  resourceKey?: string;
  webViewLink?: string;
};

type RequestContext = {
  request: Request;
  url: URL;
};

const JSON_BODY_LIMIT_BYTES = 4096;
const CREATE_RATE_LIMIT = { limit: 12, windowMs: 60_000 };
const STATUS_RATE_LIMIT = { limit: 90, windowMs: 60_000 };
const CONSUME_RATE_LIMIT = { limit: 30, windowMs: 60_000 };
const PUBLIC_RESOLVE_RATE_LIMIT = { limit: 90, windowMs: 60_000 };
const CALLBACK_HTML_HEADERS = {
  'content-type': 'text/html; charset=utf-8',
  'cache-control': 'no-store',
};

function createConsoleLogger(): Logger {
  return {
    debug: () => undefined,
    info: () => undefined,
    warn: () => undefined,
    error: () => undefined,
  };
}

function sanitizeLogMetadata(metadata: unknown): unknown {
  if (
    metadata == null ||
    typeof metadata === 'string' ||
    typeof metadata === 'number' ||
    typeof metadata === 'boolean'
  ) {
    return metadata;
  }

  if (Array.isArray(metadata)) {
    return metadata.map((value) => sanitizeLogMetadata(value));
  }

  if (typeof metadata === 'object') {
    return Object.fromEntries(
      Object.entries(metadata).map(([key, value]) => [
        key,
        [
          'code',
          'accessToken',
          'refreshToken',
          'authorization',
          'clientSecret',
        ].includes(key)
          ? '[REDACTED]'
          : sanitizeLogMetadata(value),
      ]),
    );
  }

  return String(metadata);
}

function createResponse(
  status: number,
  body: BodyInit | null,
  headers: HeadersInit = {},
) {
  return new Response(body, {
    status,
    headers: {
      'cache-control': 'no-store',
      ...headers,
    },
  });
}

function jsonResponse(
  status: number,
  body: unknown,
  headers: HeadersInit = {},
) {
  return createResponse(status, JSON.stringify(body), {
    'content-type': 'application/json; charset=utf-8',
    ...headers,
  });
}

function renderResultPage(title: string, message: string) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title></head><body><main><h1>${title}</h1><p>${message}</p><p>You can close this tab and return to Workspace BatchFlow.</p></main></body></html>`;
}

function normalizePublicOrigin(
  value: string | undefined,
  isDevelopment: boolean,
): string {
  const trimmed = value?.trim();
  if (!trimmed) {
    throw new Error('PICKER_PUBLIC_ORIGIN is required.');
  }

  const parsed = new URL(trimmed);
  const isLocalhost = ['localhost', '127.0.0.1'].includes(parsed.hostname);
  if (parsed.username || parsed.password) {
    throw new Error('PICKER_PUBLIC_ORIGIN must not include credentials.');
  }
  if (
    parsed.protocol !== 'https:' &&
    !(isDevelopment && isLocalhost && parsed.protocol === 'http:')
  ) {
    throw new Error(
      'PICKER_PUBLIC_ORIGIN must use HTTPS, except explicit localhost development.',
    );
  }

  return parsed.origin;
}

function parseAllowedExtensionIds(value: string | undefined) {
  const ids = (value ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);

  if (ids.length === 0) {
    throw new Error(
      'PICKER_ALLOWED_EXTENSION_IDS must contain at least one extension ID.',
    );
  }

  return ids;
}

function resolvePickerBridgeConfig(env: PickerBridgeEnv): PickerBridgeConfig {
  const isDevelopment = env.NODE_ENV !== 'production';
  const publicOrigin = normalizePublicOrigin(
    env.PICKER_PUBLIC_ORIGIN,
    isDevelopment,
  );

  if (!env.PICKER_WEB_OAUTH_CLIENT_ID?.trim()) {
    throw new Error('PICKER_WEB_OAUTH_CLIENT_ID is required.');
  }
  if (!env.PICKER_WEB_OAUTH_CLIENT_SECRET?.trim()) {
    throw new Error('PICKER_WEB_OAUTH_CLIENT_SECRET is required.');
  }
  if (!env.PICKER_SESSION_SECRET?.trim()) {
    throw new Error('PICKER_SESSION_SECRET is required.');
  }

  const redis =
    env.UPSTASH_REDIS_REST_URL?.trim() && env.UPSTASH_REDIS_REST_TOKEN?.trim()
      ? {
          token: env.UPSTASH_REDIS_REST_TOKEN.trim(),
          url: env.UPSTASH_REDIS_REST_URL.trim(),
        }
      : undefined;

  return {
    allowedExtensionIds: parseAllowedExtensionIds(
      env.PICKER_ALLOWED_EXTENSION_IDS,
    ),
    isDevelopment,
    googlePublicApiKey: env.GOOGLE_PUBLIC_API_KEY?.trim() || undefined,
    namespace:
      env.PICKER_SESSION_NAMESPACE?.trim() || 'workspace-batchflow-picker',
    publicOrigin,
    redis,
    sessionSecret: env.PICKER_SESSION_SECRET.trim(),
    webOAuthClientId: env.PICKER_WEB_OAUTH_CLIENT_ID.trim(),
    webOAuthClientSecret: env.PICKER_WEB_OAUTH_CLIENT_SECRET.trim(),
  };
}

function base64UrlEncode(value: string) {
  return Buffer.from(value, 'utf8').toString('base64url');
}

function signPayload(payload: string, secret: string) {
  return createHmac('sha256', secret).update(payload).digest('base64url');
}

function createSignedToken(payload: Record<string, string>, secret: string) {
  const encoded = base64UrlEncode(JSON.stringify(payload));
  return `${encoded}.${signPayload(encoded, secret)}`;
}

function verifySignedToken<T extends Record<string, string>>(
  value: string,
  secret: string,
): T | null {
  const [encodedPayload, providedSignature] = value.split('.');
  if (!encodedPayload || !providedSignature) {
    return null;
  }

  const expectedSignature = signPayload(encodedPayload, secret);
  const provided = Buffer.from(providedSignature);
  const expected = Buffer.from(expectedSignature);
  if (
    provided.length !== expected.length ||
    !timingSafeEqual(provided, expected)
  ) {
    return null;
  }

  try {
    return JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8'),
    ) as T;
  } catch {
    return null;
  }
}

function createRandomString() {
  return randomBytes(18).toString('base64url');
}

function getExtensionIdFromOrigin(origin: string | null) {
  if (!origin?.startsWith('chrome-extension://')) {
    return null;
  }

  return origin.slice('chrome-extension://'.length);
}

function getClientAddress(request: Request) {
  return (
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    request.headers.get('x-real-ip')?.trim() ||
    'unknown'
  );
}

async function requireJsonBody<T>(
  request: Request,
  mapper: (value: unknown) => T,
): Promise<T | Response> {
  const contentType = request.headers.get('content-type') ?? '';
  if (!contentType.toLowerCase().includes('application/json')) {
    return jsonResponse(415, {
      error: {
        code: 'unsupported-media-type',
        message: 'Expected JSON request body.',
      },
    });
  }

  const text = await request.text();
  if (text.length > JSON_BODY_LIMIT_BYTES) {
    return jsonResponse(413, {
      error: { code: 'body-too-large', message: 'Request body is too large.' },
    });
  }

  try {
    const parsed = text.trim() ? (JSON.parse(text) as unknown) : {};
    return mapper(parsed);
  } catch {
    return jsonResponse(400, {
      error: { code: 'invalid-json', message: 'Malformed JSON request body.' },
    });
  }
}

function normalizeCreateSessionInput(
  value: unknown,
  originExtensionId: string,
): PickerBridgeCreateSessionInput {
  if (value == null || typeof value !== 'object' || Array.isArray(value)) {
    return {
      extensionId: originExtensionId,
      requestedMimeTypes: PICKER_ALLOWED_MIME_TYPES,
    };
  }

  const requestedMimeTypesValue = (value as Record<string, unknown>)
    .requestedMimeTypes;
  const requestedMimeTypes = Array.isArray(requestedMimeTypesValue)
    ? requestedMimeTypesValue.filter(
        (mimeType: unknown): mimeType is string => typeof mimeType === 'string',
      )
    : undefined;

  return {
    extensionId: originExtensionId,
    requestedMimeTypes,
  };
}

function normalizePublicResolveInput(value: unknown): {
  fileId: string;
  kind: PublicWorkspaceKind;
  resourceKey?: string;
  sourceUrl?: string;
} | null {
  if (value == null || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }

  const payload = value as Record<string, unknown>;
  const fileId =
    typeof payload.fileId === 'string' ? payload.fileId.trim() : '';
  const kind = payload.kind;
  const resourceKey =
    typeof payload.resourceKey === 'string' ? payload.resourceKey.trim() : '';
  const sourceUrl =
    typeof payload.sourceUrl === 'string' ? payload.sourceUrl.trim() : '';

  if (!fileId || !kind) {
    return null;
  }

  if (
    kind !== 'google-docs' &&
    kind !== 'office-docx' &&
    kind !== 'office-pptx' &&
    kind !== 'office-xlsx' &&
    kind !== 'google-sheets' &&
    kind !== 'google-slides'
  ) {
    return null;
  }

  return {
    fileId,
    kind,
    resourceKey: resourceKey || undefined,
    sourceUrl: sourceUrl || undefined,
  };
}

function mapDriveFileKind(mimeType: PickerAllowedMimeType) {
  switch (mimeType) {
    case 'application/vnd.google-apps.document':
      return 'google-docs';
    case 'application/vnd.google-apps.presentation':
      return 'google-slides';
    case 'application/vnd.google-apps.spreadsheet':
      return 'google-sheets';
    case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
      return 'office-docx';
    case 'application/vnd.openxmlformats-officedocument.presentationml.presentation':
      return 'office-pptx';
    case 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':
      return 'office-xlsx';
  }
}

function buildOauthUrl(
  config: PickerBridgeConfig,
  session: PickerBridgeSessionRecord,
  signedState: string,
) {
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.searchParams.set('client_id', config.webOAuthClientId);
  url.searchParams.set('redirect_uri', `${config.publicOrigin}/oauth/callback`);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', 'https://www.googleapis.com/auth/drive.file');
  url.searchParams.set('state', signedState);
  url.searchParams.set('prompt', 'consent');
  url.searchParams.set('trigger_onepick', 'true');
  url.searchParams.set('allow_multiple', 'true');
  url.searchParams.set('mimetypes', session.requestedMimeTypes.join(','));
  return url.toString();
}

async function exchangeGoogleCode(
  fetchImpl: typeof fetch,
  config: PickerBridgeConfig,
  input: { code: string; redirectUri: string },
) {
  const body = new URLSearchParams({
    client_id: config.webOAuthClientId,
    client_secret: config.webOAuthClientSecret,
    code: input.code,
    grant_type: 'authorization_code',
    redirect_uri: input.redirectUri,
  });

  const response = await fetchImpl('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
    },
    body,
  });

  const payload = (await response.json()) as {
    access_token?: string;
    error?: string;
    error_description?: string;
  };

  if (!response.ok || !payload.access_token) {
    throw new Error('Google OAuth code exchange failed.');
  }

  return {
    accessToken: payload.access_token,
  };
}

async function fetchDriveFileMetadata(
  fetchImpl: typeof fetch,
  accessToken: string,
  fileId: string,
): Promise<GoogleDriveFile> {
  const url = new URL(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
  );
  url.searchParams.set('fields', 'id,name,mimeType,resourceKey,webViewLink');
  url.searchParams.set('supportsAllDrives', 'true');

  const response = await fetchImpl(url, {
    headers: {
      authorization: `Bearer ${accessToken}`,
    },
  });

  const payload = (await response.json()) as
    | GoogleDriveFile
    | { error?: { code?: number; message?: string } };
  if (!response.ok || !('id' in payload) || typeof payload.id !== 'string') {
    throw new Error('Failed to resolve selected Google Drive metadata.');
  }

  return payload;
}

async function resolvePickedFiles(
  fetchImpl: typeof fetch,
  input: {
    accessToken: string;
    pickedFileIds: readonly string[];
    requestedMimeTypes: readonly PickerAllowedMimeType[];
  },
): Promise<readonly PickerSelectedFile[]> {
  const allowedMimeTypes = new Set(input.requestedMimeTypes);
  const resolved: PickerSelectedFile[] = [];

  for (const fileId of input.pickedFileIds) {
    const file = await fetchDriveFileMetadata(
      fetchImpl,
      input.accessToken,
      fileId,
    );
    if (!allowedMimeTypes.has(file.mimeType as PickerAllowedMimeType)) {
      continue;
    }

    resolved.push({
      fileId: file.id,
      kind: mapDriveFileKind(file.mimeType as PickerAllowedMimeType),
      name: file.name,
      resourceKey: file.resourceKey,
      source: 'picker',
      webViewLink: file.webViewLink,
    });
  }

  return resolved;
}

function withCors(
  response: Response,
  origin: string | null,
  extensionId: string | null,
  config: PickerBridgeConfig,
) {
  if (
    !origin ||
    !extensionId ||
    !config.allowedExtensionIds.includes(extensionId)
  ) {
    return response;
  }

  const headers = new Headers(response.headers);
  headers.set('access-control-allow-origin', origin);
  headers.set('access-control-allow-methods', 'GET,POST,OPTIONS');
  headers.set(
    'access-control-allow-headers',
    'content-type,x-picker-session-token',
  );
  headers.set('vary', 'Origin');
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function isAuthorizedExtensionOrigin(
  origin: string | null,
  config: PickerBridgeConfig,
) {
  const extensionId = getExtensionIdFromOrigin(origin);
  return (
    extensionId != null && config.allowedExtensionIds.includes(extensionId)
  );
}

function getRequestRateLimitKey(request: Request, suffix: string) {
  const origin = request.headers.get('origin') ?? 'no-origin';
  return `${suffix}:${origin}:${getClientAddress(request)}`;
}

export function createPickerBridgeApp(
  dependencies: PickerBridgeAppDependencies,
) {
  const config = resolvePickerBridgeConfig(dependencies.env);
  const logger = dependencies.logger ?? createConsoleLogger();
  const fetchImpl = dependencies.fetchImpl ?? fetch;
  const now = dependencies.now ?? (() => new Date());

  const store =
    dependencies.store ??
    (config.redis
      ? createUpstashRedisSessionStore({
          logger,
          namespace: config.namespace,
          token: config.redis.token,
          url: config.redis.url,
        })
      : createMemoryPickerSessionStore(() => now().getTime()));
  const rateLimiter =
    dependencies.rateLimiter ??
    (config.redis
      ? createUpstashRedisRateLimiter({
          logger,
          namespace: config.namespace,
          token: config.redis.token,
          url: config.redis.url,
        })
      : createMemoryRateLimiter(() => now().getTime()));

  const flow = createPickerBridgeFlow(
    {
      allowExtensionId: (extensionId) =>
        config.allowedExtensionIds.includes(extensionId),
      createBindingToken: (session) =>
        createSignedToken(
          {
            expiresAt: session.expiresAt,
            extensionId: session.extensionId,
            sessionId: session.sessionId,
          },
          config.sessionSecret,
        ),
      createSignedState: (session) =>
        createSignedToken(
          {
            expiresAt: session.expiresAt,
            sessionId: session.sessionId,
            stateNonce: session.stateNonce,
          },
          config.sessionSecret,
        ),
      exchangeCode: (input) => exchangeGoogleCode(fetchImpl, config, input),
      now,
      publicOrigin: config.publicOrigin,
      random: dependencies.random ?? createRandomString,
      resolveFiles: (input) => resolvePickedFiles(fetchImpl, input),
      verifySignedState: (value) =>
        verifySignedToken<{
          expiresAt: string;
          sessionId: string;
          stateNonce: string;
        }>(value, config.sessionSecret),
    },
    store,
  );

  async function requireRateLimit(
    request: Request,
    suffix: string,
    limit: number,
    windowMs: number,
  ) {
    const result = await rateLimiter.check(
      getRequestRateLimitKey(request, suffix),
      limit,
      windowMs,
    );

    if (result.allowed) {
      return null;
    }

    return jsonResponse(
      429,
      {
        error: { code: 'rate-limited', message: 'Too many requests.' },
      },
      {
        'retry-after': Math.max(
          1,
          Math.ceil((result.resetAt - now().getTime()) / 1000),
        ).toString(),
      },
    );
  }

  async function handleHealth() {
    return jsonResponse(200, {
      status: 'ok',
      storage: config.redis ? 'redis' : 'memory',
      time: now().toISOString(),
    });
  }

  async function handleCreateSession(context: RequestContext) {
    const origin = context.request.headers.get('origin');
    if (!isAuthorizedExtensionOrigin(origin, config)) {
      return jsonResponse(403, {
        error: {
          code: 'unauthorized-extension',
          message: 'Extension origin is not allowlisted.',
        },
      });
    }

    const rateLimited = await requireRateLimit(
      context.request,
      'create',
      CREATE_RATE_LIMIT.limit,
      CREATE_RATE_LIMIT.windowMs,
    );
    if (rateLimited) {
      return rateLimited;
    }

    const extensionId = getExtensionIdFromOrigin(origin);
    if (!extensionId) {
      return jsonResponse(403, {
        error: {
          code: 'unauthorized-extension',
          message: 'Missing extension origin.',
        },
      });
    }

    const body = await requireJsonBody(context.request, (value) =>
      normalizeCreateSessionInput(value, extensionId),
    );
    if (body instanceof Response) {
      return body;
    }

    const created = await flow.createSession(body);
    if ('code' in created) {
      return jsonResponse(403, { error: created });
    }

    return jsonResponse(201, created);
  }

  async function verifyBindingToken(
    context: RequestContext,
    sessionId: string,
  ): Promise<Response | { extensionId: string }> {
    const token = context.request.headers.get('x-picker-session-token');
    if (!token) {
      return jsonResponse(401, {
        error: {
          code: 'unauthorized-extension',
          message: 'Missing session binding token.',
        },
      });
    }

    const binding = verifySignedToken<{
      expiresAt: string;
      extensionId: string;
      sessionId: string;
    }>(token, config.sessionSecret);
    if (!binding || binding.sessionId !== sessionId) {
      return jsonResponse(401, {
        error: {
          code: 'unauthorized-extension',
          message: 'Invalid session binding token.',
        },
      });
    }

    const origin = context.request.headers.get('origin');
    const originExtensionId = getExtensionIdFromOrigin(origin);
    if (origin && originExtensionId !== binding.extensionId) {
      return jsonResponse(403, {
        error: {
          code: 'unauthorized-extension',
          message: 'Session origin mismatch.',
        },
      });
    }

    return { extensionId: binding.extensionId };
  }

  async function handleSessionStatus(
    context: RequestContext,
    sessionId: string,
  ) {
    const auth = await verifyBindingToken(context, sessionId);
    if (auth instanceof Response) {
      return auth;
    }

    const rateLimited = await requireRateLimit(
      context.request,
      `status:${sessionId}`,
      STATUS_RATE_LIMIT.limit,
      STATUS_RATE_LIMIT.windowMs,
    );
    if (rateLimited) {
      return rateLimited;
    }

    const session = await flow.store.get(sessionId);
    if (!session || session.extensionId !== auth.extensionId) {
      return jsonResponse(404, {
        error: { code: 'not-found', message: 'Picker session was not found.' },
      });
    }

    const status = await flow.getSessionStatus(sessionId);
    if (!status) {
      return jsonResponse(404, {
        error: { code: 'not-found', message: 'Picker session was not found.' },
      });
    }

    return jsonResponse(200, status);
  }

  async function handleConsumeSession(
    context: RequestContext,
    sessionId: string,
  ) {
    const auth = await verifyBindingToken(context, sessionId);
    if (auth instanceof Response) {
      return auth;
    }

    const rateLimited = await requireRateLimit(
      context.request,
      `consume:${sessionId}`,
      CONSUME_RATE_LIMIT.limit,
      CONSUME_RATE_LIMIT.windowMs,
    );
    if (rateLimited) {
      return rateLimited;
    }

    const session = await flow.store.get(sessionId);
    if (!session || session.extensionId !== auth.extensionId) {
      return jsonResponse(404, {
        error: { code: 'not-found', message: 'Picker session was not found.' },
      });
    }

    const consumed = await flow.consumeSession(sessionId);
    if (!consumed) {
      return jsonResponse(404, {
        error: { code: 'not-found', message: 'Picker session was not found.' },
      });
    }
    if (!consumed.ok) {
      return jsonResponse(
        consumed.error.code === 'already-consumed' ? 409 : 409,
        {
          error: consumed.error,
        },
      );
    }

    return jsonResponse(200, consumed.value);
  }

  async function handlePublicResolve(context: RequestContext) {
    const origin = context.request.headers.get('origin');
    if (!isAuthorizedExtensionOrigin(origin, config)) {
      return jsonResponse(403, {
        error: {
          code: 'unauthorized-extension',
          message: 'Extension origin is not allowlisted.',
        },
      });
    }

    const rateLimited = await requireRateLimit(
      context.request,
      'resolve-public',
      PUBLIC_RESOLVE_RATE_LIMIT.limit,
      PUBLIC_RESOLVE_RATE_LIMIT.windowMs,
    );
    if (rateLimited) {
      return rateLimited;
    }

    const body = await requireJsonBody(
      context.request,
      normalizePublicResolveInput,
    );
    if (body instanceof Response) {
      return body;
    }
    if (!body) {
      return jsonResponse(400, {
        error: {
          code: 'invalid-request',
          message: 'Expected a Workspace file ID and kind.',
        },
      });
    }

    const result = await resolvePublicWorkspaceFile({
      apiKey: config.googlePublicApiKey,
      fileId: body.fileId,
      kind: body.kind,
      resourceKey: body.resourceKey,
      sourceUrl: body.sourceUrl,
    });

    return jsonResponse(
      result.ok
        ? 200
        : result.error.code === 'api_key_misconfigured'
          ? 500
          : result.error.code === 'bridge-unavailable'
            ? 503
            : result.error.code === 'office_file_too_large'
              ? 413
              : result.error.code === 'download_disabled'
                ? 403
                : result.error.code === 'resource_key_required'
                  ? 400
                  : result.error.code === 'corrupted_office_file'
                    ? 422
                    : 404,
      result,
    );
  }

  async function handlePickerStart(context: RequestContext) {
    const sessionId = context.url.searchParams.get('session');
    if (!sessionId) {
      return createResponse(
        400,
        renderResultPage('Picker start failed', 'Missing session ID.'),
        CALLBACK_HTML_HEADERS,
      );
    }

    const session = await flow.store.get(sessionId);
    if (!session) {
      return createResponse(
        404,
        renderResultPage('Picker start failed', 'Unknown picker session.'),
        CALLBACK_HTML_HEADERS,
      );
    }

    const signedState = await flow.buildStartUrl(sessionId);
    if (!signedState) {
      return createResponse(
        410,
        renderResultPage('Picker start failed', 'Picker session expired.'),
        CALLBACK_HTML_HEADERS,
      );
    }

    return createResponse(302, null, {
      location: buildOauthUrl(config, session, signedState),
    });
  }

  async function handleOauthCallback(context: RequestContext) {
    const error = context.url.searchParams.get('error') ?? undefined;
    const state = context.url.searchParams.get('state') ?? undefined;
    const code = context.url.searchParams.get('code') ?? undefined;
    const pickedFileIds = context.url.searchParams.getAll('picked_file_ids');

    const result = await flow.handleCallback({
      code,
      error,
      pickedFileIds,
      redirectUri: `${config.publicOrigin}/oauth/callback`,
      state,
    });

    if (result.ok) {
      return createResponse(
        200,
        renderResultPage(
          'Picker selection complete',
          `Selected ${result.session.selectedFiles.length} file(s).`,
        ),
        CALLBACK_HTML_HEADERS,
      );
    }

    logger.warn('Picker callback failed.', sanitizeLogMetadata(result.error));
    const title =
      result.error.code === 'cancelled'
        ? 'Picker cancelled'
        : result.error.code === 'expired'
          ? 'Picker expired'
          : 'Picker failed';
    return createResponse(
      result.error.code === 'invalid-state' ? 400 : 200,
      renderResultPage(title, result.error.message),
      CALLBACK_HTML_HEADERS,
    );
  }

  return {
    config,
    async handle(request: Request) {
      const url = new URL(request.url);
      const origin = request.headers.get('origin');
      const extensionId = getExtensionIdFromOrigin(origin);
      const context = { request, url };

      let response: Response;
      try {
        if (request.method === 'OPTIONS') {
          response = createResponse(204, null);
        } else if (request.method === 'GET' && url.pathname === '/api/health') {
          response = await handleHealth();
        } else if (
          request.method === 'POST' &&
          url.pathname === '/api/picker/sessions'
        ) {
          response = await handleCreateSession(context);
        } else if (
          request.method === 'GET' &&
          /^\/api\/picker\/sessions\/[^/]+$/.test(url.pathname)
        ) {
          response = await handleSessionStatus(
            context,
            decodeURIComponent(url.pathname.split('/').pop() ?? ''),
          );
        } else if (
          request.method === 'POST' &&
          /^\/api\/picker\/sessions\/[^/]+\/consume$/.test(url.pathname)
        ) {
          response = await handleConsumeSession(
            context,
            decodeURIComponent(url.pathname.split('/')[4] ?? ''),
          );
        } else if (
          request.method === 'POST' &&
          url.pathname === '/api/public/workspace/resolve'
        ) {
          response = await handlePublicResolve(context);
        } else if (
          request.method === 'GET' &&
          url.pathname === '/picker/start'
        ) {
          response = await handlePickerStart(context);
        } else if (
          request.method === 'GET' &&
          url.pathname === '/oauth/callback'
        ) {
          response = await handleOauthCallback(context);
        } else {
          response = jsonResponse(404, {
            error: { code: 'not-found', message: 'Route not found.' },
          });
        }
      } catch (error) {
        logger.error(
          'Picker bridge request failed.',
          sanitizeLogMetadata(
            error instanceof Error
              ? { name: error.name, message: error.message }
              : error,
          ),
        );
        response = jsonResponse(500, {
          error: { code: 'internal-error', message: 'Internal server error.' },
        });
      }

      return withCors(response, origin, extensionId, config);
    },
  };
}
