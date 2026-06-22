import type {
  HealthMessage,
  HealthResponse,
  Logger,
  OnInstalledDetails,
  RuntimeApi,
  RuntimeMessage,
  SidePanelApi,
} from './types';

type HandlerDependencies = {
  logger: Logger;
  runtime: Pick<RuntimeApi, 'getManifest'>;
  sidePanel?: SidePanelApi;
};

function isHealthMessage(message: RuntimeMessage): message is HealthMessage {
  return (
    typeof message === 'object' &&
    message !== null &&
    message.type === 'core/ping'
  );
}

function enableSidePanel(sidePanel: SidePanelApi | undefined, logger: Logger) {
  if (!sidePanel?.setOptions) {
    logger.debug(
      'Side panel API is not available in the current background runtime.',
    );
    return;
  }

  try {
    const result = sidePanel.setOptions({
      enabled: true,
      path: 'sidepanel.html',
    });

    if (result && typeof result === 'object' && 'catch' in result) {
      void result.catch((error: unknown) => {
        logger.warn('Failed to configure side panel options.', error);
      });
    }
  } catch (error) {
    logger.warn('Failed to configure side panel options.', error);
  }
}

export function handleInstalled(
  details: OnInstalledDetails,
  dependencies: HandlerDependencies,
) {
  const { logger, runtime, sidePanel } = dependencies;

  enableSidePanel(sidePanel, logger);

  if (details.reason === 'install') {
    logger.info('Extension installed.', {
      reason: details.reason,
      version: runtime.getManifest().version,
    });
    return;
  }

  if (details.reason === 'update') {
    logger.info('Extension updated.', {
      reason: details.reason,
      version: runtime.getManifest().version,
      previousVersion: details.previousVersion ?? 'unknown',
    });
    return;
  }

  logger.info('Extension install event received.', {
    reason: details.reason,
    version: runtime.getManifest().version,
  });
}

export function handleStartup(dependencies: HandlerDependencies) {
  const { logger, runtime, sidePanel } = dependencies;

  enableSidePanel(sidePanel, logger);
  logger.info('Background startup event handled.', {
    version: runtime.getManifest().version,
  });
}

export function handleMessage(
  message: RuntimeMessage,
  dependencies: HandlerDependencies,
): HealthResponse | undefined {
  if (!isHealthMessage(message)) {
    return undefined;
  }

  dependencies.logger.debug('Received background health check message.', {
    type: message.type,
  });

  return {
    status: 'ok',
    version: dependencies.runtime.getManifest().version,
  };
}
