import { createLogger } from './logger';
import { handleInstalled, handleMessage, handleStartup } from './handlers';
import type { Logger, RuntimeApi, SidePanelApi } from './types';

type BackgroundBindings = {
  runtime: RuntimeApi;
  sidePanel?: SidePanelApi;
  logger?: Logger;
};

type BackgroundListeners = {
  onInstalled: (
    details: Parameters<RuntimeApi['onInstalled']['addListener']>[0] extends (
      ...args: infer T
    ) => unknown
      ? T[0]
      : never,
  ) => void;
  onStartup: () => void;
  onMessage: (
    message: Parameters<RuntimeApi['onMessage']['addListener']>[0] extends (
      ...args: infer T
    ) => unknown
      ? T[0]
      : never,
    sender: unknown,
    sendResponse: (response: ReturnType<typeof handleMessage>) => void,
  ) => void;
};

export function createBackgroundListeners(
  bindings: BackgroundBindings,
): BackgroundListeners {
  const logger =
    bindings.logger ??
    createLogger({
      mode: import.meta.env.MODE,
    });

  const dependencies = {
    logger,
    runtime: bindings.runtime,
    sidePanel: bindings.sidePanel,
  };

  return {
    onInstalled(details) {
      try {
        handleInstalled(details, dependencies);
      } catch (error) {
        logger.error('Background install handler failed.', error);
      }
    },
    onStartup() {
      try {
        handleStartup(dependencies);
      } catch (error) {
        logger.error('Background startup handler failed.', error);
      }
    },
    onMessage(message, _sender, sendResponse) {
      try {
        const response = handleMessage(message, dependencies);
        if (response) {
          sendResponse(response);
        }
      } catch (error) {
        logger.error('Background message handler failed.', error);
      }
    },
  };
}

export function registerBackgroundListeners(bindings: BackgroundBindings) {
  const listeners = createBackgroundListeners(bindings);

  bindings.runtime.onInstalled.addListener(listeners.onInstalled);
  bindings.runtime.onStartup?.addListener(listeners.onStartup);
  bindings.runtime.onMessage.addListener(listeners.onMessage);

  return listeners;
}
