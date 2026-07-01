import { describe, expect, it, vi } from 'vitest';

import type { Logger } from '../background/types';

import { GOOGLE_API_ALLOWED_HOSTS, createGoogleApiClient } from './client';

function createLoggerSpy(): Logger {
  return {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  };
}

function createFetchResponse(
  body: BodyInit | null,
  init: ResponseInit = {},
): Promise<Response> {
  return Promise.resolve(new Response(body, init));
}

function createAbortableFetch() {
  return vi.fn(
    (_input: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        if (init?.signal?.aborted) {
          reject(new DOMException('Aborted', 'AbortError'));
          return;
        }

        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('Aborted', 'AbortError'));
        });
      }),
  );
}

describe('google api client', () => {
  it('returns JSON responses', async () => {
    const client = createGoogleApiClient({
      auth: {
        getAccessToken: vi.fn(async () => ({ token: 'token-1' })),
        invalidateToken: vi.fn(async () => undefined),
      },
      fetchImpl: vi.fn(async () =>
        createFetchResponse(JSON.stringify({ ok: true }), {
          headers: { 'content-type': 'application/json' },
          status: 200,
        }),
      ) as typeof fetch,
      logger: createLoggerSpy(),
    });

    await expect(
      client.request<{ ok: boolean }>({
        endpoint: {
          host: 'www.googleapis.com',
          path: '/drive/v3/files',
        },
      }),
    ).resolves.toMatchObject({
      data: { ok: true },
      status: 200,
    });
  });

  it('returns binary responses', async () => {
    const binary = new Uint8Array([1, 2, 3]).buffer;
    const client = createGoogleApiClient({
      auth: {
        getAccessToken: vi.fn(async () => ({ token: 'token-1' })),
        invalidateToken: vi.fn(async () => undefined),
      },
      fetchImpl: vi.fn(async () =>
        createFetchResponse(binary, {
          status: 200,
        }),
      ) as typeof fetch,
      logger: createLoggerSpy(),
    });

    const response = await client.request<never, 'arrayBuffer'>({
      endpoint: {
        host: 'www.googleapis.com',
        path: '/drive/v3/files/file-1/export',
      },
      responseType: 'arrayBuffer',
    });

    expect(new Uint8Array(response.data ?? new ArrayBuffer(0))).toEqual(
      new Uint8Array([1, 2, 3]),
    );
  });

  it('returns null for empty responses', async () => {
    const client = createGoogleApiClient({
      auth: {
        getAccessToken: vi.fn(async () => ({ token: 'token-1' })),
        invalidateToken: vi.fn(async () => undefined),
      },
      fetchImpl: vi.fn(async () =>
        createFetchResponse(null, {
          status: 204,
        }),
      ) as typeof fetch,
      logger: createLoggerSpy(),
    });

    await expect(
      client.request({
        endpoint: {
          host: 'www.googleapis.com',
          path: '/drive/v3/files/file-1',
        },
      }),
    ).resolves.toMatchObject({
      data: null,
      status: 204,
    });
  });

  it('times out requests', async () => {
    const fetchImpl = createAbortableFetch();

    const client = createGoogleApiClient({
      auth: {
        getAccessToken: vi.fn(async () => ({ token: 'token-1' })),
        invalidateToken: vi.fn(async () => undefined),
      },
      fetchImpl: fetchImpl as typeof fetch,
      logger: createLoggerSpy(),
    });

    const request = client.request({
      endpoint: {
        host: 'www.googleapis.com',
        path: '/drive/v3/files',
      },
      timeoutMs: 10,
    });

    await expect(request).rejects.toMatchObject({
      code: 'REQUEST_TIMEOUT',
    });
  });

  it('supports external cancellation', async () => {
    const controller = new AbortController();
    const fetchImpl = createAbortableFetch();
    const client = createGoogleApiClient({
      auth: {
        getAccessToken: vi.fn(async () => ({ token: 'token-1' })),
        invalidateToken: vi.fn(async () => undefined),
      },
      fetchImpl: fetchImpl as typeof fetch,
      logger: createLoggerSpy(),
    });

    const request = client.request({
      endpoint: {
        host: 'www.googleapis.com',
        path: '/drive/v3/files',
      },
      signal: controller.signal,
    });

    controller.abort();

    await expect(request).rejects.toMatchObject({
      code: 'CANCELLED',
    });
  });

  it('refreshes once after a 401 and retries successfully', async () => {
    const auth = {
      getAccessToken: vi
        .fn()
        .mockResolvedValueOnce({ token: 'stale-token' })
        .mockResolvedValueOnce({ token: 'fresh-token' }),
      invalidateToken: vi.fn(async () => undefined),
    };
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { message: 'Expired' } }), {
          headers: { 'content-type': 'application/json' },
          status: 401,
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true }), {
          headers: { 'content-type': 'application/json' },
          status: 200,
        }),
      );

    const client = createGoogleApiClient({
      auth,
      fetchImpl: fetchImpl as typeof fetch,
      logger: createLoggerSpy(),
      wait: vi.fn(async () => undefined),
    });

    const response = await client.request<{ ok: boolean }>({
      endpoint: {
        host: 'www.googleapis.com',
        path: '/drive/v3/files',
      },
      maxAttempts: 2,
    });

    expect(response.data).toEqual({ ok: true });
    expect(auth.invalidateToken).toHaveBeenCalledWith('stale-token');
    expect(auth.getAccessToken).toHaveBeenNthCalledWith(2, {
      interactive: false,
      invalidateCachedToken: true,
    });
  });

  it('stops after repeated 401 responses', async () => {
    const client = createGoogleApiClient({
      auth: {
        getAccessToken: vi.fn(async () => ({ token: 'token-1' })),
        invalidateToken: vi.fn(async () => undefined),
      },
      fetchImpl: vi.fn(
        async () =>
          new Response(JSON.stringify({ error: { message: 'Expired' } }), {
            headers: { 'content-type': 'application/json' },
            status: 401,
          }),
      ) as typeof fetch,
      logger: createLoggerSpy(),
      wait: vi.fn(async () => undefined),
    });

    await expect(
      client.request({
        endpoint: {
          host: 'www.googleapis.com',
          path: '/drive/v3/files',
        },
        maxAttempts: 1,
      }),
    ).rejects.toMatchObject({
      code: 'TOKEN_EXPIRED',
    });
  });

  it('maps insufficient-scope 403 responses', async () => {
    const client = createGoogleApiClient({
      auth: {
        getAccessToken: vi.fn(async () => ({ token: 'token-1' })),
        invalidateToken: vi.fn(async () => undefined),
      },
      fetchImpl: vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              error: {
                message: 'Insufficient Permission',
                errors: [{ reason: 'insufficientPermissions' }],
              },
            }),
            {
              headers: { 'content-type': 'application/json' },
              status: 403,
            },
          ),
      ) as typeof fetch,
      logger: createLoggerSpy(),
    });

    await expect(
      client.request({
        endpoint: {
          host: 'www.googleapis.com',
          path: '/drive/v3/files',
        },
      }),
    ).rejects.toMatchObject({
      code: 'INSUFFICIENT_SCOPE',
    });
  });

  it('maps not found responses', async () => {
    const client = createGoogleApiClient({
      auth: {
        getAccessToken: vi.fn(async () => ({ token: 'token-1' })),
        invalidateToken: vi.fn(async () => undefined),
      },
      fetchImpl: vi.fn(
        async () => new Response(null, { status: 404 }),
      ) as typeof fetch,
      logger: createLoggerSpy(),
    });

    await expect(
      client.request({
        endpoint: {
          host: 'www.googleapis.com',
          path: '/drive/v3/files/file-1',
        },
      }),
    ).rejects.toMatchObject({
      code: 'FILE_NOT_FOUND',
    });
  });

  it('retries idempotent rate-limited requests using Retry-After', async () => {
    const wait = vi.fn(async () => undefined);
    const client = createGoogleApiClient({
      auth: {
        getAccessToken: vi.fn(async () => ({ token: 'token-1' })),
        invalidateToken: vi.fn(async () => undefined),
      },
      fetchImpl: vi
        .fn()
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              error: {
                message: 'Rate limit',
                errors: [{ reason: 'rateLimitExceeded' }],
              },
            }),
            {
              headers: {
                'content-type': 'application/json',
                'retry-after': '2',
              },
              status: 429,
            },
          ),
        )
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ ok: true }), {
            headers: { 'content-type': 'application/json' },
            status: 200,
          }),
        ) as typeof fetch,
      logger: createLoggerSpy(),
      wait,
    });

    const response = await client.request<{ ok: boolean }>({
      endpoint: {
        host: 'www.googleapis.com',
        path: '/drive/v3/files',
      },
      maxAttempts: 2,
    });

    expect(response.data).toEqual({ ok: true });
    expect(wait).toHaveBeenCalledWith(2000, undefined);
  });

  it('retries idempotent 500 responses', async () => {
    const wait = vi.fn(async () => undefined);
    const client = createGoogleApiClient({
      auth: {
        getAccessToken: vi.fn(async () => ({ token: 'token-1' })),
        invalidateToken: vi.fn(async () => undefined),
      },
      fetchImpl: vi
        .fn()
        .mockResolvedValueOnce(new Response(null, { status: 500 }))
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ ok: true }), {
            headers: { 'content-type': 'application/json' },
            status: 200,
          }),
        ) as typeof fetch,
      logger: createLoggerSpy(),
      wait,
      random: () => 0,
    });

    await expect(
      client.request<{ ok: boolean }>({
        endpoint: {
          host: 'www.googleapis.com',
          path: '/drive/v3/files',
        },
        maxAttempts: 2,
      }),
    ).resolves.toMatchObject({
      data: { ok: true },
    });
    expect(wait).toHaveBeenCalledWith(250, undefined);
  });

  it('does not retry non-idempotent requests unsafely', async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 500 }));
    const client = createGoogleApiClient({
      auth: {
        getAccessToken: vi.fn(async () => ({ token: 'token-1' })),
        invalidateToken: vi.fn(async () => undefined),
      },
      fetchImpl: fetchImpl as typeof fetch,
      logger: createLoggerSpy(),
      wait: vi.fn(async () => undefined),
    });

    await expect(
      client.request({
        endpoint: {
          host: 'www.googleapis.com',
          path: '/drive/v3/files',
        },
        method: 'POST',
      }),
    ).rejects.toMatchObject({
      code: 'GOOGLE_API_ERROR',
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('maps network failures', async () => {
    const client = createGoogleApiClient({
      auth: {
        getAccessToken: vi.fn(async () => ({ token: 'token-1' })),
        invalidateToken: vi.fn(async () => undefined),
      },
      fetchImpl: vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      }) as typeof fetch,
      logger: createLoggerSpy(),
      wait: vi.fn(async () => undefined),
    });

    await expect(
      client.request({
        endpoint: {
          host: 'www.googleapis.com',
          path: '/drive/v3/files',
        },
        maxAttempts: 1,
      }),
    ).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
    });
  });

  it('rejects malformed JSON responses', async () => {
    const client = createGoogleApiClient({
      auth: {
        getAccessToken: vi.fn(async () => ({ token: 'token-1' })),
        invalidateToken: vi.fn(async () => undefined),
      },
      fetchImpl: vi.fn(
        async () =>
          new Response('{bad json', {
            headers: { 'content-type': 'application/json' },
            status: 200,
          }),
      ) as typeof fetch,
      logger: createLoggerSpy(),
    });

    await expect(
      client.request({
        endpoint: {
          host: 'www.googleapis.com',
          path: '/drive/v3/files',
        },
      }),
    ).rejects.toMatchObject({
      code: 'INVALID_RESPONSE',
    });
  });

  it('redacts sensitive query params in logs', async () => {
    const logger = createLoggerSpy();
    const client = createGoogleApiClient({
      auth: {
        getAccessToken: vi.fn(async () => ({ token: 'token-1' })),
        invalidateToken: vi.fn(async () => undefined),
      },
      fetchImpl: vi.fn(
        async () => new Response(null, { status: 500 }),
      ) as typeof fetch,
      logger,
      wait: vi.fn(async () => undefined),
      random: () => 0,
    });

    await expect(
      client.request({
        endpoint: {
          host: 'www.googleapis.com',
          path: '/drive/v3/files',
          query: {
            access_token: 'secret',
            q: 'name contains test',
          },
        },
        maxAttempts: 1,
      }),
    ).rejects.toMatchObject({
      code: 'GOOGLE_API_ERROR',
    });

    expect(logger.warn).toHaveBeenCalledWith(
      'Google API request failed.',
      expect.objectContaining({
        url: expect.stringContaining('access_token=%5BREDACTED%5D'),
      }),
    );
    expect(
      JSON.stringify(
        (logger.warn as unknown as ReturnType<typeof vi.fn>).mock.calls,
      ),
    ).not.toContain('token-1');
  });

  it('rejects non-allowlisted hosts', async () => {
    const client = createGoogleApiClient({
      auth: {
        getAccessToken: vi.fn(async () => ({ token: 'token-1' })),
        invalidateToken: vi.fn(async () => undefined),
      },
      fetchImpl: vi.fn() as typeof fetch,
      logger: createLoggerSpy(),
    });

    await expect(
      client.request({
        endpoint: {
          host: 'evil.example',
          path: '/steal',
        },
      }),
    ).rejects.toThrow('Google API host is not allowlisted.');
  });

  it('keeps the allowlist scoped to Google API hosts only', () => {
    expect(GOOGLE_API_ALLOWED_HOSTS).toEqual([
      'www.googleapis.com',
      'drive.googleapis.com',
      'docs.googleapis.com',
      'sheets.googleapis.com',
      'slides.googleapis.com',
    ]);
  });

  it('supports API-key requests without an auth token', async () => {
    const client = createGoogleApiClient({
      apiKey: 'public-api-key-123',
      fetchImpl: vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(String(input));
        expect(url.searchParams.get('key')).toBe('public-api-key-123');
        return new Response(JSON.stringify({ ok: true }), {
          headers: { 'content-type': 'application/json' },
          status: 200,
        });
      }) as typeof fetch,
      logger: createLoggerSpy(),
    });

    await expect(
      client.request<{ ok: boolean }>({
        endpoint: {
          host: 'docs.googleapis.com',
          path: '/v1/documents/doc-1',
        },
        responseType: 'json',
      }),
    ).resolves.toMatchObject({
      data: { ok: true },
    });
  });
});
