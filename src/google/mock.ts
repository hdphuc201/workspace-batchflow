import type { IdentityAdapter, IdentityTokenRequest } from '../auth/identity';

import { GOOGLE_FIXTURES } from './fixtures';

export type GoogleAuthMockScenario =
  | 'auth-success'
  | 'auth-cancelled'
  | 'auth-denied'
  | 'auth-token-expired'
  | 'auth-missing-config'
  | 'auth-insufficient-scope';

export type GoogleApiMockScenario =
  | 'drive-metadata-success'
  | 'drive-not-found'
  | 'drive-read-only'
  | 'drive-rate-limited'
  | 'drive-quota-exceeded'
  | 'drive-server-error'
  | 'sheets-multiple'
  | 'sheets-empty'
  | 'sheets-permission-failure'
  | 'docs-multiple-tabs'
  | 'docs-permission-failure'
  | 'slides-multiple'
  | 'slides-permission-failure'
  | 'binary-success';

function createJsonResponse(
  body: unknown,
  status = 200,
  headers?: HeadersInit,
) {
  return new Response(JSON.stringify(body), {
    headers: {
      'content-type': 'application/json',
      ...headers,
    },
    status,
  });
}

export function createIdentityAdapterMock(
  scenario: GoogleAuthMockScenario = 'auth-success',
): IdentityAdapter {
  const fixtureByScenario = {
    'auth-success': GOOGLE_FIXTURES.auth.success,
    'auth-cancelled': GOOGLE_FIXTURES.auth.userCancelled,
    'auth-denied': GOOGLE_FIXTURES.auth.permissionDenied,
    'auth-token-expired': GOOGLE_FIXTURES.auth.tokenExpired,
    'auth-missing-config': GOOGLE_FIXTURES.auth.missingConfig,
    'auth-insufficient-scope': GOOGLE_FIXTURES.auth.insufficientScope,
  } as const;

  return {
    async getToken(details?: IdentityTokenRequest) {
      void details;
      const fixture = fixtureByScenario[scenario];

      if (!('token' in fixture) || !fixture.token) {
        throw new Error(fixture.message);
      }

      return {
        token: fixture.token,
        grantedScopes:
          'grantedScopes' in fixture && fixture.grantedScopes
            ? [...fixture.grantedScopes]
            : undefined,
      };
    },
    async removeCachedToken() {},
    async clearAllCachedTokens() {},
  };
}

export function createGoogleApiMockFetch() {
  let scenario: GoogleApiMockScenario = 'drive-metadata-success';

  const fetchImpl = async (input: RequestInfo | URL): Promise<Response> => {
    const url = new URL(String(input));

    switch (scenario) {
      case 'drive-metadata-success':
        return createJsonResponse(GOOGLE_FIXTURES.drive.metadataSuccess);
      case 'drive-not-found':
        return createJsonResponse(GOOGLE_FIXTURES.drive.fileNotFound, 404);
      case 'drive-read-only':
        return createJsonResponse(GOOGLE_FIXTURES.drive.readOnly, 403);
      case 'drive-rate-limited':
        return createJsonResponse(GOOGLE_FIXTURES.drive.rateLimited, 429, {
          'retry-after': '2',
        });
      case 'drive-quota-exceeded':
        return createJsonResponse(GOOGLE_FIXTURES.drive.quotaExceeded, 429);
      case 'drive-server-error':
        return createJsonResponse(GOOGLE_FIXTURES.drive.serverError, 500);
      case 'sheets-multiple':
        return createJsonResponse(GOOGLE_FIXTURES.sheets.multipleSheets);
      case 'sheets-empty':
        return createJsonResponse(GOOGLE_FIXTURES.sheets.emptySpreadsheet);
      case 'sheets-permission-failure':
        return createJsonResponse(
          GOOGLE_FIXTURES.sheets.permissionFailure,
          403,
        );
      case 'docs-multiple-tabs':
        return createJsonResponse(GOOGLE_FIXTURES.docs.multipleTabs);
      case 'docs-permission-failure':
        return createJsonResponse(GOOGLE_FIXTURES.docs.permissionFailure, 403);
      case 'slides-multiple':
        return createJsonResponse(GOOGLE_FIXTURES.slides.multipleSlides);
      case 'slides-permission-failure':
        return createJsonResponse(
          GOOGLE_FIXTURES.slides.permissionFailure,
          403,
        );
      case 'binary-success':
        if (!url.pathname.endsWith('/export')) {
          return createJsonResponse(
            { error: { message: 'Binary mock expects an export path.' } },
            400,
          );
        }

        return new Response(new Uint8Array([1, 2, 3]), {
          headers: {
            'content-type': 'application/pdf',
          },
          status: 200,
        });
      default:
        return createJsonResponse(
          { error: { message: 'Unhandled mock scenario.' } },
          500,
        );
    }
  };

  return {
    fetch: fetchImpl,
    getScenario() {
      return scenario;
    },
    reset() {
      scenario = 'drive-metadata-success';
    },
    setScenario(nextScenario: GoogleApiMockScenario) {
      scenario = nextScenario;
    },
  };
}
