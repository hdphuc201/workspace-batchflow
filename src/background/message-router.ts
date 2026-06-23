import {
  MessageRequestError,
  type CollectorScanTabsRequest,
  type CollectorScanTabsResponsePayload,
  createErrorResponse,
  createSuccessResponse,
  parseRuntimeMessageRequest,
  serializeMessageError,
  type CorePingRequest,
  type CorePingResponsePayload,
  type RuntimeMessageResponse,
} from '../messaging/contracts';
import { TabScanError, createTabScanner } from '../collector/tab-scan';

import type { Logger, RuntimeApi, TabsApi, WindowsApi } from './types';

type MessageRouterDependencies = {
  logger: Logger;
  runtime: Pick<RuntimeApi, 'getManifest' | 'lastError'>;
  tabs?: TabsApi;
  windows?: WindowsApi;
  handlers?: {
    'core/ping'?: (
      request: CorePingRequest,
    ) => Promise<CorePingResponsePayload> | CorePingResponsePayload;
    'collector/scan-tabs'?: (
      request: CollectorScanTabsRequest,
    ) =>
      | Promise<CollectorScanTabsResponsePayload>
      | CollectorScanTabsResponsePayload;
  };
};

function createDefaultPingHandler(
  dependencies: Pick<MessageRouterDependencies, 'logger' | 'runtime'>,
) {
  return async (request: CorePingRequest): Promise<CorePingResponsePayload> => {
    dependencies.logger.debug('Received background health check message.', {
      type: request.type,
    });

    return {
      status: 'ok',
      version: dependencies.runtime.getManifest().version,
    };
  };
}

function createDefaultScanTabsHandler(
  dependencies: Pick<
    MessageRouterDependencies,
    'logger' | 'runtime' | 'tabs' | 'windows'
  >,
) {
  return async (
    request: CollectorScanTabsRequest,
  ): Promise<CollectorScanTabsResponsePayload> => {
    if (!dependencies.tabs || !dependencies.windows) {
      throw new MessageRequestError(
        'INTERNAL_ERROR',
        'Browser tab scan is unavailable.',
      );
    }

    try {
      return await createTabScanner({
        runtime: dependencies.runtime,
        tabs: dependencies.tabs,
        windows: dependencies.windows,
      }).scanTabs(request.payload);
    } catch (error) {
      dependencies.logger.warn('Browser tab scan failed.', error);

      throw new MessageRequestError(
        'INTERNAL_ERROR',
        error instanceof TabScanError
          ? 'Browser tab scan failed.'
          : 'Request failed.',
      );
    }
  };
}

export function createBackgroundMessageRouter(
  dependencies: MessageRouterDependencies,
) {
  const pingHandler =
    dependencies.handlers?.['core/ping'] ??
    createDefaultPingHandler(dependencies);
  const scanTabsHandler =
    dependencies.handlers?.['collector/scan-tabs'] ??
    createDefaultScanTabsHandler(dependencies);

  return async function routeMessage(
    input: unknown,
  ): Promise<RuntimeMessageResponse> {
    const parsed = parseRuntimeMessageRequest(input);

    if (!parsed.success) {
      return createErrorResponse(
        parsed.error.requestId,
        parsed.error.code,
        parsed.error.message,
      );
    }

    try {
      const payload =
        parsed.data.type === 'collector/scan-tabs'
          ? await scanTabsHandler(parsed.data)
          : await pingHandler(parsed.data);

      return createSuccessResponse(parsed.data, payload);
    } catch (error) {
      dependencies.logger.error('Background message handler failed.', error);

      const serializedError =
        error instanceof MessageRequestError
          ? serializeMessageError(error)
          : createErrorResponse(
              parsed.data.requestId,
              'INTERNAL_ERROR',
              serializeMessageError(error).message,
            ).error;

      return createErrorResponse(
        parsed.data.requestId,
        serializedError.code,
        serializedError.message,
      );
    }
  };
}
