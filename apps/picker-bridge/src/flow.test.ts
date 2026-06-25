import { describe, expect, it } from 'vitest';

import { createPickerBridgeFlow, createPickerBridgeSessionStore } from './flow';

describe('picker bridge flow', () => {
  function createFlow() {
    return createPickerBridgeFlow(
      {
        allowExtensionId: (extensionId) => extensionId === 'ext-123',
        exchangeCode: async () => ({
          accessToken: 'access-token-1',
        }),
        random: () => 'abc123',
        resolveFiles: async ({ pickedFileIds, requestedMimeTypes }) =>
          pickedFileIds.map((fileId, index) => ({
            fileId,
            kind:
              requestedMimeTypes[index % requestedMimeTypes.length] ===
              'application/vnd.google-apps.spreadsheet'
                ? 'google-sheets'
                : 'google-docs',
            name: `File ${index + 1}`,
            source: 'picker',
            webViewLink: `https://docs.google.com/document/d/${fileId}/edit`,
          })),
        sessionTtlMs: 60_000,
      },
      createPickerBridgeSessionStore(),
    );
  }

  it('creates sessions with allowlisted extension IDs', () => {
    const flow = createFlow();
    const created = flow.createSession({
      extensionId: 'ext-123',
      requestedMimeTypes: [
        'application/vnd.google-apps.document',
        'application/vnd.google-apps.presentation',
      ],
      startOrigin: 'https://bridge.example',
    });

    expect('startUrl' in created).toBe(true);
    if ('startUrl' in created) {
      expect(created.startUrl).toContain('/picker/start');
      expect(created.startUrl).toContain('session=');
    }
  });

  it('rejects unauthorized extension IDs', () => {
    const flow = createFlow();
    const created = flow.createSession({
      extensionId: 'ext-denied',
      requestedMimeTypes: [],
      startOrigin: 'https://bridge.example',
    });

    expect(created).toEqual({
      code: 'unauthorized-extension',
      message: 'Extension ID is not allowlisted.',
    });
  });

  it('handles successful callbacks and consumes results once', async () => {
    const flow = createFlow();
    const created = flow.createSession({
      extensionId: 'ext-123',
      requestedMimeTypes: [],
      startOrigin: 'https://bridge.example',
    });
    if (!('startUrl' in created)) {
      throw new Error('Expected session creation.');
    }
    const sessionId = new URL(created.startUrl).searchParams.get('session');
    expect(sessionId).toBeTruthy();
    const session = flow.store.getSession(sessionId ?? '');
    expect(session).not.toBeNull();

    const callback = await flow.handleCallback({
      code: 'auth-code-1',
      pickedFileIds: ['file-1', 'file-1', 'file-2'],
      redirectUri: 'https://bridge.example/oauth/callback',
      sessionId: sessionId ?? undefined,
      state: session?.stateNonce,
    });

    expect(callback.ok).toBe(true);
    if (callback.ok) {
      expect(callback.session.selectedFiles).toHaveLength(2);
    }

    const consumed = flow.consumeSession(sessionId ?? '');
    expect(consumed).toMatchObject({
      consumed: true,
      status: 'selected',
    });

    const replay = flow.consumeSession(sessionId ?? '');
    expect(replay).toEqual({
      code: 'already-consumed',
      message: 'Picker result has already been consumed.',
    });
  });

  it('rejects invalid state and expired sessions', async () => {
    const flow = createFlow();
    const created = flow.createSession({
      extensionId: 'ext-123',
      requestedMimeTypes: [],
      startOrigin: 'https://bridge.example',
    });
    if (!('startUrl' in created)) {
      throw new Error('Expected session creation.');
    }
    const sessionId =
      new URL(created.startUrl).searchParams.get('session') ?? '';
    const session = flow.store.getSession(sessionId);
    expect(session).not.toBeNull();

    const invalidState = await flow.handleCallback({
      code: 'auth-code-1',
      pickedFileIds: ['file-1'],
      redirectUri: 'https://bridge.example/oauth/callback',
      sessionId,
      state: 'wrong-state',
    });
    expect(invalidState).toEqual({
      ok: false,
      code: 'invalid-state',
      message: 'Picker state mismatch.',
    });

    const expiredFlow = createPickerBridgeFlow(
      {
        allowExtensionId: () => true,
        exchangeCode: async () => ({
          accessToken: 'access-token-1',
        }),
        now: () => new Date('2026-06-23T21:00:00.000Z'),
        random: () => 'abc123',
        resolveFiles: async () => [],
        sessionTtlMs: 0,
      },
      createPickerBridgeSessionStore(),
    );
    const expiredCreated = expiredFlow.createSession({
      extensionId: 'ext-123',
      requestedMimeTypes: [],
      startOrigin: 'https://bridge.example',
    });
    if (!('startUrl' in expiredCreated)) {
      throw new Error('Expected session creation.');
    }
    const expiredSessionId =
      new URL(expiredCreated.startUrl).searchParams.get('session') ?? '';
    const expiredSession = expiredFlow.store.getSession(expiredSessionId);
    const expiredResult = await expiredFlow.handleCallback({
      code: 'auth-code-1',
      pickedFileIds: ['file-1'],
      redirectUri: 'https://bridge.example/oauth/callback',
      sessionId: expiredSessionId,
      state: expiredSession?.stateNonce,
    });
    expect(expiredResult).toEqual({
      ok: false,
      code: 'expired',
      message: 'Picker session expired.',
    });
  });

  it('handles malformed callbacks and exchange failures', async () => {
    const flow = createPickerBridgeFlow(
      {
        allowExtensionId: () => true,
        exchangeCode: async () => {
          throw new Error('Exchange failed');
        },
        random: () => 'abc123',
        resolveFiles: async () => [],
      },
      createPickerBridgeSessionStore(),
    );
    const created = flow.createSession({
      extensionId: 'ext-123',
      requestedMimeTypes: [],
      startOrigin: 'https://bridge.example',
    });
    if (!('startUrl' in created)) {
      throw new Error('Expected session creation.');
    }
    const sessionId =
      new URL(created.startUrl).searchParams.get('session') ?? '';
    const session = flow.store.getSession(sessionId);
    expect(session).not.toBeNull();

    const malformed = await flow.handleCallback({
      redirectUri: 'https://bridge.example/oauth/callback',
      sessionId,
      state: session?.stateNonce,
    });
    expect(malformed).toEqual({
      ok: false,
      code: 'malformed-callback',
      message: 'Picker callback is missing code or picked files.',
    });

    const failed = await flow.handleCallback({
      code: 'auth-code-1',
      pickedFileIds: ['file-1'],
      redirectUri: 'https://bridge.example/oauth/callback',
      sessionId,
      state: session?.stateNonce,
    });
    expect(failed).toEqual({
      ok: false,
      code: 'exchange-failed',
      message: 'Exchange failed',
    });
  });
});
