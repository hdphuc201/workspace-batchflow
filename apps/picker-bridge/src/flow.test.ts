import { describe, expect, it } from 'vitest';

import { createPickerBridgeFlow } from './flow';
import { createMemoryPickerSessionStore } from './store';

describe('picker bridge flow', () => {
  function createFlow(nowValue = '2026-06-25T07:00:00.000Z') {
    const now = () => new Date(nowValue);

    return createPickerBridgeFlow(
      {
        allowExtensionId: (extensionId) => extensionId === 'ext-123',
        createBindingToken: (session) => `binding:${session.sessionId}`,
        createSignedState: (session) =>
          `state:${JSON.stringify({
            expiresAt: session.expiresAt,
            sessionId: session.sessionId,
            stateNonce: session.stateNonce,
          })}`,
        exchangeCode: async () => ({
          accessToken: 'access-token-1',
        }),
        now,
        publicOrigin: 'https://bridge.example',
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
        verifySignedState: (value) => {
          if (!value.startsWith('state:')) {
            return null;
          }

          return JSON.parse(value.slice('state:'.length)) as {
            expiresAt: string;
            sessionId: string;
            stateNonce: string;
          };
        },
      },
      createMemoryPickerSessionStore(() => now().getTime()),
    );
  }

  it('creates allowlisted sessions and exposes a start URL plus binding token', async () => {
    const flow = createFlow();
    const created = await flow.createSession({
      extensionId: 'ext-123',
      requestedMimeTypes: ['application/vnd.google-apps.presentation'],
    });

    expect(created).toMatchObject({
      bindingToken: expect.stringContaining('binding:'),
      startUrl: expect.stringContaining('/picker/start?session='),
      status: 'opening',
    });
  });

  it('rejects unauthorized extension IDs', async () => {
    const flow = createFlow();
    const created = await flow.createSession({
      extensionId: 'ext-denied',
    });

    expect(created).toEqual({
      code: 'unauthorized-extension',
      message: 'Extension ID is not allowlisted.',
    });
  });

  it('handles successful callbacks and consumes results once', async () => {
    const flow = createFlow();
    const created = await flow.createSession({
      extensionId: 'ext-123',
    });
    if (!('sessionId' in created)) {
      throw new Error('Expected session creation.');
    }

    const session = await flow.store.get(created.sessionId);
    if (!session) {
      throw new Error('Expected session record.');
    }

    const callback = await flow.handleCallback({
      code: 'auth-code-1',
      pickedFileIds: ['file-1,file-1', 'file-2'],
      redirectUri: 'https://bridge.example/oauth/callback',
      state: `state:${JSON.stringify({
        expiresAt: session.expiresAt,
        sessionId: session.sessionId,
        stateNonce: session.stateNonce,
      })}`,
    });

    expect(callback.ok).toBe(true);
    if (callback.ok) {
      expect(callback.session.selectedFiles).toHaveLength(2);
    }

    const consumed = await flow.consumeSession(created.sessionId);
    expect(consumed).toMatchObject({
      ok: true,
    });

    const replay = await flow.consumeSession(created.sessionId);
    expect(replay).toEqual({
      ok: false,
      error: {
        code: 'already-consumed',
        message: 'Picker result has already been consumed.',
      },
    });
  });

  it('maps invalid state, malformed callbacks, and expiry safely', async () => {
    const flow = createFlow();
    const created = await flow.createSession({
      extensionId: 'ext-123',
    });
    if (!('sessionId' in created)) {
      throw new Error('Expected session creation.');
    }

    const invalidState = await flow.handleCallback({
      code: 'auth-code-1',
      pickedFileIds: ['file-1'],
      redirectUri: 'https://bridge.example/oauth/callback',
      state: 'bad-state',
    });
    expect(invalidState).toEqual({
      ok: false,
      error: {
        code: 'invalid-state',
        message: 'Picker state mismatch.',
      },
    });

    const malformed = await flow.handleCallback({
      redirectUri: 'https://bridge.example/oauth/callback',
      state: 'state:{}',
    });
    expect(malformed.ok).toBe(false);

    let currentTime = Date.parse('2026-06-25T07:00:00.000Z');
    const expiredFlow = createPickerBridgeFlow(
      {
        allowExtensionId: () => true,
        createBindingToken: () => 'binding',
        createSignedState: (session) =>
          `state:${JSON.stringify({
            expiresAt: session.expiresAt,
            sessionId: session.sessionId,
            stateNonce: session.stateNonce,
          })}`,
        exchangeCode: async () => ({
          accessToken: 'token',
        }),
        now: () => new Date(currentTime),
        publicOrigin: 'https://bridge.example',
        random: () => 'abc123',
        resolveFiles: async () => [],
        sessionTtlMs: 1000,
        verifySignedState: (value) =>
          JSON.parse(value.slice('state:'.length)) as {
            expiresAt: string;
            sessionId: string;
            stateNonce: string;
          },
      },
      createMemoryPickerSessionStore(() => currentTime),
    );
    const expiredCreated = await expiredFlow.createSession({
      extensionId: 'ext-123',
    });
    if (!('sessionId' in expiredCreated)) {
      throw new Error('Expected session creation.');
    }
    const expiredSession = await expiredFlow.store.get(
      expiredCreated.sessionId,
    );
    if (!expiredSession) {
      throw new Error('Expected expired session record.');
    }
    currentTime = Date.parse('2026-06-25T07:01:00.000Z');
    const expiredResult = await expiredFlow.handleCallback({
      code: 'auth-code-1',
      pickedFileIds: ['file-1'],
      redirectUri: 'https://bridge.example/oauth/callback',
      state: `state:${JSON.stringify({
        expiresAt: expiredSession.expiresAt,
        sessionId: expiredSession.sessionId,
        stateNonce: expiredSession.stateNonce,
      })}`,
    });
    expect(expiredResult.ok).toBe(false);
  });
});
