import { describe, expect, it, vi } from 'vitest';

import {
  createMemoryPickerSessionStore,
  createUpstashRedisRateLimiter,
  createUpstashRedisSessionStore,
} from './store';

const SESSION = {
  consumed: false,
  createdAt: '2026-06-25T07:00:00.000Z',
  expiresAt: '2026-06-25T07:10:00.000Z',
  extensionId: 'ext-123',
  requestedMimeTypes: ['application/vnd.google-apps.document'],
  selectedFiles: [
    {
      fileId: 'file-1',
      kind: 'google-docs',
      name: 'Doc 1',
      source: 'picker',
    },
  ],
  sessionId: 'pbs_test_1',
  state: 'selected',
  stateNonce: 'pst_1',
} as const;

describe('picker bridge stores', () => {
  it('drops corrupt memory records automatically', async () => {
    const store = createMemoryPickerSessionStore(() =>
      Date.parse('2026-06-25T07:00:00.000Z'),
    );
    await store.create(SESSION);
    await store.update(SESSION.sessionId, () => null);
    expect(await store.get(SESSION.sessionId)).toBeNull();
  });

  it('uses real TTL writes in the redis adapter and recovers corrupt records', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify([{ result: 'OK' }]), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify([{ result: '{"bad":true}' }]), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify([{ result: 1 }]), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      );

    const store = createUpstashRedisSessionStore({
      fetchImpl: fetchImpl as typeof fetch,
      logger: {
        debug: vi.fn(),
        error: vi.fn(),
        info: vi.fn(),
        warn: vi.fn(),
      },
      namespace: 'picker',
      token: 'redis-token',
      url: 'https://redis.example.com',
    });

    await store.create(SESSION);
    expect(fetchImpl.mock.calls[0]?.[0]).toBe(
      'https://redis.example.com/pipeline',
    );
    expect(String(fetchImpl.mock.calls[0]?.[1]?.body)).toContain('"EX"');

    expect(await store.get(SESSION.sessionId)).toBeNull();
    expect(String(fetchImpl.mock.calls[2]?.[1]?.body)).toContain('"DEL"');
  });

  it('uses atomic redis scripts for consume and rate limits', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([
            {
              result:
                '{"kind":"selected","session":{"consumed":true,"createdAt":"2026-06-25T07:00:00.000Z","expiresAt":"2026-06-25T07:10:00.000Z","extensionId":"ext-123","requestedMimeTypes":["application/vnd.google-apps.document"],"selectedFiles":[{"fileId":"file-1","kind":"google-docs","name":"Doc 1","source":"picker"}],"sessionId":"pbs_test_1","state":"selected","stateNonce":"pst_1"}}',
            },
          ]),
          {
            status: 200,
            headers: { 'content-type': 'application/json' },
          },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify([{ result: '{"current":2,"ttl":5000}' }]), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      );

    const logger = {
      debug: vi.fn(),
      error: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
    };
    const store = createUpstashRedisSessionStore({
      fetchImpl: fetchImpl as typeof fetch,
      logger,
      namespace: 'picker',
      token: 'redis-token',
      url: 'https://redis.example.com',
    });
    const rateLimiter = createUpstashRedisRateLimiter({
      fetchImpl: fetchImpl as typeof fetch,
      logger,
      namespace: 'picker',
      token: 'redis-token',
      url: 'https://redis.example.com',
    });

    const consumed = await store.consume(SESSION.sessionId);
    expect(consumed).toMatchObject({
      ok: true,
    });
    expect(String(fetchImpl.mock.calls[0]?.[1]?.body)).toContain('"EVAL"');

    const limited = await rateLimiter.check('create:key', 1, 5000);
    expect(limited.allowed).toBe(false);
    expect(String(fetchImpl.mock.calls[1]?.[1]?.body)).toContain('PEXPIRE');
  });
});
