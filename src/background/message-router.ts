import {
  type AuthConnectRequest,
  type AuthDisconnectRequest,
  type AuthRetryRequest,
  type AuthSnapshotResponsePayload,
  type AuthStatusRequest,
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

type BackgroundAuthService = {
  getStatus: () => Promise<AuthSnapshotResponsePayload>;
  connect: () => Promise<AuthSnapshotResponsePayload>;
  disconnect: () => Promise<AuthSnapshotResponsePayload>;
  retry: () => Promise<AuthSnapshotResponsePayload>;
};

type MessageRouterDependencies = {
  logger: Logger;
  runtime: Pick<RuntimeApi, 'getManifest' | 'lastError'>;
  tabs?: TabsApi;
  windows?: WindowsApi;
  authService?: BackgroundAuthService;
  handlers?: {
    'core/ping'?: (
      request: CorePingRequest,
    ) => Promise<CorePingResponsePayload> | CorePingResponsePayload;
    'collector/scan-tabs'?: (
      request: CollectorScanTabsRequest,
    ) =>
      | Promise<CollectorScanTabsResponsePayload>
      | CollectorScanTabsResponsePayload;
    'auth/status'?: (
      request: AuthStatusRequest,
    ) => Promise<AuthSnapshotResponsePayload> | AuthSnapshotResponsePayload;
    'auth/connect'?: (
      request: AuthConnectRequest,
    ) => Promise<AuthSnapshotResponsePayload> | AuthSnapshotResponsePayload;
    'auth/disconnect'?: (
      request: AuthDisconnectRequest,
    ) => Promise<AuthSnapshotResponsePayload> | AuthSnapshotResponsePayload;
    'auth/retry'?: (
      request: AuthRetryRequest,
    ) => Promise<AuthSnapshotResponsePayload> | AuthSnapshotResponsePayload;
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

function createDefaultAuthStatusHandler(
  dependencies: Pick<MessageRouterDependencies, 'authService'>,
) {
  return async (): Promise<AuthSnapshotResponsePayload> => {
    if (!dependencies.authService) {
      throw new MessageRequestError(
        'OAUTH_NOT_CONFIGURED',
        'Google OAuth is not configured for this build.',
      );
    }

    return dependencies.authService.getStatus();
  };
}

function createDefaultAuthConnectHandler(
  dependencies: Pick<MessageRouterDependencies, 'authService'>,
) {
  return async (): Promise<AuthSnapshotResponsePayload> => {
    if (!dependencies.authService) {
      throw new MessageRequestError(
        'OAUTH_NOT_CONFIGURED',
        'Google OAuth is not configured for this build.',
      );
    }

    return dependencies.authService.connect();
  };
}

function createDefaultAuthDisconnectHandler(
  dependencies: Pick<MessageRouterDependencies, 'authService'>,
) {
  return async (): Promise<AuthSnapshotResponsePayload> => {
    if (!dependencies.authService) {
      throw new MessageRequestError(
        'OAUTH_NOT_CONFIGURED',
        'Google OAuth is not configured for this build.',
      );
    }

    return dependencies.authService.disconnect();
  };
}

function createDefaultAuthRetryHandler(
  dependencies: Pick<MessageRouterDependencies, 'authService'>,
) {
  return async (): Promise<AuthSnapshotResponsePayload> => {
    if (!dependencies.authService) {
      throw new MessageRequestError(
        'OAUTH_NOT_CONFIGURED',
        'Google OAuth is not configured for this build.',
      );
    }

    return dependencies.authService.retry();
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
  const authStatusHandler =
    dependencies.handlers?.['auth/status'] ??
    createDefaultAuthStatusHandler(dependencies);
  const authConnectHandler =
    dependencies.handlers?.['auth/connect'] ??
    createDefaultAuthConnectHandler(dependencies);
  const authDisconnectHandler =
    dependencies.handlers?.['auth/disconnect'] ??
    createDefaultAuthDisconnectHandler(dependencies);
  const authRetryHandler =
    dependencies.handlers?.['auth/retry'] ??
    createDefaultAuthRetryHandler(dependencies);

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
      let payload:
        | AuthSnapshotResponsePayload
        | CollectorScanTabsResponsePayload
        | CorePingResponsePayload;

      switch (parsed.data.type) {
        case 'collector/scan-tabs':
          payload = await scanTabsHandler(parsed.data);
          break;
        case 'auth/status':
          payload = await authStatusHandler(parsed.data);
          break;
        case 'auth/connect':
          payload = await authConnectHandler(parsed.data);
          break;
        case 'auth/disconnect':
          payload = await authDisconnectHandler(parsed.data);
          break;
        case 'auth/retry':
          payload = await authRetryHandler(parsed.data);
          break;
        default:
          payload = await pingHandler(parsed.data);
          break;
      }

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
