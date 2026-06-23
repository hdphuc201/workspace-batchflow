import { describe, expect, it } from 'vitest';

import {
  GOOGLE_OAUTH_SCOPES,
  resolveGoogleOAuthBuildConfig,
  resolveGoogleOAuthManifestConfig,
} from './config';

const VALID_CLIENT_ID = 'workspace-batchflow.apps.googleusercontent.com';

describe('google oauth config resolution', () => {
  it('treats missing values as unconfigured', () => {
    expect(resolveGoogleOAuthBuildConfig({})).toEqual({
      clientId: null,
      scopes: GOOGLE_OAUTH_SCOPES,
      source: 'missing',
    });
  });

  it('uses the WXT client ID when it is valid', () => {
    expect(
      resolveGoogleOAuthBuildConfig({
        WXT_GOOGLE_OAUTH_CLIENT_ID: `  ${VALID_CLIENT_ID}  `,
        WBF_GOOGLE_OAUTH_CLIENT_ID_DEV: 'legacy.apps.googleusercontent.com',
      }),
    ).toEqual({
      clientId: VALID_CLIENT_ID,
      scopes: GOOGLE_OAUTH_SCOPES,
      source: 'configured',
    });
  });

  it('treats placeholders as unconfigured', () => {
    expect(
      resolveGoogleOAuthBuildConfig({
        WXT_GOOGLE_OAUTH_CLIENT_ID: 'YOUR_CLIENT_ID.apps.googleusercontent.com',
      }),
    ).toEqual({
      clientId: null,
      scopes: GOOGLE_OAUTH_SCOPES,
      source: 'missing',
    });
  });

  it('marks invalid client IDs clearly', () => {
    expect(
      resolveGoogleOAuthBuildConfig({
        WXT_GOOGLE_OAUTH_CLIENT_ID: 'not-a-google-client-id',
      }),
    ).toEqual({
      clientId: null,
      scopes: GOOGLE_OAUTH_SCOPES,
      source: 'invalid',
    });
  });

  it('falls back to the legacy development client ID', () => {
    expect(
      resolveGoogleOAuthBuildConfig({
        WBF_GOOGLE_OAUTH_CLIENT_ID_DEV: VALID_CLIENT_ID,
      }),
    ).toEqual({
      clientId: VALID_CLIENT_ID,
      scopes: GOOGLE_OAUTH_SCOPES,
      source: 'legacy-development',
    });
  });

  it('falls back to the legacy production client ID when selected', () => {
    expect(
      resolveGoogleOAuthBuildConfig({
        WBF_GOOGLE_OAUTH_ENV: 'production',
        WBF_GOOGLE_OAUTH_CLIENT_ID_DEV: 'dev.apps.googleusercontent.com',
        WBF_GOOGLE_OAUTH_CLIENT_ID_PROD: VALID_CLIENT_ID,
      }),
    ).toEqual({
      clientId: VALID_CLIENT_ID,
      scopes: GOOGLE_OAUTH_SCOPES,
      source: 'legacy-production',
    });
  });

  it('builds an oauth2 manifest section for valid config', () => {
    expect(
      resolveGoogleOAuthManifestConfig({
        WXT_GOOGLE_OAUTH_CLIENT_ID: VALID_CLIENT_ID,
      }),
    ).toEqual({
      client_id: VALID_CLIENT_ID,
      scopes: [...GOOGLE_OAUTH_SCOPES],
    });
  });

  it('omits the oauth2 manifest section when config is missing', () => {
    expect(resolveGoogleOAuthManifestConfig({})).toBeNull();
  });

  it('throws for invalid configured client IDs', () => {
    expect(() =>
      resolveGoogleOAuthManifestConfig({
        WXT_GOOGLE_OAUTH_CLIENT_ID: 'invalid-client-id',
      }),
    ).toThrow(/Invalid Google OAuth client ID/);
  });
});
