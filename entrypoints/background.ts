import {
  resolveGoogleOAuthBuildConfig,
  type GoogleOAuthEnv,
} from '@/src/auth/config';
import { createLogger } from '@/src/background/logger';
import { registerBackgroundListeners } from '@/src/background/runtime';

export default defineBackground(() => {
  registerBackgroundListeners({
    authConfig: resolveGoogleOAuthBuildConfig(
      import.meta.env as GoogleOAuthEnv,
    ),
    identity: browser.identity,
    runtime: browser.runtime,
    sidePanel: browser.sidePanel,
    tabs: browser.tabs,
    windows: browser.windows,
    logger: createLogger({
      mode: import.meta.env.MODE,
    }),
  });
});
