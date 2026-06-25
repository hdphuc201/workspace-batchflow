import { describe, expect, it, vi } from 'vitest';

import { createPickerBridgeClient } from './client';

describe('picker bridge client', () => {
  it('creates sessions, polls terminal state, and consumes results once selected', async () => {
    const fetchImpl = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith('/api/picker/sessions')) {
          return new Response(
            JSON.stringify({
              bindingToken: 'binding-token-1',
              expiresAt: '2026-06-23T21:30:00.000Z',
              sessionId: 'session-1',
              startUrl: 'https://example.test/picker/start?session=session-1',
              status: 'opening',
            }),
            { status: 201, headers: { 'content-type': 'application/json' } },
          );
        }

        if (url.endsWith('/consume')) {
          expect(init?.headers).toMatchObject({
            'x-picker-session-token': 'binding-token-1',
          });
          return new Response(
            JSON.stringify({
              consumed: true,
              expiresAt: '2026-06-23T21:30:00.000Z',
              files: [
                {
                  fileId: 'doc-1',
                  kind: 'google-docs',
                  name: 'Doc 1',
                  source: 'picker',
                },
              ],
              mode: 'extension-file-ids',
              sessionId: 'session-1',
              status: 'selected',
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          );
        }

        return new Response(
          JSON.stringify({
            consumed: false,
            error: null,
            expiresAt: '2026-06-23T21:30:00.000Z',
            selectedCount: 1,
            sessionId: 'session-1',
            status: 'selected',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      },
    );

    const client = createPickerBridgeClient({
      bridgeUrl: 'https://bridge.example',
      extensionId: 'extension-123',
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
    const result = await client.waitForSelection(created, {
      timeoutMs: 10,
      pollIntervalMs: 1,
    });

    expect(created.startUrl).toContain('session-1');
    expect(result).toMatchObject({
      consumed: true,
      status: 'selected',
    });
  });

  it('expires sessions when polling times out', async () => {
    const fetchImpl = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          consumed: false,
          error: null,
          expiresAt: '2026-06-23T21:30:00.000Z',
          selectedCount: 0,
          sessionId: 'session-1',
          status: 'awaiting-selection',
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });

    const client = createPickerBridgeClient({
      bridgeUrl: 'https://bridge.example',
      extensionId: 'extension-123',
      fetchImpl: fetchImpl as typeof fetch,
      logger: {
        debug: vi.fn(),
        error: vi.fn(),
        info: vi.fn(),
        warn: vi.fn(),
      },
      wait: vi.fn(async () => undefined),
    });

    const status = await client.waitForSelection(
      { bindingToken: 'binding-token', sessionId: 'session-1' },
      {
        timeoutMs: 0,
        pollIntervalMs: 1,
      },
    );

    expect(status).toMatchObject({
      status: 'expired',
      error: {
        code: 'expired',
      },
    });
  });
});
