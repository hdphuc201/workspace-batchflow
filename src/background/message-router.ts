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
  type ExplorerResolution,
} from '../messaging/contracts';
import { TabScanError, createTabScanner } from '../collector/tab-scan';
import { parseWorkspaceUrl } from '../collector/url-parser';
import {
  GOOGLE_PICKER_SCOPE,
  GOOGLE_PRODUCT_RESOLVER_SCOPES,
} from '../auth/config';
import { createDriveMetadataResolver } from '../drive/metadata';
import { createGoogleApiClient } from '../google/client';
import { createDocsTabsResolver } from '../docs/tabs';
import {
  createOfficeStructureResolver,
  enrichOfficeWorksheetLinks,
  isOfficeFileKind,
} from '../office/resolve';
import { createPickerBridgeClient } from '../picker-bridge/client';
import { createSheetsEditorLinkCapture } from '../sheets/editor-links';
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
    scopes?: readonly string[];
  }) => Promise<{ token: string }>;
  invalidateToken: (token: string) => Promise<void>;
};

type MessageRouterDependencies = {
  logger: Logger;
  runtime: Pick<RuntimeApi, 'getManifest' | 'id' | 'lastError'>;
  scripting?: typeof browser.scripting;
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

type WorkspaceFileKind =
  | 'google-docs'
  | 'google-sheets'
  | 'google-slides'
  | 'office-docx'
  | 'office-pptx'
  | 'office-xlsx';

function resolveWorkspaceScope(
  kind: 'google-docs' | 'google-sheets' | 'google-slides',
) {
  switch (kind) {
    case 'google-docs':
      return GOOGLE_PRODUCT_RESOLVER_SCOPES['google-docs'];
    case 'google-sheets':
      return GOOGLE_PRODUCT_RESOLVER_SCOPES['google-sheets'];
    case 'google-slides':
      return GOOGLE_PRODUCT_RESOLVER_SCOPES['google-slides'];
  }
}

function createExplorerResolution(
  mode: ExplorerResolution['mode'],
  status: ExplorerResolution['status'],
  message: string | null,
): ExplorerResolution {
  return {
    mode,
    status,
    message,
  };
}

function mapBrowserResolutionStatus(errorCode: string) {
  switch (errorCode) {
    case 'download-disabled':
    case 'download_disabled':
      return 'download-disabled';
    case 'api_key_misconfigured':
      return 'configuration-error';
    case 'resource_key_required':
      return 'resource-key-required';
    case 'office_public_ready':
      return 'office-public';
    case 'office-authorization-required':
    case 'office_authorization_required':
      return 'office-authorization-required';
    case 'office-file-too-large':
    case 'office_file_too_large':
      return 'office-file-too-large';
    case 'office-public':
      return 'office-public';
    case 'office-authorized':
      return 'office-authorized';
    case 'unsupported-file-type':
      return 'unsupported-file-type';
    case 'unsupported-or-corrupted-office-file':
    case 'corrupted_office_file':
      return 'unsupported-or-corrupted-office-file';
    case 'insufficient-scope':
      return 'additional-oauth-consent-required';
    case 'authorization-required':
      return 'sign-in-required';
    case 'auth-required':
    case 'auth-denied':
    case 'auth-cancelled':
    case 'token-expired':
    case 'oauth-not-configured':
    case 'oauth-client-mismatch':
    case 'network-error':
    case 'unknown':
      return 'sign-in-required';
    case 'not-found':
      return 'file-not-found';
    case 'permission-denied':
      return 'permission-denied';
    case 'rate-limited':
    case 'quota-exceeded':
      return 'bridge-unavailable';
    case 'invalid-response':
      return 'bridge-unavailable';
    case 'file-not-public':
    case 'not_public':
      return 'file-not-public';
    case 'not_found':
      return 'file-not-found';
    case 'bridge-unavailable':
      return 'bridge-unavailable';
    case 'unsupported-url':
      return 'unsupported-url';
    case 'INSUFFICIENT_SCOPE':
      return 'additional-oauth-consent-required';
    case 'AUTH_REQUIRED':
    case 'AUTH_DENIED':
    case 'AUTH_CANCELLED':
    case 'TOKEN_EXPIRED':
    case 'OAUTH_NOT_CONFIGURED':
    case 'OAUTH_CLIENT_MISMATCH':
    case 'NETWORK_ERROR':
    case 'UNKNOWN':
      return 'sign-in-required';
    case 'FILE_NOT_FOUND':
      return 'file-not-found';
    case 'GOOGLE_API_ERROR':
      return 'permission-denied';
    default:
      return 'permission-denied';
  }
}

function mapBrowserDriveErrorCode(errorCode: string) {
  switch (errorCode) {
    case 'download-disabled':
    case 'download_disabled':
      return 'permission-denied';
    case 'office-authorization-required':
    case 'office_authorization_required':
      return 'authorization-required';
    case 'office-file-too-large':
    case 'office_file_too_large':
      return 'invalid-response';
    case 'api_key_misconfigured':
      return 'invalid-response';
    case 'resource_key_required':
      return 'invalid-response';
    case 'office_public_ready':
    case 'office-public':
    case 'office-authorized':
      return 'invalid-response';
    case 'unsupported-file-type':
      return 'invalid-response';
    case 'unsupported-or-corrupted-office-file':
    case 'corrupted_office_file':
      return 'invalid-response';
    case 'insufficient-scope':
      return 'insufficient-scope';
    case 'authorization-required':
      return 'authorization-required';
    case 'auth-required':
    case 'auth-denied':
    case 'auth-cancelled':
    case 'token-expired':
    case 'oauth-not-configured':
    case 'oauth-client-mismatch':
    case 'network-error':
    case 'unknown':
      return 'auth-required';
    case 'not-found':
      return 'not-found';
    case 'permission-denied':
      return 'permission-denied';
    case 'rate-limited':
    case 'quota-exceeded':
      return 'rate-limited';
    case 'invalid-response':
      return 'invalid-response';
    case 'file-not-public':
    case 'not_public':
    case 'bridge-unavailable':
    case 'unsupported-url':
      return 'auth-required';
    case 'not_found':
      return 'not-found';
    case 'INSUFFICIENT_SCOPE':
      return 'insufficient-scope';
    case 'FILE_NOT_FOUND':
      return 'not-found';
    case 'GOOGLE_API_ERROR':
      return 'permission-denied';
    case 'AUTH_REQUIRED':
    case 'AUTH_DENIED':
    case 'AUTH_CANCELLED':
    case 'TOKEN_EXPIRED':
    case 'OAUTH_NOT_CONFIGURED':
    case 'OAUTH_CLIENT_MISMATCH':
    case 'NETWORK_ERROR':
    case 'UNKNOWN':
    default:
      return 'auth-required';
  }
}

function mapBrowserPublicResolutionStatus(errorCode: string) {
  switch (errorCode) {
    case 'office_authorization_required':
      return 'office-authorization-required';
    case 'download-disabled':
    case 'download_disabled':
      return 'download-disabled';
    case 'office-file-too-large':
    case 'office_file_too_large':
      return 'office-file-too-large';
    case 'office-public':
    case 'office_public_ready':
      return 'office-public';
    case 'api_key_misconfigured':
      return 'configuration-error';
    case 'resource_key_required':
      return 'resource-key-required';
    case 'unsupported-file-type':
      return 'unsupported-file-type';
    case 'unsupported-or-corrupted-office-file':
    case 'corrupted_office_file':
      return 'unsupported-or-corrupted-office-file';
    case 'bridge-unavailable':
      return 'bridge-unavailable';
    case 'file-not-found':
    case 'not_found':
      return 'file-not-found';
    case 'file-not-public':
    case 'not_public':
      return 'file-not-public';
    case 'permission-denied':
      return 'permission-denied';
    case 'unsupported-url':
      return 'unsupported-url';
    case 'invalid-response':
    case 'rate-limited':
    case 'quota-exceeded':
    default:
      return 'bridge-unavailable';
  }
}

function mapBrowserPublicDriveErrorCode(errorCode: string) {
  switch (errorCode) {
    case 'office_authorization_required':
      return 'authorization-required';
    case 'download-disabled':
    case 'download_disabled':
      return 'permission-denied';
    case 'office-file-too-large':
    case 'office_file_too_large':
      return 'invalid-response';
    case 'office-public':
    case 'office_public_ready':
      return 'invalid-response';
    case 'api_key_misconfigured':
    case 'resource_key_required':
      return 'invalid-response';
    case 'unsupported-file-type':
      return 'invalid-response';
    case 'unsupported-or-corrupted-office-file':
    case 'corrupted_office_file':
      return 'invalid-response';
    case 'bridge-unavailable':
    case 'invalid-response':
      return 'invalid-response';
    case 'file-not-found':
    case 'not_found':
      return 'not-found';
    case 'file-not-public':
    case 'not_public':
    case 'permission-denied':
      return 'permission-denied';
    case 'rate-limited':
    case 'quota-exceeded':
      return 'rate-limited';
    case 'unsupported-url':
    default:
      return 'invalid-response';
  }
}

function createSyntheticDriveMetadata(
  fileId: string,
  kind: WorkspaceFileKind,
  sourceUrl?: string,
  options?: {
    name?: string;
    webViewLink?: string | null;
  },
) {
  const mimeType =
    kind === 'google-docs'
      ? 'application/vnd.google-apps.document'
      : kind === 'google-sheets'
        ? 'application/vnd.google-apps.spreadsheet'
        : kind === 'google-slides'
          ? 'application/vnd.google-apps.presentation'
          : kind === 'office-docx'
            ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
            : kind === 'office-pptx'
              ? 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
              : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  return {
    capabilities: {
      canCopy: true,
      canDownload: kind.startsWith('office-'),
      canEdit: false,
      canModifyContent: false,
      canShare: false,
    },
    fileId,
    isReadOnly: true,
    isSharedDriveItem: false,
    kind,
    mimeType,
    modifiedTime: null,
    name:
      options?.name ??
      (sourceUrl
        ? (new URL(sourceUrl).pathname.split('/').pop() ?? fileId)
        : fileId),
    revisionId: null,
    sizeBytes: null,
    shortcut: null,
    sourceFileId: fileId,
    sourceMimeType: mimeType,
    sourceName: options?.name ?? fileId,
    webViewLink: options?.webViewLink ?? sourceUrl ?? null,
  };
}

function createDefaultExplorerResolveFileHandler(
  dependencies: Pick<
    MessageRouterDependencies,
    | 'authService'
    | 'logger'
    | 'pickerBridgeConfig'
    | 'runtime'
    | 'scripting'
    | 'tabs'
  >,
) {
  return async (
    request: ExplorerResolveFileRequest,
  ): Promise<ExplorerResolveFileResponsePayload> => {
    const parsedUrl = request.payload.sourceUrl
      ? parseWorkspaceUrl(request.payload.sourceUrl)
      : null;
    const resolvedResourceKey =
      request.payload.resourceKey ?? parsedUrl?.resourceKey;
    const browserKind =
      request.payload.source === 'browser-tab' &&
      parsedUrl &&
      parsedUrl.fileType !== 'unsupported' &&
      (parsedUrl.fileType === 'google-docs' ||
        parsedUrl.fileType === 'google-sheets' ||
        parsedUrl.fileType === 'google-slides')
        ? parsedUrl.fileType
        : null;

    const createAuthedApiClient = (defaultScopes: readonly string[]) =>
      createGoogleApiClient({
        auth: {
          async getAccessToken(options) {
            const tokenResult = await dependencies.authService!.getAccessToken({
              interactive: options?.interactive,
              invalidateCachedToken: options?.invalidateCachedToken,
              scopes: options?.scopes ?? defaultScopes,
            });

            return { token: tokenResult.token };
          },
          invalidateToken: (token: string) =>
            dependencies.authService!.invalidateToken(token),
        },
        logger: dependencies.logger,
      });

    const captureOfficeWorksheetLinks =
      dependencies.tabs && dependencies.scripting
        ? createSheetsEditorLinkCapture({
            scripting: dependencies.scripting,
            tabs: dependencies.tabs,
          })
        : null;

    async function maybeEnrichOfficeWorksheetLinks(
      sourceUrl: string | undefined,
      structure:
        | ExplorerResolveFileResponsePayload['structure']
        | null
        | undefined,
    ) {
      if (
        !structure ||
        !structure.ok ||
        structure.kind !== 'office-xlsx' ||
        !captureOfficeWorksheetLinks ||
        !sourceUrl
      ) {
        return structure ?? null;
      }

      const captureResult = await captureOfficeWorksheetLinks(sourceUrl);
      if (!captureResult?.ok || captureResult.worksheets.length === 0) {
        return structure;
      }

      return {
        ...structure,
        structure: enrichOfficeWorksheetLinks(
          structure.structure as Parameters<
            typeof enrichOfficeWorksheetLinks
          >[0],
          captureResult.worksheets,
        ),
      };
    }

    if (browserKind) {
      const browserFileId = parsedUrl?.fileId ?? request.payload.fileId;
      const scope = resolveWorkspaceScope(browserKind);
      const bridgeUrl = dependencies.pickerBridgeConfig?.publicUrl?.trim();
      const extensionId = dependencies.runtime.id?.trim();
      const publicResult =
        bridgeUrl && extensionId
          ? await createPickerBridgeClient({
              bridgeUrl,
              extensionId,
              logger: dependencies.logger,
            }).resolvePublicWorkspaceFile({
              fileId: browserFileId,
              kind: browserKind,
              resourceKey: resolvedResourceKey,
              sourceUrl: request.payload.sourceUrl,
            })
          : null;

      if (publicResult?.ok) {
        const structure = await maybeEnrichOfficeWorksheetLinks(
          request.payload.sourceUrl,
          publicResult.structure
            ? {
                error: null,
                kind: publicResult.file.kind,
                ok: true,
                structure: publicResult.structure,
              }
            : null,
        );

        return {
          drive: {
            error: null,
            metadata: createSyntheticDriveMetadata(
              browserFileId,
              publicResult.file.kind,
              request.payload.sourceUrl,
              {
                name: publicResult.file.title,
                webViewLink: publicResult.file.webViewLink,
              },
            ),
            ok: true,
            reference: {
              fileId: browserFileId,
              source: request.payload.source,
              resourceKey: resolvedResourceKey,
            },
          },
          resolution: createExplorerResolution(
            'public',
            publicResult.file.kind.startsWith('office-')
              ? 'office-public'
              : 'public-file',
            null,
          ),
          structure,
        };
      }

      const productApiClient = dependencies.authService
        ? createAuthedApiClient([scope])
        : null;
      const authenticated = productApiClient
        ? await (async () => {
            switch (browserKind) {
              case 'google-docs':
                return createDocsTabsResolver({
                  apiClient: productApiClient,
                  logger: dependencies.logger,
                }).resolveStructure({
                  file: {
                    fileId: browserFileId,
                    isReadOnly: true,
                  },
                  sourceUrl: request.payload.sourceUrl,
                });
              case 'google-sheets':
                return createSheetsStructureResolver({
                  apiClient: productApiClient,
                  logger: dependencies.logger,
                }).resolveStructure({
                  file: {
                    fileId: browserFileId,
                    isReadOnly: true,
                  },
                  sourceUrl: request.payload.sourceUrl,
                });
              case 'google-slides':
                return createSlidesStructureResolver({
                  apiClient: productApiClient,
                  logger: dependencies.logger,
                }).resolveStructure({
                  file: {
                    fileId: browserFileId,
                    isReadOnly: true,
                  },
                  sourceUrl: request.payload.sourceUrl,
                });
            }
          })()
        : null;
      if (authenticated?.ok) {
        const structure = await maybeEnrichOfficeWorksheetLinks(
          request.payload.sourceUrl,
          {
            error: null,
            kind: browserKind,
            ok: true,
            structure: authenticated.structure,
          },
        );

        return {
          drive: {
            error: null,
            metadata: createSyntheticDriveMetadata(
              browserFileId,
              browserKind,
              request.payload.sourceUrl,
            ),
            ok: true,
            reference: {
              fileId: browserFileId,
              source: request.payload.source,
              resourceKey: resolvedResourceKey,
            },
          },
          resolution: createExplorerResolution(
            'authenticated',
            'authenticated-accessible',
            null,
          ),
          structure,
        };
      }

      const officeCandidate =
        authenticated?.error.code === 'unsupported-file-type';
      const driveApiClient = dependencies.authService
        ? createAuthedApiClient([GOOGLE_PICKER_SCOPE])
        : null;
      const officeAuthorizedDrive =
        officeCandidate && driveApiClient
          ? await createDriveMetadataResolver({
              apiClient: driveApiClient,
              logger: dependencies.logger,
            }).resolveFile({
              fileId: browserFileId,
              resourceKey: resolvedResourceKey,
              source: request.payload.source,
            })
          : null;
      const officeAuthorizedStructure =
        officeAuthorizedDrive?.ok &&
        isOfficeFileKind(officeAuthorizedDrive.metadata.kind)
          ? await createOfficeStructureResolver({
              apiClient: driveApiClient!,
              logger: dependencies.logger,
            }).resolveStructure({
              file: officeAuthorizedDrive.metadata,
            })
          : null;

      if (officeAuthorizedDrive?.ok && officeAuthorizedStructure?.ok) {
        const structure = await maybeEnrichOfficeWorksheetLinks(
          request.payload.sourceUrl,
          {
            error: null,
            kind: officeAuthorizedStructure.structure.kind,
            ok: true,
            structure: officeAuthorizedStructure.structure,
          },
        );

        return {
          drive: officeAuthorizedDrive,
          resolution: createExplorerResolution(
            'picker',
            'office-authorized',
            null,
          ),
          structure,
        };
      }

      const authStatus = authenticated
        ? mapBrowserResolutionStatus(authenticated.error.code)
        : null;
      const officeDriveStatus = officeAuthorizedDrive?.ok
        ? null
        : officeAuthorizedDrive && officeAuthorizedDrive.error
          ? mapBrowserResolutionStatus(officeAuthorizedDrive.error.code)
          : null;
      const officeStructureStatus =
        officeAuthorizedStructure && !officeAuthorizedStructure.ok
          ? mapBrowserResolutionStatus(officeAuthorizedStructure.error.code)
          : null;
      const publicStatus = publicResult
        ? mapBrowserPublicResolutionStatus(publicResult.error.code)
        : null;
      const officeAuthorizationRequired =
        publicResult?.error.code === 'office_authorization_required' ||
        (officeCandidate &&
          publicResult?.error.code === 'not_public' &&
          (officeDriveStatus === 'sign-in-required' ||
            officeAuthorizedDrive?.error?.code === 'authorization-required' ||
            officeAuthorizedDrive?.error?.code === 'not-found' ||
            officeDriveStatus === 'file-not-found' ||
            officeDriveStatus === null));
      const resolutionStatus = officeAuthorizationRequired
        ? 'office-authorization-required'
        : !dependencies.authService &&
            (publicResult?.error.code === 'file-not-public' ||
              publicResult?.error.code === 'not_public')
          ? 'sign-in-required'
          : officeStructureStatus &&
              officeStructureStatus !== 'sign-in-required'
            ? officeStructureStatus
            : officeDriveStatus && officeDriveStatus !== 'sign-in-required'
              ? officeDriveStatus
              : authStatus && authStatus !== 'sign-in-required'
                ? authStatus
                : publicStatus && publicStatus !== 'bridge-unavailable'
                  ? publicStatus
                  : (officeStructureStatus ??
                    officeDriveStatus ??
                    authStatus ??
                    publicStatus ??
                    'bridge-unavailable');
      const resolutionMessage = officeAuthorizationRequired
        ? 'Authorize this Office file with Picker before resolving its internal structure.'
        : officeAuthorizedStructure && !officeAuthorizedStructure.ok
          ? officeAuthorizedStructure.error.message
          : officeAuthorizedDrive &&
              !officeAuthorizedDrive.ok &&
              officeAuthorizedDrive.error
            ? officeAuthorizedDrive.error.message
            : (authenticated?.error.message ??
              publicResult?.error.message ??
              'Workspace file could not be resolved.');
      const driveErrorCode = officeAuthorizationRequired
        ? 'authorization-required'
        : officeAuthorizedStructure && !officeAuthorizedStructure.ok
          ? mapBrowserDriveErrorCode(officeAuthorizedStructure.error.code)
          : officeAuthorizedDrive &&
              !officeAuthorizedDrive.ok &&
              officeAuthorizedDrive.error
            ? mapBrowserDriveErrorCode(officeAuthorizedDrive.error.code)
            : authenticated?.error.code &&
                authStatus &&
                authStatus !== 'sign-in-required'
              ? mapBrowserDriveErrorCode(authenticated.error.code)
              : publicResult
                ? mapBrowserPublicDriveErrorCode(publicResult.error.code)
                : 'invalid-response';

      if (
        publicResult ||
        authenticated ||
        officeAuthorizedDrive ||
        officeAuthorizedStructure
      ) {
        return {
          drive: {
            error: {
              code: driveErrorCode,
              message: resolutionMessage,
            },
            metadata: null,
            ok: false,
            reference: {
              fileId: browserFileId,
              source: request.payload.source,
              resourceKey: resolvedResourceKey,
            },
          },
          resolution: createExplorerResolution(
            officeAuthorizationRequired
              ? 'picker'
              : publicResult
                ? 'public'
                : officeAuthorizedDrive || officeAuthorizedStructure
                  ? 'picker'
                  : 'authenticated',
            resolutionStatus,
            resolutionMessage,
          ),
          structure: null,
        };
      }

      return {
        drive: {
          error: {
            code: 'invalid-response',
            message: 'Public Workspace resolver is not configured.',
          },
          metadata: null,
          ok: false,
          reference: {
            fileId: browserFileId,
            source: request.payload.source,
            resourceKey: resolvedResourceKey,
          },
        },
        resolution: createExplorerResolution(
          'public',
          'bridge-unavailable',
          'Public Workspace resolver is not configured.',
        ),
        structure: null,
      };
    }

    if (!dependencies.authService) {
      throw new MessageRequestError(
        'OAUTH_NOT_CONFIGURED',
        'Google OAuth is not configured for this build.',
      );
    }

    const apiClient = createAuthedApiClient([GOOGLE_PICKER_SCOPE]);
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
        case 'office-docx':
        case 'office-pptx':
        case 'office-xlsx': {
          const officeKind = drive.metadata.kind;
          const result = await createOfficeStructureResolver({
            apiClient,
            logger: dependencies.logger,
          }).resolveStructure({
            file: drive.metadata,
          });
          structure = {
            error: result.ok ? null : result.error,
            kind: result.ok ? result.structure.kind : officeKind,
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
      resolution: drive.ok
        ? createExplorerResolution(
            'picker',
            drive.metadata.kind.startsWith('office-')
              ? 'office-authorized'
              : 'authenticated-accessible',
            null,
          )
        : createExplorerResolution(
            'picker',
            mapBrowserResolutionStatus(drive.error.code),
            drive.error.message,
          ),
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
