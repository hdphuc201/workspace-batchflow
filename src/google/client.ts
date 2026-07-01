import type { Logger } from '../background/types';
import { createRequestId } from '../messaging/contracts';

import type { AuthErrorCode } from '../auth/model';

export const GOOGLE_API_ALLOWED_HOSTS = [
  'www.googleapis.com',
  'drive.googleapis.com',
  'docs.googleapis.com',
  'sheets.googleapis.com',
  'slides.googleapis.com',
] as const;

export const GOOGLE_API_HOST_PERMISSIONS = GOOGLE_API_ALLOWED_HOSTS.map(
  (host) => `https://${host}/*`,
);

const SENSITIVE_QUERY_KEYS = /^(access_token|token|key|apikey|api_key)$/i;

type GoogleApiAllowedHost = (typeof GOOGLE_API_ALLOWED_HOSTS)[number];
type GoogleApiErrorCode =
  | AuthErrorCode
  | 'FILE_NOT_FOUND'
  | 'RATE_LIMITED'
  | 'QUOTA_EXCEEDED'
  | 'NETWORK_ERROR'
  | 'REQUEST_TIMEOUT'
  | 'INVALID_RESPONSE'
  | 'GOOGLE_API_ERROR'
  | 'CANCELLED';

type GoogleApiEndpoint = {
  host: string;
  path: `/${string}`;
  query?: Record<string, string | number | boolean | undefined>;
};

type GoogleApiResponseType = 'json' | 'arrayBuffer' | 'none';

type GoogleApiRequest<TResponseType extends GoogleApiResponseType = 'json'> = {
  endpoint: GoogleApiEndpoint;
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD';
  headers?: Record<string, string>;
  body?: BodyInit | null;
  scopes?: readonly string[];
  responseType?: TResponseType;
  timeoutMs?: number;
  signal?: AbortSignal;
  correlationId?: string;
  idempotent?: boolean;
  maxAttempts?: number;
};

type GoogleApiResponseData<
  TResponseType extends GoogleApiResponseType,
  TData,
> = TResponseType extends 'arrayBuffer'
  ? ArrayBuffer | null
  : TResponseType extends 'none'
    ? null
    : TData | null;

export type GoogleApiResponse<
  TData,
  TResponseType extends GoogleApiResponseType = 'json',
> = {
  correlationId: string;
  data: GoogleApiResponseData<TResponseType, TData>;
  headers: Headers;
  status: number;
};

type GoogleApiClientDependencies = {
  auth?: {
    getAccessToken: (options?: {
      interactive?: boolean;
      invalidateCachedToken?: boolean;
      scopes?: readonly string[];
    }) => Promise<{ token: string }>;
    invalidateToken: (token: string) => Promise<void>;
  };
  apiKey?: string;
  fetchImpl?: typeof fetch;
  logger: Logger;
  random?: () => number;
  wait?: (ms: number, signal?: AbortSignal) => Promise<void>;
};

export class GoogleApiClientError extends Error {
  readonly code: GoogleApiErrorCode;

  readonly correlationId: string;

  readonly status?: number;

  constructor(
    code: GoogleApiErrorCode,
    message: string,
    correlationId: string,
    status?: number,
  ) {
    super(message);
    this.name = 'GoogleApiClientError';
    this.code = code;
    this.correlationId = correlationId;
    this.status = status;
  }
}

function isAllowedHost(host: string): host is GoogleApiAllowedHost {
  return GOOGLE_API_ALLOWED_HOSTS.includes(host as GoogleApiAllowedHost);
}

function buildGoogleApiUrl(endpoint: GoogleApiEndpoint): URL {
  if (!isAllowedHost(endpoint.host)) {
    throw new Error('Google API host is not allowlisted.');
  }

  const url = new URL(`https://${endpoint.host}${endpoint.path}`);
  for (const [key, value] of Object.entries(endpoint.query ?? {})) {
    if (typeof value !== 'undefined') {
      url.searchParams.set(key, String(value));
    }
  }

  return url;
}

function normalizeApiKey(apiKey: string | undefined): string | null {
  const trimmed = apiKey?.trim();
  return trimmed ? trimmed : null;
}

