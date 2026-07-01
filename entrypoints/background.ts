import {
  resolveGoogleOAuthBuildConfig,
  type GoogleOAuthEnv,
} from '@/src/auth/config';
import { createLogger } from '@/src/background/logger';
import { registerBackgroundListeners } from '@/src/background/runtime';
import {
  resolvePickerBridgeBuildConfig,
  type PickerBridgeEnv,
} from '@/src/picker-bridge/config';

export default defineBackground(() => {
  registerBackgroundListeners({
    authConfig: resolveGoogleOAuthBuildConfig(
      import.meta.env as GoogleOAuthEnv,
    ),
    pickerBridgeConfig: resolvePickerBridgeBuildConfig(
      import.meta.env as PickerBridgeEnv,
    ),
    identity: browser.identity,
    runtime: browser.runtime,
    sidePanel: browser.sidePanel,
    scripting: browser.scripting,
    tabs: browser.tabs,
    windows: browser.windows,
    logger: createLogger({
      mode: import.meta.env.MODE,
    }),
  });
});
