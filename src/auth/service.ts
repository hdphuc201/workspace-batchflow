import type { Logger } from '../background/types';

import type { GoogleOAuthBuildConfig } from './config';
import type { IdentityAdapter, IdentityTokenResult } from './identity';
import {
  AuthServiceError,
  createAuthSnapshot,
  type AuthErrorCode,
  type AuthSnapshot,
} from './model';

type GoogleAuthServiceDependencies = {
  config: GoogleOAuthBuildConfig;
  identity: IdentityAdapter;
  logger: Logger;
};

type AccessTokenResult = {
  token: string;
  grantedScopes: string[];
};

function normalizeGrantedScopes(
  grantedScopes: string[] | undefined,
  requestedScopes: readonly string[],
): string[] {
  const scopes = grantedScopes?.filter(Boolean) ?? [];
  return scopes.length > 0 ? [...new Set(scopes)] : [...requestedScopes];
}

function hasAllScopes(
  grantedScopes: readonly string[],
  requestedScopes: readonly string[],
): boolean {
  const grantedSet = new Set(grantedScopes);
  return requestedScopes.every((scope) => grantedSet.has(scope));
}

function inferAuthErrorCode(
  error: unknown,
  interactive: boolean,
): AuthErrorCode {
  const message =
    error instanceof Error
      ? error.message.toLowerCase()
      : String(error).toLowerCase();

  if (
    message.includes('oauth2 not granted') ||
    message.includes('user did not approve access') ||
    message.includes('approval denied')
  ) {
    return 'AUTH_DENIED';
  }

  if (
    message.includes('user cancelled') ||
    message.includes('canceled') ||
    message.includes('cancelled') ||
    message.includes('closed by user')
  ) {
    return 'AUTH_CANCELLED';
  }

  if (
    message.includes('invalid client') ||
    message.includes('client_id') ||
    message.includes('origin_mismatch') ||
    message.includes('redirect_uri_mismatch')
  ) {
    return 'OAUTH_CLIENT_MISMATCH';
  }

  if (message.includes('network')) {
    return 'NETWORK_ERROR';
  }

  if (message.includes('scope') && message.includes('insufficient')) {
    return 'INSUFFICIENT_SCOPE';
  }

  if (!interactive && message.includes('not signed in')) {
    return 'AUTH_REQUIRED';
  }

  if (!interactive && message.includes('requires user interaction')) {
    return 'AUTH_REQUIRED';
  }

  if (!interactive && message.includes('no grant')) {
    return 'AUTH_REQUIRED';
  }

  return 'UNKNOWN';
}

function createErrorMessage(code: AuthErrorCode): string {
  switch (code) {
    case 'AUTH_REQUIRED':
      return 'Google authorization is required.';
    case 'AUTH_DENIED':
      return 'Google authorization was denied.';
    case 'AUTH_CANCELLED':
      return 'Google authorization was cancelled.';
    case 'TOKEN_EXPIRED':
      return 'Google access token expired.';
    case 'OAUTH_NOT_CONFIGURED':
      return 'Google OAuth is not configured for this build.';
    case 'OAUTH_CLIENT_MISMATCH':
      return 'Google OAuth client configuration does not match this extension build.';
    case 'INSUFFICIENT_SCOPE':
      return 'Google authorization did not grant the required scopes.';
    case 'NETWORK_ERROR':
      return 'Network error while contacting Google authorization services.';
    default:
      return 'Google authorization failed.';
  }
}

function createAuthSnapshotForError(
  config: GoogleOAuthBuildConfig,
  code: AuthErrorCode,
): AuthSnapshot {
  const configured = Boolean(config.clientId);

  return createAuthSnapshot({
    configured,
    status: configured ? 'disconnected' : 'not-configured',
    scopes: [...config.scopes],
    grantedScopes: [],
    error: {
      code,
      message: createErrorMessage(code),
    },
  });
}

async function clearIdentityState(
  identity: IdentityAdapter,
  tokenResult?: IdentityTokenResult,
) {
  if (identity.clearAllCachedTokens) {
    await identity.clearAllCachedTokens();
    return;
  }

  const token = tokenResult?.token?.trim();
  if (token) {
    await identity.removeCachedToken(token);
  }
}

