import { defineConfig } from 'wxt';

export default defineConfig({
  manifest: {
    name: 'Workspace BatchFlow',
    description:
      'Collect and process Google Workspace files from open browser tabs.',
    version: '0.0.0',
  },
  modules: ['@wxt-dev/module-react'],
});
