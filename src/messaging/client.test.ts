import { describe, expect, it, vi } from 'vitest';

import { sendCorePing } from './client';
import type { RuntimeMessageSuccessResponse } from './contracts';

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
});
