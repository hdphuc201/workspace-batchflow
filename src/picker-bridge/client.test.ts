import { describe, expect, it, vi } from 'vitest';

import { createPickerBridgeClient } from './client';

describe('picker bridge client', () => {
  it('creates sessions and polls terminal selection states', async () => {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/api/picker/sessions')) {
        return new Response(
          JSON.stringify({
            expiresAt: '2026-06-23T21:30:00.000Z',
            sessionId: 'session-1',
            startUrl: 'https://example.test/picker/start?session=session-1',
            status: 'opening',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }

      return new Response(
        JSON.stringify({
          consumed: false,
          error: null,
          expiresAt: '2026-06-23T21:30:00.000Z',
          files: [
            {
              fileId: 'doc-1',
              kind: 'google-docs',
              name: 'Doc 1',
              source: 'picker',
            },
          ],
          sessionId: 'session-1',
          status: 'selected',
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });

    const client = createPickerBridgeClient({
      bridgeUrl: 'https://bridge.example',
      fetchImpl: fetchImpl as typeof fetch,
      logger: {
        debug: vi.fn(),
        error: vi.fn(),
        info: vi.fn(),
        warn: vi.fn(),
      },
      wait: vi.fn(async () => undefined),
    });

    const created = await client.createSession();
    const status = await client.waitForSelection(created.sessionId, {
      timeoutMs: 10,
      pollIntervalMs: 1,
    });

    expect(created.startUrl).toContain('session-1');
    expect(status.status).toBe('selected');
    expect(status.files).toEqual([
      {
        fileId: 'doc-1',
        kind: 'google-docs',
        name: 'Doc 1',
        source: 'picker',
      },
    ]);
  });

  it('expires sessions when polling times out', async () => {
    const fetchImpl = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          consumed: false,
          error: null,
          expiresAt: '2026-06-23T21:30:00.000Z',
          sessionId: 'session-1',
          status: 'awaiting-selection',
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });

    const client = createPickerBridgeClient({
      bridgeUrl: 'https://bridge.example',
      fetchImpl: fetchImpl as typeof fetch,
      logger: {
        debug: vi.fn(),
        error: vi.fn(),
        info: vi.fn(),
        warn: vi.fn(),
      },
      wait: vi.fn(async () => undefined),
    });

    const status = await client.waitForSelection('session-1', {
      timeoutMs: 0,
      pollIntervalMs: 1,
    });

    expect(status.status).toBe('expired');
    expect(status.error).toEqual({
      code: 'expired',
      message: 'Picker selection timed out.',
    });
  });
});
