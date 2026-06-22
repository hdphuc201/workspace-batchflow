import { createLogger } from './logger';
import { handleInstalled, handleStartup } from './handlers';
import { createBackgroundMessageRouter } from './message-router';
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
    sendResponse: (response: unknown) => void,
  ) => boolean;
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
  const routeMessage = createBackgroundMessageRouter(dependencies);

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
      void routeMessage(message)
        .then((response) => {
          sendResponse(response);
        })
        .catch((error: unknown) => {
          logger.error('Background message listener failed.', error);
        });

      return true;
    },
  };
}

export function registerBackgroundListeners(bindings: BackgroundBindings) {
  const listeners = createBackgroundListeners(bindings);

  bindings.runtime.onInstalled.addListener(listeners.onInstalled);
  bindings.runtime.onStartup?.addListener(listeners.onStartup);
  bindings.runtime.onMessage.addListener(listeners.onMessage);

  return {
    listeners,
    dispose() {
      bindings.runtime.onInstalled.removeListener?.(listeners.onInstalled);
      bindings.runtime.onStartup?.removeListener?.(listeners.onStartup);
      bindings.runtime.onMessage.removeListener?.(listeners.onMessage);
    },
  };
}
