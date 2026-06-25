import {
  type AuthConnectRequest,
  type AuthDisconnectRequest,
  type AuthRetryRequest,
  type AuthSnapshotResponsePayload,
  type AuthStatusRequest,
  MessageRequestError,
  type CollectorScanTabsRequest,
  type CollectorScanTabsResponsePayload,
  type ExplorerResolveFileRequest,
  type ExplorerResolveFileResponsePayload,
  type PickerSelectFilesRequest,
  createErrorResponse,
  createSuccessResponse,
  parseRuntimeMessageRequest,
  serializeMessageError,
  type CorePingRequest,
  type CorePingResponsePayload,
  type RuntimeMessageResponse,
} from '../messaging/contracts';
import { TabScanError, createTabScanner } from '../collector/tab-scan';
import { createDriveMetadataResolver } from '../drive/metadata';
import { createGoogleApiClient } from '../google/client';
import { createDocsTabsResolver } from '../docs/tabs';
import { createPickerBridgeClient } from '../picker-bridge/client';
import { createSheetsStructureResolver } from '../sheets/structure';
import { createSlidesStructureResolver } from '../slides/structure';
import type {
  FileSelectionResult,
  FileSelectionSuccess,
} from '../explorer/file-selection';

import type {
  Logger,
  PickerBridgeConfig,
  RuntimeApi,
  TabsApi,
  WindowsApi,
} from './types';

type BackgroundAuthService = {
  getStatus: () => Promise<AuthSnapshotResponsePayload>;
  connect: () => Promise<AuthSnapshotResponsePayload>;
  disconnect: () => Promise<AuthSnapshotResponsePayload>;
  retry: () => Promise<AuthSnapshotResponsePayload>;
  getAccessToken: (options?: {
    interactive?: boolean;
    invalidateCachedToken?: boolean;
  }) => Promise<{ token: string }>;
  invalidateToken: (token: string) => Promise<void>;
};

