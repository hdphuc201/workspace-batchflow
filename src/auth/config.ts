export const GOOGLE_OAUTH_SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
] as const;

const PLACEHOLDER_PATTERNS = [/placeholder/i, /example/i, /your/i];
const GOOGLE_CLIENT_ID_PATTERN =
  /^[a-zA-Z0-9-]+\.apps\.googleusercontent\.com$/;

export type GoogleOAuthEnv = {
  WBF_GOOGLE_OAUTH_CLIENT_ID?: string;
  WBF_GOOGLE_OAUTH_CLIENT_ID_DEV?: string;
  WBF_GOOGLE_OAUTH_CLIENT_ID_PROD?: string;
  WBF_GOOGLE_OAUTH_ENV?: string;
};

export type GoogleOAuthBuildConfig = {
  clientId: string | null;
  scopes: readonly string[];
  source: 'override' | 'development' | 'production' | 'missing' | 'invalid';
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
  const override = normalizeEnvValue(env.WBF_GOOGLE_OAUTH_CLIENT_ID);
  const environment = env.WBF_GOOGLE_OAUTH_ENV?.trim() === 'production';
  const selectedSource = environment ? 'production' : 'development';
  const selectedValue = environment
    ? normalizeEnvValue(env.WBF_GOOGLE_OAUTH_CLIENT_ID_PROD)
    : normalizeEnvValue(env.WBF_GOOGLE_OAUTH_CLIENT_ID_DEV);
  const clientId = override ?? selectedValue;

  if (!clientId) {
    return {
      clientId: null,
      scopes: GOOGLE_OAUTH_SCOPES,
      source: 'missing',
    };
  }

  if (!isGoogleClientId(clientId)) {
    return {
      clientId: null,
      scopes: GOOGLE_OAUTH_SCOPES,
      source: 'invalid',
    };
  }

  return {
    clientId,
    scopes: GOOGLE_OAUTH_SCOPES,
    source: override ? 'override' : selectedSource,
  };
}
