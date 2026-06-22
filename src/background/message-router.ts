import {
  MessageRequestError,
  createErrorResponse,
  createSuccessResponse,
  parseRuntimeMessageRequest,
  serializeMessageError,
  type CorePingRequest,
  type CorePingResponsePayload,
  type RuntimeMessageResponse,
} from '../messaging/contracts';

import type { Logger, RuntimeApi } from './types';

type MessageRouterDependencies = {
  logger: Logger;
  runtime: Pick<RuntimeApi, 'getManifest'>;
  handlers?: {
    'core/ping'?: (
      request: CorePingRequest,
    ) => Promise<CorePingResponsePayload> | CorePingResponsePayload;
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

export function createBackgroundMessageRouter(
  dependencies: MessageRouterDependencies,
) {
  const pingHandler =
    dependencies.handlers?.['core/ping'] ??
    createDefaultPingHandler(dependencies);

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
      const payload = await pingHandler(parsed.data);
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