export function createGoogleAuthService(
  dependencies: GoogleAuthServiceDependencies,
) {
  const { config, identity, logger } = dependencies;

  async function requestAccessToken(options: {
    interactive: boolean;
    invalidateFirst?: boolean;
    scopes?: readonly string[];
  }): Promise<AccessTokenResult> {
    if (!config.clientId) {
      throw new AuthServiceError(
        'OAUTH_NOT_CONFIGURED',
        createErrorMessage('OAUTH_NOT_CONFIGURED'),
      );
    }

    const requestedScopes = options.scopes ?? config.scopes;

    if (options.invalidateFirst) {
      await clearIdentityState(identity);
    }

    try {
      const tokenResult = await identity.getToken({
        interactive: options.interactive,
        scopes: requestedScopes,
        enableGranularPermissions: true,
      });
      const token = tokenResult.token?.trim();

      if (!token) {
        throw new AuthServiceError(
          options.interactive ? 'UNKNOWN' : 'AUTH_REQUIRED',
          createErrorMessage(options.interactive ? 'UNKNOWN' : 'AUTH_REQUIRED'),
        );
      }

      const grantedScopes = normalizeGrantedScopes(
        tokenResult.grantedScopes,
        requestedScopes,
      );

      if (!hasAllScopes(grantedScopes, requestedScopes)) {
        throw new AuthServiceError(
          'INSUFFICIENT_SCOPE',
          createErrorMessage('INSUFFICIENT_SCOPE'),
        );
      }

      return {
        token,
        grantedScopes,
      };
    } catch (error) {
      if (error instanceof AuthServiceError) {
        throw error;
      }

      const code = inferAuthErrorCode(error, options.interactive);
      throw new AuthServiceError(code, createErrorMessage(code));
    }
  }

  function createConnectedSnapshot(grantedScopes: string[]): AuthSnapshot {
    return createAuthSnapshot({
      configured: true,
      status: 'connected',
      scopes: [...config.scopes],
      grantedScopes,
      error: null,
    });
  }

  return {
    async getStatus(): Promise<AuthSnapshot> {
      if (!config.clientId) {
        return createAuthSnapshot({
          configured: false,
          status: 'not-configured',
          scopes: [...config.scopes],
          grantedScopes: [],
          error: null,
        });
      }

      try {
        const tokenResult = await requestAccessToken({ interactive: false });
        return createConnectedSnapshot(tokenResult.grantedScopes);
      } catch (error) {
        if (
          error instanceof AuthServiceError &&
          error.code === 'AUTH_REQUIRED'
        ) {
          return createAuthSnapshot({
            configured: true,
            status: 'disconnected',
            scopes: [...config.scopes],
            grantedScopes: [],
            error: null,
          });
        }

        if (error instanceof AuthServiceError) {
          logger.warn('Google auth status resolution failed.', error);
          return createAuthSnapshotForError(config, error.code);
        }

        logger.warn('Google auth status resolution failed.', error);
        return createAuthSnapshotForError(config, 'UNKNOWN');
      }
    },

    async connect(): Promise<AuthSnapshot> {
      const tokenResult = await requestAccessToken({ interactive: true });
      return createConnectedSnapshot(tokenResult.grantedScopes);
    },

    async disconnect(): Promise<AuthSnapshot> {
      if (!config.clientId) {
        return createAuthSnapshot({
          configured: false,
          status: 'not-configured',
          scopes: [...config.scopes],
          grantedScopes: [],
          error: null,
        });
      }

      let tokenResult: IdentityTokenResult | undefined;
      try {
        tokenResult = await identity.getToken({
          interactive: false,
          scopes: config.scopes,
        });
      } catch {
        tokenResult = undefined;
      }

      await clearIdentityState(identity, tokenResult);

      return createAuthSnapshot({
        configured: true,
        status: 'disconnected',
        scopes: [...config.scopes],
        grantedScopes: [],
        error: null,
      });
    },

    async retry(): Promise<AuthSnapshot> {
      const tokenResult = await requestAccessToken({
        interactive: true,
        invalidateFirst: true,
      });
      return createConnectedSnapshot(tokenResult.grantedScopes);
    },

    async getAccessToken(options?: {
      interactive?: boolean;
      invalidateCachedToken?: boolean;
      scopes?: readonly string[];
    }): Promise<AccessTokenResult> {
      const tokenResult = await requestAccessToken({
        interactive: options?.interactive ?? false,
        invalidateFirst: options?.invalidateCachedToken,
        scopes: options?.scopes,
      });

      return tokenResult;
    },

    async invalidateToken(token: string): Promise<void> {
      if (!token.trim()) {
        return;
      }

      await identity.removeCachedToken(token);
    },
  };
}
