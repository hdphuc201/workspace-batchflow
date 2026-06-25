export const GOOGLE_OAUTH_SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/documents.readonly',
  'https://www.googleapis.com/auth/spreadsheets.readonly',
  'https://www.googleapis.com/auth/presentations.readonly',
] as const;

export const GOOGLE_PRODUCT_RESOLVER_SCOPES = {
  'google-docs': 'https://www.googleapis.com/auth/documents.readonly',
  'google-sheets': 'https://www.googleapis.com/auth/spreadsheets.readonly',
  'google-slides': 'https://www.googleapis.com/auth/presentations.readonly',
} as const;

export const GOOGLE_PICKER_SCOPE = 'https://www.googleapis.com/auth/drive.file';

const PLACEHOLDER_PATTERNS = [/placeholder/i, /example/i, /your/i];
const GOOGLE_CLIENT_ID_PATTERN =
  /^[a-zA-Z0-9-]+\.apps\.googleusercontent\.com$/;

export type GoogleOAuthEnv = {
  WXT_GOOGLE_OAUTH_CLIENT_ID?: string;
  WBF_GOOGLE_OAUTH_CLIENT_ID?: string;
  WBF_GOOGLE_OAUTH_CLIENT_ID_DEV?: string;
  WBF_GOOGLE_OAUTH_CLIENT_ID_PROD?: string;
  WBF_GOOGLE_OAUTH_ENV?: string;
};

export type GoogleOAuthBuildConfig = {
  clientId: string | null;
  scopes: readonly string[];
  source:
    | 'configured'
    | 'legacy-override'
    | 'legacy-development'
    | 'legacy-production'
    | 'development'
    | 'production'
    | 'override'
    | 'missing'
    | 'invalid';
};

export type GoogleOAuthManifestConfig = {
  client_id: string;
  scopes: readonly string[];
};

function normalizeEnvValue(value: string | undefined): string | null {
  const trimmed = value?.trim();

  if (!trimmed) {
    return null;
  }

  if (PLACEHOLDER_PATTERNS.some((pattern) => pattern.test(trimmed))) {
    return null;
  }

  return trimmed;
}

function isGoogleClientId(value: string): boolean {
  return GOOGLE_CLIENT_ID_PATTERN.test(value);
}

export function resolveGoogleOAuthBuildConfig(
  env: GoogleOAuthEnv,
): GoogleOAuthBuildConfig {
  const primaryClientId = normalizeEnvValue(env.WXT_GOOGLE_OAUTH_CLIENT_ID);

  if (primaryClientId) {
    return isGoogleClientId(primaryClientId)
      ? {
          clientId: primaryClientId,
          scopes: GOOGLE_OAUTH_SCOPES,
          source: 'configured',
        }
      : {
          clientId: null,
          scopes: GOOGLE_OAUTH_SCOPES,
          source: 'invalid',
        };
  }

  const legacyOverride = normalizeEnvValue(env.WBF_GOOGLE_OAUTH_CLIENT_ID);

  if (legacyOverride) {
    return isGoogleClientId(legacyOverride)
      ? {
          clientId: legacyOverride,
          scopes: GOOGLE_OAUTH_SCOPES,
          source: 'legacy-override',
        }
      : {
          clientId: null,
          scopes: GOOGLE_OAUTH_SCOPES,
          source: 'invalid',
        };
  }

  const useLegacyProduction = env.WBF_GOOGLE_OAUTH_ENV?.trim() === 'production';
  const legacySelectedClientId = useLegacyProduction
    ? normalizeEnvValue(env.WBF_GOOGLE_OAUTH_CLIENT_ID_PROD)
    : normalizeEnvValue(env.WBF_GOOGLE_OAUTH_CLIENT_ID_DEV);

  if (!legacySelectedClientId) {
    return {
      clientId: null,
      scopes: GOOGLE_OAUTH_SCOPES,
      source: 'missing',
    };
  }

  return isGoogleClientId(legacySelectedClientId)
    ? {
        clientId: legacySelectedClientId,
        scopes: GOOGLE_OAUTH_SCOPES,
        source: useLegacyProduction
          ? 'legacy-production'
          : 'legacy-development',
      }
    : {
        clientId: null,
        scopes: GOOGLE_OAUTH_SCOPES,
        source: 'invalid',
      };
}

export function resolveGoogleOAuthManifestConfig(
  env: GoogleOAuthEnv,
): GoogleOAuthManifestConfig | null {
  const config = resolveGoogleOAuthBuildConfig(env);

  if (config.source === 'invalid') {
    throw new Error(
      'Invalid Google OAuth client ID. Use WXT_GOOGLE_OAUTH_CLIENT_ID with a *.apps.googleusercontent.com value, or leave OAuth env vars empty for mock/unconfigured builds.',
    );
  }

  if (!config.clientId) {
    return null;
  }

  return {
    client_id: config.clientId,
    scopes: [...config.scopes],
  };
}
