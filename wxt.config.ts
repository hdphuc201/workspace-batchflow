import { defineConfig } from 'wxt';

import { resolveGoogleOAuthManifestConfig } from './src/auth/config';
import { GOOGLE_API_HOST_PERMISSIONS } from './src/google/client';
import { resolvePickerBridgeBuildConfig } from './src/picker-bridge/config';

export default defineConfig({
  manifest: () => {
    const googleOAuth = resolveGoogleOAuthManifestConfig(process.env);
    const pickerBridge = resolvePickerBridgeBuildConfig(process.env);

    return {
      name: 'Workspace BatchFlow',
      description:
        'Collect and process Google Workspace files from open browser tabs.',
      version: '0.0.0',
      action: {
        default_title: 'Workspace BatchFlow',
      },
      host_permissions: [
        ...GOOGLE_API_HOST_PERMISSIONS,
        'https://docs.google.com/spreadsheets/*',
        ...(pickerBridge.hostPermission ? [pickerBridge.hostPermission] : []),
      ],
      permissions: ['identity', 'sidePanel', 'scripting', 'tabs'],
      ...(googleOAuth
        ? {
            oauth2: googleOAuth,
          }
        : {}),
    };
  },
  modules: ['@wxt-dev/module-react'],
});
