import { afterEach, describe, expect, it } from 'vitest';

import { GOOGLE_OAUTH_SCOPES } from './src/auth/config';
import config from './wxt.config';

const VALID_CLIENT_ID = 'workspace-batchflow.apps.googleusercontent.com';
const OAUTH_ENV_KEYS = [
  'WXT_GOOGLE_OAUTH_CLIENT_ID',
  'WXT_PICKER_BRIDGE_PUBLIC_URL',
  'WBF_GOOGLE_OAUTH_CLIENT_ID',
  'WBF_GOOGLE_OAUTH_CLIENT_ID_DEV',
  'WBF_GOOGLE_OAUTH_CLIENT_ID_PROD',
  'WBF_GOOGLE_OAUTH_ENV',
] as const;

type OAuthEnvKey = (typeof OAUTH_ENV_KEYS)[number];

const originalEnv = new Map<OAuthEnvKey, string | undefined>(
  OAUTH_ENV_KEYS.map((key) => [key, process.env[key]]),
);

async function getManifest() {
  const manifestConfig = config.manifest;

  if (typeof manifestConfig !== 'function') {
    throw new Error('Expected wxt.config.ts to use manifest function syntax.');
  }

  return await manifestConfig({
    browser: 'chrome',
    command: 'build',
    manifestVersion: 3,
    mode: 'production',
  } as never);
}

function resetOauthEnv() {
  for (const key of OAUTH_ENV_KEYS) {
    const value = originalEnv.get(key);

    if (value == null) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
}

afterEach(() => {
  resetOauthEnv();
});

describe('wxt manifest oauth config', () => {
  it('uses manifest function syntax', () => {
    expect(typeof config.manifest).toBe('function');
  });

  it('omits oauth2 when no client ID is configured', async () => {
    resetOauthEnv();

    const manifest = await getManifest();

    expect(manifest).not.toHaveProperty('oauth2');
    expect(manifest.permissions).toEqual([
      'identity',
      'sidePanel',
      'scripting',
      'tabs',
    ]);
  });

  it('includes oauth2 when a valid client ID is configured', async () => {
    resetOauthEnv();
    process.env.WXT_GOOGLE_OAUTH_CLIENT_ID = VALID_CLIENT_ID;

    const manifest = await getManifest();
    const oauth2 = manifest.oauth2;

    expect(oauth2).toEqual({
      client_id: VALID_CLIENT_ID,
      scopes: [...GOOGLE_OAUTH_SCOPES],
    });
    expect(oauth2?.scopes).toEqual([...GOOGLE_OAUTH_SCOPES]);
    expect(oauth2?.scopes).toHaveLength(GOOGLE_OAUTH_SCOPES.length);
  });

  it('omits oauth2 for placeholder client IDs', async () => {
    resetOauthEnv();
    process.env.WXT_GOOGLE_OAUTH_CLIENT_ID =
      'YOUR_CLIENT_ID.apps.googleusercontent.com';

    const manifest = await getManifest();

    expect(manifest).not.toHaveProperty('oauth2');
  });

  it('rejects invalid configured client IDs clearly', async () => {
    resetOauthEnv();
    process.env.WXT_GOOGLE_OAUTH_CLIENT_ID = 'invalid-client-id';

    await expect(getManifest()).rejects.toThrow(
      /Invalid Google OAuth client ID/,
    );
  });

  it('keeps OAuth scopes deterministic and does not include client secrets', async () => {
    resetOauthEnv();
    process.env.WXT_GOOGLE_OAUTH_CLIENT_ID = VALID_CLIENT_ID;

    const manifest = await getManifest();
    const oauth2 = manifest.oauth2;

    expect(manifest.host_permissions).not.toContain('<all_urls>');
    expect(manifest).not.toHaveProperty('client_secret');
    expect(oauth2).not.toHaveProperty('client_secret');
    expect(oauth2?.scopes).toEqual([...GOOGLE_OAUTH_SCOPES]);
  });

  it('adds only the exact configured picker bridge host permission', async () => {
    resetOauthEnv();
    process.env.WXT_PICKER_BRIDGE_PUBLIC_URL =
      'https://picker.example.com/start?debug=1';

    const manifest = await getManifest();

    expect(manifest.host_permissions).toContain('https://picker.example.com/*');
    expect(manifest.host_permissions).not.toContain('https://*/*');
    expect(manifest.host_permissions).not.toContain('<all_urls>');
  });

  it('omits picker host permission for invalid or placeholder bridge URLs', async () => {
    resetOauthEnv();
    process.env.WXT_PICKER_BRIDGE_PUBLIC_URL = 'https://example.com';

    const manifest = await getManifest();

    expect(manifest.host_permissions).not.toContain('https://example.com/*');
    expect(manifest.host_permissions).not.toContain('https://*/*');
  });
});
