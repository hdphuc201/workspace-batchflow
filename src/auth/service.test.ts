import { describe, expect, it, vi } from 'vitest';

import type { Logger } from '../background/types';

import { type GoogleOAuthBuildConfig, GOOGLE_OAUTH_SCOPES } from './config';
import type { IdentityAdapter } from './identity';
import { createGoogleAuthService } from './service';

function createLoggerSpy(): Logger {
  return {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  };
}

function createConfig(
  overrides: Partial<GoogleOAuthBuildConfig> = {},
): GoogleOAuthBuildConfig {
  return {
    clientId: 'test-client.apps.googleusercontent.com',
    scopes: GOOGLE_OAUTH_SCOPES,
    source: 'development',
    ...overrides,
  };
}

function createIdentityAdapter(options?: {
  initialToken?: string | null;
  grantedScopes?: string[];
  interactiveError?: Error;
  nonInteractiveError?: Error;
}) {
  let cachedToken = options?.initialToken ?? null;
  const grantedScopes = options?.grantedScopes ?? [...GOOGLE_OAUTH_SCOPES];

  const adapter: IdentityAdapter = {
    getToken: vi.fn(async (details) => {
      if (details?.interactive) {
        if (options?.interactiveError) {
          throw options.interactiveError;
        }

        cachedToken ??= 'interactive-token';
        return {
          token: cachedToken,
          grantedScopes,
        };
      }

      if (options?.nonInteractiveError) {
        throw options.nonInteractiveError;
      }

      if (!cachedToken) {
        throw new Error('Authorization requires user interaction.');
      }

      return {
        token: cachedToken,
        grantedScopes,
      };
    }),
    removeCachedToken: vi.fn(async (token) => {
      if (cachedToken === token) {
        cachedToken = null;
      }
    }),
    clearAllCachedTokens: vi.fn(async () => {
      cachedToken = null;
    }),
  };

  return {
    adapter,
    getCachedToken: () => cachedToken,
  };
}

describe('google auth service', () => {
  it('returns connected status from a cached token without exposing it', async () => {
    const identity = createIdentityAdapter({ initialToken: 'cached-token' });
    const service = createGoogleAuthService({
      config: createConfig(),
      identity: identity.adapter,
      logger: createLoggerSpy(),
    });

    const snapshot = await service.getStatus();

    expect(snapshot).toEqual({
      configured: true,
      status: 'connected',
      scopes: [...GOOGLE_OAUTH_SCOPES],
      grantedScopes: [...GOOGLE_OAUTH_SCOPES],
      canConnect: false,
      canDisconnect: true,
      canRetry: false,
      error: null,
    });
    expect(JSON.stringify(snapshot)).not.toContain('cached-token');
  });

  it('returns disconnected status when no cached token exists', async () => {
    const service = createGoogleAuthService({
      config: createConfig(),
      identity: createIdentityAdapter().adapter,
      logger: createLoggerSpy(),
    });

    await expect(service.getStatus()).resolves.toEqual({
      configured: true,
      status: 'disconnected',
      scopes: [...GOOGLE_OAUTH_SCOPES],
      grantedScopes: [],
      canConnect: true,
      canDisconnect: false,
      canRetry: true,
      error: null,
    });
  });

  it('connects interactively and keeps the token out of the snapshot', async () => {
    const logger = createLoggerSpy();
    const identity = createIdentityAdapter();
    const service = createGoogleAuthService({
      config: createConfig(),
      identity: identity.adapter,
      logger,
    });

    const snapshot = await service.connect();

    expect(snapshot.status).toBe('connected');
    expect(identity.getCachedToken()).toBe('interactive-token');
    expect(JSON.stringify(snapshot)).not.toContain('interactive-token');
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('maps cancelled consent to AUTH_CANCELLED', async () => {
    const service = createGoogleAuthService({
      config: createConfig(),
      identity: createIdentityAdapter({
        interactiveError: new Error('The user cancelled the sign-in flow.'),
      }).adapter,
      logger: createLoggerSpy(),
    });

    await expect(service.connect()).rejects.toMatchObject({
      code: 'AUTH_CANCELLED',
      message: 'Google authorization was cancelled.',
    });
  });

  it('maps denied consent to AUTH_DENIED', async () => {
    const service = createGoogleAuthService({
      config: createConfig(),
      identity: createIdentityAdapter({
        interactiveError: new Error('OAuth2 not granted by user.'),
      }).adapter,
      logger: createLoggerSpy(),
    });

    await expect(service.connect()).rejects.toMatchObject({
      code: 'AUTH_DENIED',
      message: 'Google authorization was denied.',
    });
  });

  it('disconnects by clearing cached tokens', async () => {
    const identity = createIdentityAdapter({ initialToken: 'cached-token' });
    const service = createGoogleAuthService({
      config: createConfig(),
      identity: identity.adapter,
      logger: createLoggerSpy(),
    });

    const snapshot = await service.disconnect();

    expect(snapshot.status).toBe('disconnected');
    expect(identity.getCachedToken()).toBeNull();
    expect(identity.adapter.clearAllCachedTokens).toHaveBeenCalledTimes(1);
  });

  it('retries by clearing cached state and reconnecting', async () => {
    const identity = createIdentityAdapter({ initialToken: 'stale-token' });
    const service = createGoogleAuthService({
      config: createConfig(),
      identity: identity.adapter,
      logger: createLoggerSpy(),
    });

    const snapshot = await service.retry();

    expect(snapshot.status).toBe('connected');
    expect(identity.adapter.clearAllCachedTokens).toHaveBeenCalledTimes(1);
    expect(identity.getCachedToken()).toBe('interactive-token');
  });

  it('reports not configured builds without calling identity', async () => {
    const identity = createIdentityAdapter();
    const service = createGoogleAuthService({
      config: createConfig({ clientId: null, source: 'missing' }),
      identity: identity.adapter,
      logger: createLoggerSpy(),
    });

    await expect(service.getStatus()).resolves.toEqual({
      configured: false,
      status: 'not-configured',
      scopes: [...GOOGLE_OAUTH_SCOPES],
      grantedScopes: [],
      canConnect: false,
      canDisconnect: false,
      canRetry: false,
      error: null,
    });
    expect(identity.adapter.getToken).not.toHaveBeenCalled();
  });

  it('invalidates a specific token when asked', async () => {
    const identity = createIdentityAdapter({ initialToken: 'cached-token' });
    const service = createGoogleAuthService({
      config: createConfig(),
      identity: identity.adapter,
      logger: createLoggerSpy(),
    });

    await service.invalidateToken('cached-token');

    expect(identity.adapter.removeCachedToken).toHaveBeenCalledWith(
      'cached-token',
    );
  });

  it('supports worker restart because status is re-resolved from identity state', async () => {
    const logger = createLoggerSpy();
    const identity = createIdentityAdapter();
    const firstService = createGoogleAuthService({
      config: createConfig(),
      identity: identity.adapter,
      logger,
    });

    await firstService.connect();

    const restartedService = createGoogleAuthService({
      config: createConfig(),
      identity: identity.adapter,
      logger,
    });

    await expect(restartedService.getStatus()).resolves.toMatchObject({
      status: 'connected',
      grantedScopes: [...GOOGLE_OAUTH_SCOPES],
    });
  });
});
