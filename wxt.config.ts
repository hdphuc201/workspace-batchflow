import { defineConfig } from 'wxt';

import { resolveGoogleOAuthBuildConfig } from './src/auth/config';
import { GOOGLE_API_HOST_PERMISSIONS } from './src/google/client';

const googleOAuth = resolveGoogleOAuthBuildConfig(process.env);

if (googleOAuth.source === 'invalid') {
  throw new Error(
    'Invalid Google OAuth client ID. Use a *.apps.googleusercontent.com value or leave it empty for mock/unconfigured builds.',
  );
}

export default defineConfig({
  manifest: {
    name: 'Workspace BatchFlow',
    description:
      'Collect and process Google Workspace files from open browser tabs.',
    version: '0.0.0',
    action: {
      default_title: 'Workspace BatchFlow',
    },
    host_permissions: [...GOOGLE_API_HOST_PERMISSIONS],
    permissions: ['sidePanel', 'tabs', 'identity'],
    ...(googleOAuth.clientId
      ? {
          oauth2: {
            client_id: googleOAuth.clientId,
            scopes: [...googleOAuth.scopes],
          },
        }
      : {}),
  },
  modules: ['@wxt-dev/module-react'],
});
