import { describe, expect, it, vi } from 'vitest';

import {
  sendAuthStatus,
  sendCollectorScanTabs,
  sendCorePing,
  sendPickerSelectFiles,
} from './client';
import type {
  AuthStatusSuccessResponse,
  CollectorScanTabsSuccessResponse,
  RuntimeMessageSuccessResponse,
} from './contracts';

describe('messaging client', () => {
  it('returns a successful request and response', async () => {
    const runtime = {
      sendMessage: vi.fn((message: unknown) => {
        const request = message as { requestId: string };
        const response: RuntimeMessageSuccessResponse = {
          requestId: request.requestId,
          ok: true,
          type: 'core/ping',
          payload: {
            status: 'ok',
            version: '0.0.0',
          },
        };

        return Promise.resolve(response);
      }),
    };

    await expect(
      sendCorePing(runtime, { requestId: 'request-1', timeoutMs: 50 }),
    ).resolves.toEqual({
      requestId: 'request-1',
      ok: true,
      type: 'core/ping',
      payload: {
        status: 'ok',
        version: '0.0.0',
      },
    });
  });

  it('rejects invalid response payloads', async () => {
    const runtime = {
      sendMessage: vi.fn(() =>
        Promise.resolve({
          ok: true,
          type: 'core/ping',
          payload: {
            status: 'ok',
            version: '0.0.0',
          },
        }),
      ),
    };

    await expect(
      sendCorePing(runtime, { requestId: 'request-2', timeoutMs: 50 }),
    ).rejects.toMatchObject({
      code: 'INVALID_PAYLOAD',
      message: 'Invalid runtime message response.',
    });
  });

  it('rejects mismatched request IDs', async () => {
    const runtime = {
      sendMessage: vi.fn(() =>
        Promise.resolve({
          requestId: 'different-request',
          ok: true,
          type: 'core/ping',
          payload: {
            status: 'ok',
            version: '0.0.0',
          },
        }),
      ),
    };

    await expect(
      sendCorePing(runtime, { requestId: 'request-3', timeoutMs: 50 }),
    ).rejects.toMatchObject({
      code: 'INVALID_PAYLOAD',
      message: 'Runtime message response request ID mismatch.',
    });
  });

  it('rejects timed out requests', async () => {
    vi.useFakeTimers();

    const runtime = {
      sendMessage: vi.fn(
        () => new Promise(() => undefined) as Promise<unknown>,
      ),
    };

    const request = sendCorePing(runtime, {
      requestId: 'request-4',
      timeoutMs: 10,
    });
    const expectation = expect(request).rejects.toMatchObject({
      code: 'TIMEOUT',
      message: 'Runtime message timed out.',
    });

    await vi.advanceTimersByTimeAsync(11);
    await expectation;

    vi.useRealTimers();
  });

  it('rejects serialized error responses', async () => {
    const runtime = {
      sendMessage: vi.fn((message: unknown) => {
        const request = message as { requestId: string };

        return Promise.resolve({
          requestId: request.requestId,
          ok: false,
          error: {
            code: 'INTERNAL_ERROR',
            message: 'Request failed.',
          },
        });
      }),
    };

    await expect(
      sendCorePing(runtime, { requestId: 'request-5', timeoutMs: 50 }),
    ).rejects.toMatchObject({
      code: 'INTERNAL_ERROR',
      message: 'Request failed.',
    });
  });

  it('returns validated collector scan results', async () => {
    const runtime = {
      sendMessage: vi.fn((message: unknown) => {
        const request = message as { requestId: string };
        const response: CollectorScanTabsSuccessResponse = {
          requestId: request.requestId,
          ok: true,
          type: 'collector/scan-tabs',
          payload: {
            scope: {
              scope: 'current-window',
            },
            scannedAt: '2026-06-22T21:00:00.000Z',
            tabs: [
              {
                tabId: 1,
                windowId: 1,
                windowIndex: 0,
                tabIndex: 0,
                browserOrder: 1,
                title: 'Doc tab',
                url: 'https://docs.google.com/document/d/doc-1/edit',
                groupId: null,
                pinned: false,
                active: true,
                highlighted: true,
                status: 'complete',
                isChromeInternal: false,
                isExtensionPage: false,
              },
            ],
            metadata: {
              currentWindowId: 1,
              activeTabId: 1,
              currentGroupId: null,
              windowCount: 1,
              unsupportedWindowIds: [],
            },
          },
        };

        return Promise.resolve(response);
      }),
    };

    await expect(
      sendCollectorScanTabs(
        runtime,
        {
          scope: 'current-window',
        },
        { requestId: 'request-6', timeoutMs: 50 },
      ),
    ).resolves.toMatchObject({
      requestId: 'request-6',
      ok: true,
      type: 'collector/scan-tabs',
      payload: {
        tabs: [
          expect.objectContaining({
            tabId: 1,
            browserOrder: 1,
          }),
        ],
      },
    });
  });

  it('rejects collector scan responses with the wrong message type', async () => {
    const runtime = {
      sendMessage: vi.fn((message: unknown) => {
        const request = message as { requestId: string };

        return Promise.resolve({
          requestId: request.requestId,
          ok: true,
          type: 'core/ping',
          payload: {
            status: 'ok',
            version: '0.0.0',
          },
        } satisfies RuntimeMessageSuccessResponse);
      }),
    };

    await expect(
      sendCollectorScanTabs(
        runtime,
        {
          scope: 'current-window',
        },
        { requestId: 'request-7', timeoutMs: 50 },
      ),
    ).rejects.toMatchObject({
      code: 'INVALID_PAYLOAD',
      message: 'Runtime message response type mismatch.',
    });
  });

  it('returns validated auth status responses without exposing token data', async () => {
    const runtime = {
      sendMessage: vi.fn((message: unknown) => {
        const request = message as { requestId: string };
        const response: AuthStatusSuccessResponse = {
          requestId: request.requestId,
          ok: true,
          type: 'auth/status',
          payload: {
            configured: true,
            status: 'connected',
            scopes: ['https://www.googleapis.com/auth/drive.file'],
            grantedScopes: ['https://www.googleapis.com/auth/drive.file'],
            canConnect: false,
            canDisconnect: true,
            canRetry: false,
            error: null,
          },
        };

        return Promise.resolve(response);
      }),
    };

    const response = await sendAuthStatus(runtime, {
      requestId: 'request-8',
      timeoutMs: 50,
    });

    expect(response).toMatchObject({
      requestId: 'request-8',
      ok: true,
      type: 'auth/status',
      payload: {
        status: 'connected',
      },
    });
    expect(JSON.stringify(response)).not.toContain('token');
  });

  it('returns picker selection responses without exposing code or token data', async () => {
    const runtime = {
      sendMessage: vi.fn((message: unknown) => {
        const request = message as { requestId: string };
        return Promise.resolve({
          requestId: request.requestId,
          ok: true,
          type: 'picker/select-files',
          payload: {
            error: null,
            files: [
              {
                fileId: 'doc-1',
                kind: 'google-docs',
                name: 'Doc 1',
                source: 'picker',
              },
            ],
            ok: true,
          },
        });
      }),
    };

    const response = await sendPickerSelectFiles(runtime, {
      requestId: 'request-9',
      timeoutMs: 50,
    });

    expect(response.ok).toBe(true);
    if (response.ok) {
      expect(response.files).toHaveLength(1);
    }
    expect(JSON.stringify(response)).not.toContain('token');
    expect(JSON.stringify(response)).not.toContain('code');
  });
});
