import { afterEach, describe, expect, it, vi } from 'vitest';

import { createPickerBridgeApp } from './app';
import {
  createMemoryRateLimiter,
  createMemoryPickerSessionStore,
} from './store';

const BASE_ENV = {
  NODE_ENV: 'test',
  PICKER_ALLOWED_EXTENSION_IDS: 'ext-123,ext-456',
  PICKER_PUBLIC_ORIGIN: 'https://picker.example.com',
  PICKER_SESSION_SECRET: 'session-secret-123',
  PICKER_WEB_OAUTH_CLIENT_ID: 'picker-client.apps.googleusercontent.com',
  PICKER_WEB_OAUTH_CLIENT_SECRET: 'picker-secret-123',
};

function createLoggerSpy() {
  return {
    debug: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
  };
}

function createFetchMock() {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url === 'https://oauth2.googleapis.com/token') {
      return new Response(
        JSON.stringify({
          access_token: 'bridge-access-token',
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }

    if (url.includes('/drive/v3/files/file-1')) {
      return new Response(
        JSON.stringify({
          id: 'file-1',
          mimeType: 'application/vnd.google-apps.document',
          name: 'Doc 1',
          resourceKey: 'rk1',
          webViewLink: 'https://docs.google.com/document/d/file-1/edit',
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }

    if (url.includes('/drive/v3/files/file-2')) {
      return new Response(
        JSON.stringify({
          id: 'file-2',
          mimeType: 'application/vnd.google-apps.spreadsheet',
          name: 'Sheet 2',
          webViewLink: 'https://docs.google.com/spreadsheets/d/file-2/edit',
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }

    return new Response(
      JSON.stringify({
        id: 'file-3',
        mimeType: 'application/pdf',
        name: 'Ignored PDF',
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  });
}

async function createSession(app: ReturnType<typeof createPickerBridgeApp>) {
  const response = await app.handle(
    new Request('https://picker.example.com/api/picker/sessions', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'chrome-extension://ext-123',
      },
      body: JSON.stringify({}),
    }),
  );
  return response.json() as Promise<{
    bindingToken: string;
    sessionId: string;
    startUrl: string;
  }>;
}

describe('picker bridge app routes', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns a redacted health response', async () => {
    const app = createPickerBridgeApp({
      env: BASE_ENV,
    });

    const response = await app.handle(
      new Request('https://picker.example.com/api/health'),
    );
    const payload = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(payload.status).toBe('ok');
    expect(JSON.stringify(payload)).not.toContain('picker-secret-123');
  });

  it('rejects invalid callers and non-json bodies', async () => {
    const app = createPickerBridgeApp({
      env: BASE_ENV,
    });

    const invalidCaller = await app.handle(
      new Request('https://picker.example.com/api/picker/sessions', {
        method: 'POST',
        headers: {
          origin: 'https://not-extension.example.com',
        },
        body: '{}',
      }),
    );
    expect(invalidCaller.status).toBe(403);

    const invalidBody = await app.handle(
      new Request('https://picker.example.com/api/picker/sessions', {
        method: 'POST',
        headers: {
          origin: 'chrome-extension://ext-123',
          'content-type': 'text/plain',
        },
        body: '{}',
      }),
    );
    expect(invalidBody.status).toBe(415);
  });

  it('resolves public Workspace files without exposing the server API key', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      expect(url).toContain(
        'https://docs.googleapis.com/v1/documents/doc-public',
      );
      expect(url).toContain('key=public-api-key-123');

      return new Response(
        JSON.stringify({
          documentId: 'doc-public',
          title: 'Public Doc',
          tabs: [
            {
              tabId: 'tab-1',
              title: 'Overview',
              childTabs: [],
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const app = createPickerBridgeApp({
      env: {
        ...BASE_ENV,
        GOOGLE_PUBLIC_API_KEY: 'public-api-key-123',
      },
    });

    const response = await app.handle(
      new Request('https://picker.example.com/api/public/workspace/resolve', {
        method: 'POST',
        headers: {
          origin: 'chrome-extension://ext-123',
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          fileId: 'doc-public',
          kind: 'google-docs',
          sourceUrl: 'https://docs.google.com/document/d/doc-public/edit',
        }),
      }),
    );

    expect(response.status).toBe(200);
    const payload = await response.json();
    expect(payload).toMatchObject({
      ok: true,
      resolution: {
        status: 'public-file',
      },
      file: {
        fileId: 'doc-public',
        kind: 'google-docs',
      },
    });
    expect(JSON.stringify(payload)).not.toContain('public-api-key-123');
  });

  it('classifies Office-format public resolver failures distinctly', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('sheets.googleapis.com')) {
        return new Response(
          JSON.stringify({
            error: {
              message:
                'This operation is not supported for this spreadsheet because it is an Excel .xlsx file.',
            },
          }),
          { status: 403, headers: { 'content-type': 'application/json' } },
        );
      }
      if (url.includes('alt=media')) {
        return new Response('not-a-zip', { status: 200 });
      }

      return new Response(
        JSON.stringify({
          capabilities: { canDownload: true },
          id: 'sheet-office',
          mimeType:
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          name: 'Workbook.xlsx',
          size: '1024',
          webViewLink: 'https://drive.google.com/file/d/sheet-office/view',
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const app = createPickerBridgeApp({
      env: {
        ...BASE_ENV,
        GOOGLE_PUBLIC_API_KEY: 'public-api-key-123',
      },
    });

    const response = await app.handle(
      new Request('https://picker.example.com/api/public/workspace/resolve', {
        method: 'POST',
        headers: {
          origin: 'chrome-extension://ext-123',
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          fileId: 'sheet-office',
          kind: 'google-sheets',
          resourceKey: 'rk-office-1',
          sourceUrl: 'https://docs.google.com/spreadsheets/d/sheet-office/edit',
        }),
      }),
    );

    expect(response.status).toBe(422);
    await expect(response.json()).resolves.toMatchObject({
      ok: false,
      error: {
        code: 'corrupted_office_file',
      },
    });
  });

  it('builds a valid start redirect and completes callback/status/consume flow', async () => {
    const fetchImpl = createFetchMock();
    const app = createPickerBridgeApp({
      env: BASE_ENV,
      fetchImpl: fetchImpl as typeof fetch,
      store: createMemoryPickerSessionStore(() =>
        Date.parse('2026-06-25T07:00:00.000Z'),
      ),
    });

    const created = await createSession(app);
    const start = await app.handle(new Request(created.startUrl));
    expect(start.status).toBe(302);

    const redirect = start.headers.get('location');
    expect(redirect).toBeTruthy();
    const redirectUrl = new URL(redirect ?? 'https://invalid.test');
    expect(redirectUrl.searchParams.get('response_type')).toBe('code');
    expect(redirectUrl.searchParams.get('scope')).toBe(
      'https://www.googleapis.com/auth/drive.file',
    );
    expect(redirectUrl.searchParams.get('trigger_onepick')).toBe('true');
    expect(redirectUrl.searchParams.get('allow_multiple')).toBe('true');
    expect(redirectUrl.searchParams.get('mimetypes')).toContain(
      'application/vnd.google-apps.document',
    );

    const state = redirectUrl.searchParams.get('state');
    expect(state).toBeTruthy();

    const pending = await app.handle(
      new Request(
        `https://picker.example.com/api/picker/sessions/${created.sessionId}`,
        {
          headers: {
            origin: 'chrome-extension://ext-123',
            'x-picker-session-token': created.bindingToken,
          },
        },
      ),
    );
    const pendingPayload = (await pending.json()) as Record<string, unknown>;
    expect(pendingPayload.status).toBe('awaiting-selection');

    const callback = await app.handle(
      new Request(
        `https://picker.example.com/oauth/callback?state=${encodeURIComponent(
          state ?? '',
        )}&code=auth-code-1&picked_file_ids=file-1,file-1&picked_file_ids=file-2&picked_file_ids=file-3`,
      ),
    );
    const callbackText = await callback.text();
    expect(callback.status).toBe(200);
    expect(callbackText).toContain('Selected 2 file(s).');
    expect(callbackText).not.toContain('auth-code-1');
    expect(callbackText).not.toContain('bridge-access-token');

    const complete = await app.handle(
      new Request(
        `https://picker.example.com/api/picker/sessions/${created.sessionId}`,
        {
          headers: {
            origin: 'chrome-extension://ext-123',
            'x-picker-session-token': created.bindingToken,
          },
        },
      ),
    );
    const completePayload = (await complete.json()) as Record<string, unknown>;
    expect(completePayload.status).toBe('selected');
    expect(completePayload).not.toHaveProperty('files');

    const consume = await app.handle(
      new Request(
        `https://picker.example.com/api/picker/sessions/${created.sessionId}/consume`,
        {
          method: 'POST',
          headers: {
            origin: 'chrome-extension://ext-123',
            'content-type': 'application/json',
            'x-picker-session-token': created.bindingToken,
          },
          body: JSON.stringify({}),
        },
      ),
    );
    const consumedPayload = (await consume.json()) as {
      files: Array<{ fileId: string; kind: string }>;
      mode: string;
    };
    expect(consume.status).toBe(200);
    expect(consumedPayload.mode).toBe('extension-file-ids');
    expect(consumedPayload.files).toMatchObject([
      { fileId: 'file-1', kind: 'google-docs' },
      { fileId: 'file-2', kind: 'google-sheets' },
    ]);

    const replay = await app.handle(
      new Request(
        `https://picker.example.com/api/picker/sessions/${created.sessionId}/consume`,
        {
          method: 'POST',
          headers: {
            origin: 'chrome-extension://ext-123',
            'content-type': 'application/json',
            'x-picker-session-token': created.bindingToken,
          },
          body: JSON.stringify({}),
        },
      ),
    );
    expect(replay.status).toBe(409);
  });

  it('rejects invalid state, handles cancel and oauth error, and redacts logs', async () => {
    const logger = createLoggerSpy();
    const app = createPickerBridgeApp({
      env: BASE_ENV,
      fetchImpl: createFetchMock() as typeof fetch,
      logger,
    });
    const created = await createSession(app);
    const start = await app.handle(new Request(created.startUrl));
    const state = new URL(start.headers.get('location') ?? '').searchParams.get(
      'state',
    );

    const invalidState = await app.handle(
      new Request(
        'https://picker.example.com/oauth/callback?state=bad-state&code=auth-code-1&picked_file_ids=file-1',
      ),
    );
    expect(invalidState.status).toBe(400);

    const cancelled = await app.handle(
      new Request(
        `https://picker.example.com/oauth/callback?state=${encodeURIComponent(
          state ?? '',
        )}&error=access_denied`,
      ),
    );
    expect(await cancelled.text()).toContain('Picker cancelled');

    const createdAgain = await createSession(app);
    const startAgain = await app.handle(new Request(createdAgain.startUrl));
    const stateAgain = new URL(
      startAgain.headers.get('location') ?? '',
    ).searchParams.get('state');
    const oauthError = await app.handle(
      new Request(
        `https://picker.example.com/oauth/callback?state=${encodeURIComponent(
          stateAgain ?? '',
        )}&error=server_error`,
      ),
    );
    expect(await oauthError.text()).toContain('Picker failed');
    const loggedMetadata = JSON.stringify(logger.warn.mock.calls);
    expect(loggedMetadata).not.toContain('auth-code-1');
    expect(loggedMetadata).not.toContain('picker-secret-123');
  });

  it('enforces binding token and exact CORS instead of wildcards', async () => {
    const app = createPickerBridgeApp({
      env: BASE_ENV,
    });
    const created = await createSession(app);
    const denied = await app.handle(
      new Request(
        `https://picker.example.com/api/picker/sessions/${created.sessionId}`,
        {
          headers: {
            origin: 'chrome-extension://ext-123',
          },
        },
      ),
    );
    expect(denied.status).toBe(401);

    const allowed = await app.handle(
      new Request('https://picker.example.com/api/picker/sessions', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: 'chrome-extension://ext-123',
        },
        body: JSON.stringify({}),
      }),
    );
    expect(allowed.headers.get('access-control-allow-origin')).toBe(
      'chrome-extension://ext-123',
    );
    expect(allowed.headers.get('access-control-allow-origin')).not.toBe('*');
  });

  it('rate limits requests and allows only one successful concurrent consume', async () => {
    const fetchImpl = createFetchMock();
    const app = createPickerBridgeApp({
      env: BASE_ENV,
      fetchImpl: fetchImpl as typeof fetch,
      store: createMemoryPickerSessionStore(() =>
        Date.parse('2026-06-25T07:00:00.000Z'),
      ),
      rateLimiter: createMemoryRateLimiter(() =>
        Date.parse('2026-06-25T07:00:00.000Z'),
      ),
    });
    const created = await createSession(app);
    const start = await app.handle(new Request(created.startUrl));
    const state = new URL(start.headers.get('location') ?? '').searchParams.get(
      'state',
    );
    await app.handle(
      new Request(
        `https://picker.example.com/oauth/callback?state=${encodeURIComponent(
          state ?? '',
        )}&code=auth-code-1&picked_file_ids=file-1`,
      ),
    );

    const makeConsume = () =>
      app.handle(
        new Request(
          `https://picker.example.com/api/picker/sessions/${created.sessionId}/consume`,
          {
            method: 'POST',
            headers: {
              origin: 'chrome-extension://ext-123',
              'content-type': 'application/json',
              'x-picker-session-token': created.bindingToken,
            },
            body: JSON.stringify({}),
          },
        ),
      );

    const [first, second] = await Promise.all([makeConsume(), makeConsume()]);
    expect([first.status, second.status].sort()).toEqual([200, 409]);
  });

  it('returns 429 when the rate limiter rejects a create request', async () => {
    const app = createPickerBridgeApp({
      env: BASE_ENV,
      rateLimiter: {
        check: vi.fn(async () => ({
          allowed: false,
          limit: 1,
          remaining: 0,
          resetAt: Date.parse('2026-06-25T07:01:00.000Z'),
        })),
      },
    });

    const response = await app.handle(
      new Request('https://picker.example.com/api/picker/sessions', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: 'chrome-extension://ext-123',
        },
        body: JSON.stringify({}),
      }),
    );

    expect(response.status).toBe(429);
  });
});