function redactUrl(url: URL): string {
  const clone = new URL(url.toString());

  for (const [key, value] of clone.searchParams.entries()) {
    if (SENSITIVE_QUERY_KEYS.test(key)) {
      clone.searchParams.set(key, '[REDACTED]');
      continue;
    }

    clone.searchParams.set(key, value);
  }

  return clone.toString();
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

function createTimeoutSignal(
  timeoutMs: number,
  externalSignal?: AbortSignal,
): {
  cleanup: () => void;
  didTimeout: () => boolean;
  signal: AbortSignal;
} {
  const controller = new AbortController();
  let timedOut = false;
  const timer = globalThis.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const abortListener = () => {
    controller.abort();
  };

  if (externalSignal?.aborted) {
    controller.abort();
  } else {
    externalSignal?.addEventListener('abort', abortListener);
  }

  return {
    signal: controller.signal,
    didTimeout: () => timedOut,
    cleanup() {
      clearTimeout(timer);
      externalSignal?.removeEventListener('abort', abortListener);
    },
  };
}

function parseRetryAfterMs(header: string | null): number | null {
  if (!header) {
    return null;
  }

  const seconds = Number(header);
  if (Number.isFinite(seconds)) {
    return Math.max(0, seconds * 1000);
  }

  const retryAt = Date.parse(header);
  if (Number.isNaN(retryAt)) {
    return null;
  }

  return Math.max(0, retryAt - Date.now());
}

function getDefaultWait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }

    const timer = globalThis.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);

    const onAbort = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      reject(new DOMException('Aborted', 'AbortError'));
    };

    signal?.addEventListener('abort', onAbort);
  });
}

function createBackoffMs(attempt: number, random: () => number): number {
  const baseDelay = 250 * 2 ** attempt;
  const jitter = Math.floor(baseDelay * 0.2 * random());
  return baseDelay + jitter;
}

async function parseGoogleErrorReason(
  response: Response,
): Promise<{ message: string | null; reasons: string[] }> {
  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.includes('application/json')) {
    return { message: null, reasons: [] };
  }

  try {
    const payload = (await response.clone().json()) as {
      error?: {
        errors?: Array<{ reason?: string }>;
        message?: string;
      };
    };

    return {
      message: payload.error?.message ?? null,
      reasons: (payload.error?.errors ?? [])
        .map((entry) => entry.reason)
        .filter((reason): reason is string => Boolean(reason)),
    };
  } catch {
    return { message: null, reasons: [] };
  }
}

function mapGoogleErrorCode(
  response: Response,
  reasons: readonly string[],
): GoogleApiErrorCode {
  if (response.status === 401) {
    return 'TOKEN_EXPIRED';
  }

  if (response.status === 403) {
    if (reasons.some((reason) => /insufficient/i.test(reason))) {
      return 'INSUFFICIENT_SCOPE';
    }

    return 'GOOGLE_API_ERROR';
  }

  if (response.status === 404) {
    return 'FILE_NOT_FOUND';
  }

  if (response.status === 429) {
    if (reasons.some((reason) => /quota/i.test(reason))) {
      return 'QUOTA_EXCEEDED';
    }

    return 'RATE_LIMITED';
  }

  if (response.status >= 500) {
    return 'GOOGLE_API_ERROR';
  }

  return 'GOOGLE_API_ERROR';
}

function isIdempotentRequest(
  request: GoogleApiRequest<GoogleApiResponseType>,
): boolean {
  if (typeof request.idempotent === 'boolean') {
    return request.idempotent;
  }

  return ['GET', 'HEAD'].includes(request.method ?? 'GET');
}

