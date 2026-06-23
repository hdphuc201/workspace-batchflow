import { createLogger } from '@/src/background/logger';
import { registerBackgroundListeners } from '@/src/background/runtime';

export default defineBackground(() => {
  registerBackgroundListeners({
    runtime: browser.runtime,
    sidePanel: browser.sidePanel,
    tabs: browser.tabs,
    windows: browser.windows,
    logger: createLogger({
      mode: import.meta.env.MODE,
    }),
  });
});