type MessageRouterDependencies = {
  logger: Logger;
  runtime: Pick<RuntimeApi, 'getManifest' | 'id' | 'lastError'>;
  tabs?: TabsApi;
  windows?: WindowsApi;
  authService?: BackgroundAuthService;
  pickerBridgeConfig?: PickerBridgeConfig;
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
    'picker/select-files'?: (
      request: PickerSelectFilesRequest,
    ) => Promise<FileSelectionResult> | FileSelectionResult;
    'explorer/resolve-file'?: (
      request: ExplorerResolveFileRequest,
    ) =>
      | Promise<ExplorerResolveFileResponsePayload>
      | ExplorerResolveFileResponsePayload;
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

function createDefaultPickerSelectFilesHandler(
  dependencies: Pick<
    MessageRouterDependencies,
    'logger' | 'pickerBridgeConfig' | 'runtime' | 'tabs'
  >,
) {
  return async (): Promise<FileSelectionResult> => {
    const bridgeUrl = dependencies.pickerBridgeConfig?.publicUrl?.trim();
    const extensionId = dependencies.runtime.id?.trim();

    if (!bridgeUrl || !extensionId) {
      throw new MessageRequestError(
        'OAUTH_NOT_CONFIGURED',
        'Picker bridge is not configured for this build.',
      );
    }

    const pickerBridgeClient = createPickerBridgeClient({
      bridgeUrl,
      extensionId,
      logger: dependencies.logger,
    });
    const session = await pickerBridgeClient.createSession();

    if (dependencies.tabs?.create) {
      await dependencies.tabs.create({
        active: true,
        url: session.startUrl,
      });
    }

    const selection = await pickerBridgeClient.waitForSelection(session, {
      timeoutMs: 120000,
      pollIntervalMs: 1000,
    });

    switch (selection.status) {
      case 'selected':
        return {
          error: null,
          files: [...('files' in selection ? selection.files : [])],
          ok: true,
        };
      case 'cancelled':
        return {
          error: {
            code: 'cancelled',
            message: 'Picker selection was cancelled.',
          },
          files: [],
          ok: false,
        };
      case 'expired':
        return {
          error: {
            code: 'expired',
            message: 'Picker selection expired.',
          },
          files: [],
          ok: false,
        };
      default:
        return {
          error: {
            code: 'failed',
            message: 'Picker selection failed.',
          },
          files: [],
          ok: false,
        };
    }
  };
}

function createDefaultExplorerResolveFileHandler(
  dependencies: Pick<MessageRouterDependencies, 'authService' | 'logger'>,
) {
  return async (
    request: ExplorerResolveFileRequest,
  ): Promise<ExplorerResolveFileResponsePayload> => {
    if (!dependencies.authService) {
      throw new MessageRequestError(
        'OAUTH_NOT_CONFIGURED',
        'Google OAuth is not configured for this build.',
      );
    }

    const apiClient = createGoogleApiClient({
      auth: {
        async getAccessToken(options) {
          const tokenResult = await dependencies.authService!.getAccessToken({
            interactive: options?.interactive,
            invalidateCachedToken: options?.invalidateCachedToken,
          });

          return { token: tokenResult.token };
        },
        invalidateToken: (token: string) =>
          dependencies.authService!.invalidateToken(token),
      },
      logger: dependencies.logger,
    });
    const driveResolver = createDriveMetadataResolver({
      apiClient,
      logger: dependencies.logger,
    });
    const drive = await driveResolver.resolveFile({
      fileId: request.payload.fileId,
      resourceKey: request.payload.resourceKey,
      source: request.payload.source,
    });

    let structure: ExplorerResolveFileResponsePayload['structure'] | null =
      null;

    if (drive.ok) {
      switch (drive.metadata.kind) {
        case 'google-docs': {
          const docsResolver = createDocsTabsResolver({
            apiClient,
            logger: dependencies.logger,
          });
          const result = await docsResolver.resolveStructure({
            file: {
              fileId: drive.metadata.fileId,
              isReadOnly: drive.metadata.isReadOnly,
            },
            sourceUrl: request.payload.sourceUrl,
          });
          structure = {
            error: result.ok ? null : result.error,
            kind: 'google-docs',
            ok: result.ok,
            structure: result.ok ? result.structure : null,
          };
          break;
        }
        case 'google-sheets': {
          const sheetsResolver = createSheetsStructureResolver({
            apiClient,
            logger: dependencies.logger,
          });
          const result = await sheetsResolver.resolveStructure({
            file: {
              fileId: drive.metadata.fileId,
              isReadOnly: drive.metadata.isReadOnly,
            },
            sourceUrl: request.payload.sourceUrl,
          });
          structure = {
            error: result.ok ? null : result.error,
            kind: 'google-sheets',
            ok: result.ok,
            structure: result.ok ? result.structure : null,
          };
          break;
        }
        case 'google-slides': {
          const slidesResolver = createSlidesStructureResolver({
            apiClient,
            logger: dependencies.logger,
          });
          const result = await slidesResolver.resolveStructure({
            file: {
              fileId: drive.metadata.fileId,
              isReadOnly: drive.metadata.isReadOnly,
            },
            sourceUrl: request.payload.sourceUrl,
          });
          structure = {
            error: result.ok ? null : result.error,
            kind: 'google-slides',
            ok: result.ok,
            structure: result.ok ? result.structure : null,
          };
          break;
        }
        default:
          structure = null;
          break;
      }
    }

    return {
      drive,
      structure,
    };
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
  const pickerSelectFilesHandler =
    dependencies.handlers?.['picker/select-files'] ??
    createDefaultPickerSelectFilesHandler(dependencies);
  const explorerResolveFileHandler =
    dependencies.handlers?.['explorer/resolve-file'] ??
    createDefaultExplorerResolveFileHandler(dependencies);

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
        | CorePingResponsePayload
        | FileSelectionSuccess
        | ExplorerResolveFileResponsePayload;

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
        case 'picker/select-files': {
          const pickerResult = await pickerSelectFilesHandler(parsed.data);
          if (!pickerResult.ok) {
            return createErrorResponse(
              parsed.data.requestId,
              pickerResult.error.code === 'cancelled'
                ? 'CANCELLED'
                : pickerResult.error.code === 'expired'
                  ? 'REQUEST_TIMEOUT'
                  : pickerResult.error.code === 'not-configured'
                    ? 'OAUTH_NOT_CONFIGURED'
                    : 'INTERNAL_ERROR',
              pickerResult.error.message,
            );
          }

          return createSuccessResponse(parsed.data, pickerResult);
        }
        case 'explorer/resolve-file':
          payload = await explorerResolveFileHandler(parsed.data);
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