export function createGoogleApiClient(
  dependencies: GoogleApiClientDependencies,
) {
  const fetchImpl = dependencies.fetchImpl ?? fetch;
  const wait = dependencies.wait ?? getDefaultWait;
  const random = dependencies.random ?? Math.random;
  const apiKey = normalizeApiKey(dependencies.apiKey);
  const auth = dependencies.auth;

  return {
    async request<TData, TResponseType extends GoogleApiResponseType = 'json'>(
      request: GoogleApiRequest<TResponseType>,
    ): Promise<GoogleApiResponse<TData, TResponseType>> {
      const correlationId = request.correlationId ?? createRequestId();
      const url = buildGoogleApiUrl(request.endpoint);
      const redactedUrl = redactUrl(url);
      const method = request.method ?? 'GET';
      const idempotent = isIdempotentRequest(request);
      const maxAttempts = request.maxAttempts ?? (idempotent ? 3 : 1);

      for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
        try {
          const token = auth
            ? (
                await auth.getAccessToken({
                  interactive: false,
                  invalidateCachedToken: attempt > 0,
                  scopes: request.scopes,
                })
              ).token
            : null;

          const timeout = createTimeoutSignal(
            request.timeoutMs ?? 15000,
            request.signal,
          );

          try {
            if (!token && !apiKey) {
              throw new GoogleApiClientError(
                'AUTH_REQUIRED',
                'Google API client is not configured.',
                correlationId,
              );
            }

            if (apiKey) {
              url.searchParams.set('key', apiKey);
            }

            const response = await fetchImpl(url.toString(), {
              method,
              headers: {
                ...request.headers,
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
              },
              body: request.body ?? undefined,
              signal: timeout.signal,
            });

            const retryAfterMs = parseRetryAfterMs(
              response.headers.get('retry-after'),
            );

            if (response.status === 401 && token) {
              await auth?.invalidateToken(token);

              if (attempt + 1 < maxAttempts) {
                await wait(
                  retryAfterMs ?? createBackoffMs(attempt, random),
                  request.signal,
                );
                continue;
              }

              throw new GoogleApiClientError(
                'TOKEN_EXPIRED',
                'Google access token expired.',
                correlationId,
                response.status,
              );
            }

            if (!response.ok) {
              const { message, reasons } =
                await parseGoogleErrorReason(response);
              const code = mapGoogleErrorCode(response, reasons);

              if (
                idempotent &&
                attempt + 1 < maxAttempts &&
                (response.status === 429 || response.status >= 500)
              ) {
                dependencies.logger.warn(
                  'Google API request retry scheduled.',
                  {
                    correlationId,
                    method,
                    status: response.status,
                    url: redactedUrl,
                  },
                );
                await wait(
                  retryAfterMs ?? createBackoffMs(attempt, random),
                  request.signal,
                );
                continue;
              }

              throw new GoogleApiClientError(
                code,
                message ??
                  `Google API request failed with status ${response.status}.`,
                correlationId,
                response.status,
              );
            }

            let data: TData | ArrayBuffer | null = null;

            if (
              request.responseType === 'arrayBuffer' &&
              response.status !== 204 &&
              response.status !== 205
            ) {
              data = await response.arrayBuffer();
            } else if (
              request.responseType !== 'none' &&
              response.status !== 204 &&
              response.status !== 205
            ) {
              const text = await response.text();
              if (text.length > 0) {
                try {
                  data = JSON.parse(text) as TData;
                } catch {
                  throw new GoogleApiClientError(
                    'INVALID_RESPONSE',
                    'Google API returned invalid JSON.',
                    correlationId,
                    response.status,
                  );
                }
              }
            }

            return {
              correlationId,
              data: data as GoogleApiResponseData<TResponseType, TData>,
              headers: response.headers,
              status: response.status,
            };
          } finally {
            timeout.cleanup();
          }
        } catch (error) {
          if (error instanceof GoogleApiClientError) {
            dependencies.logger.warn('Google API request failed.', {
              code: error.code,
              correlationId,
              method,
              status: error.status ?? null,
              url: redactedUrl,
            });
            throw error;
          }

          if (isAbortError(error)) {
            const code = request.signal?.aborted
              ? 'CANCELLED'
              : 'REQUEST_TIMEOUT';
            throw new GoogleApiClientError(
              code,
              code === 'CANCELLED'
                ? 'Google API request was cancelled.'
                : 'Google API request timed out.',
              correlationId,
            );
          }

          if (error instanceof TypeError) {
            if (idempotent && attempt + 1 < maxAttempts) {
              dependencies.logger.warn('Google API request retry scheduled.', {
                correlationId,
                method,
                status: null,
                url: redactedUrl,
              });
              await wait(createBackoffMs(attempt, random), request.signal);
              continue;
            }

            throw new GoogleApiClientError(
              'NETWORK_ERROR',
              'Network error while calling Google API.',
              correlationId,
            );
          }

          throw error;
        }
      }

      throw new GoogleApiClientError(
        'GOOGLE_API_ERROR',
        'Google API request failed.',
        correlationId,
      );
    },
  };
}
