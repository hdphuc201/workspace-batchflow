import { z } from 'zod';

import type { AuthErrorCode } from '../auth/model';
import { GoogleApiClientError, createGoogleApiClient } from '../google/client';
import { createLogger } from '../background/logger';

const GOOGLE_DOCS_MIME_TYPE = 'application/vnd.google-apps.document';
const GOOGLE_SHEETS_MIME_TYPE = 'application/vnd.google-apps.spreadsheet';
const GOOGLE_SLIDES_MIME_TYPE = 'application/vnd.google-apps.presentation';
const GOOGLE_SHORTCUT_MIME_TYPE = 'application/vnd.google-apps.shortcut';
const OFFICE_XLSX_MIME_TYPE =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const OFFICE_DOCX_MIME_TYPE =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const OFFICE_PPTX_MIME_TYPE =
  'application/vnd.openxmlformats-officedocument.presentationml.presentation';

export const DRIVE_FILE_SOURCE_TYPES = [
  'browser-tab',
  'picker',
  'manual',
  'unknown',
] as const;

export const DRIVE_FILE_KINDS = [
  'google-docs',
  'google-sheets',
  'google-slides',
  'office-xlsx',
  'office-docx',
  'office-pptx',
  'unsupported',
] as const;

export const DRIVE_METADATA_ERROR_CODES = [
  'auth-required',
  'authorization-required',
  'insufficient-scope',
  'permission-denied',
  'not-found',
  'read-only',
  'rate-limited',
  'quota-exceeded',
  'network-error',
  'invalid-response',
] as const;

export const DRIVE_FILE_SOURCE_FIELDS =
  'id,name,mimeType,modifiedTime,size,version,headRevisionId,webViewLink,driveId,' +
  'capabilities(canEdit,canModifyContent,canCopy,canDownload,canShare),' +
  'shortcutDetails(targetId,targetMimeType)';

const driveFileSourceSchema = z.enum(DRIVE_FILE_SOURCE_TYPES);
const driveFileKindSchema = z.enum(DRIVE_FILE_KINDS);
const driveMetadataErrorCodeSchema = z.enum(DRIVE_METADATA_ERROR_CODES);

const driveApiFileSchema = z
  .object({
    capabilities: z
      .object({
        canCopy: z.boolean().optional(),
        canDownload: z.boolean().optional(),
        canEdit: z.boolean().optional(),
        canModifyContent: z.boolean().optional(),
        canShare: z.boolean().optional(),
      })
      .strict()
      .optional(),
    driveId: z.string().min(1).optional(),
    headRevisionId: z.string().min(1).optional(),
    id: z.string().min(1),
    mimeType: z.string().min(1),
    modifiedTime: z.string().datetime({ offset: true }).optional(),
    name: z.string().min(1),
    size: z.string().regex(/^\d+$/).optional(),
    shortcutDetails: z
      .object({
        targetId: z.string().min(1).optional(),
        targetMimeType: z.string().min(1).optional(),
      })
      .strict()
      .optional(),
    version: z.string().min(1).optional(),
    webViewLink: z.string().url().optional(),
  })
  .strict();

const driveFileReferenceSchema = z
  .object({
    fileId: z.string().min(1),
    resourceKey: z.string().min(1).optional(),
    source: driveFileSourceSchema.default('unknown'),
  })
  .strict();

const driveFileCapabilitiesSchema = z
  .object({
    canCopy: z.boolean(),
    canDownload: z.boolean(),
    canEdit: z.boolean(),
    canModifyContent: z.boolean(),
    canShare: z.boolean(),
  })
  .strict();

const driveResolvedShortcutSchema = z
  .object({
    depth: z.number().int().nonnegative(),
    sourceFileId: z.string().min(1),
    sourceMimeType: z.literal(GOOGLE_SHORTCUT_MIME_TYPE),
    sourceName: z.string().min(1),
    targetFileId: z.string().min(1),
    targetMimeType: z.string().min(1),
  })
  .strict();

const driveResolvedMetadataSchema = z
  .object({
    capabilities: driveFileCapabilitiesSchema,
    fileId: z.string().min(1),
    isReadOnly: z.boolean(),
    isSharedDriveItem: z.boolean(),
    kind: driveFileKindSchema,
    mimeType: z.string().min(1),
    modifiedTime: z.string().datetime({ offset: true }).nullable(),
    name: z.string().min(1),
    revisionId: z.string().min(1).nullable(),
    sizeBytes: z.number().int().nonnegative().nullable(),
    shortcut: driveResolvedShortcutSchema.nullable(),
    sourceFileId: z.string().min(1),
    sourceMimeType: z.string().min(1),
    sourceName: z.string().min(1),
    webViewLink: z.string().url().nullable(),
  })
  .strict();

const driveMetadataErrorSchema = z
  .object({
    code: driveMetadataErrorCodeSchema,
    correlationId: z.string().min(1),
    message: z.string().min(1),
    retryable: z.boolean(),
  })
  .strict();

const driveMetadataSuccessSchema = z
  .object({
    error: z.null(),
    metadata: driveResolvedMetadataSchema,
    ok: z.literal(true),
    reference: driveFileReferenceSchema,
  })
  .strict();

const driveMetadataFailureSchema = z
  .object({
    error: driveMetadataErrorSchema,
    metadata: z.null(),
    ok: z.literal(false),
    reference: driveFileReferenceSchema,
  })
  .strict();

export type DriveFileReference = z.infer<typeof driveFileReferenceSchema>;
export type DriveFileSource = z.infer<typeof driveFileSourceSchema>;
export type DriveFileKind = z.infer<typeof driveFileKindSchema>;
export type DriveFileCapabilities = z.infer<typeof driveFileCapabilitiesSchema>;
export type DriveResolvedShortcut = z.infer<typeof driveResolvedShortcutSchema>;
export type DriveResolvedMetadata = z.infer<typeof driveResolvedMetadataSchema>;
export type DriveMetadataErrorCode = z.infer<
  typeof driveMetadataErrorCodeSchema
>;
export type DriveMetadataError = z.infer<typeof driveMetadataErrorSchema>;
export type DriveMetadataSuccess = z.infer<typeof driveMetadataSuccessSchema>;
export type DriveMetadataFailure = z.infer<typeof driveMetadataFailureSchema>;
export type DriveMetadataResult = DriveMetadataSuccess | DriveMetadataFailure;

type GoogleApiClient = ReturnType<typeof createGoogleApiClient>;
type Logger = ReturnType<typeof createLogger>;

export type DriveMetadataResolverDependencies = {
  apiClient: GoogleApiClient;
  logger: Logger;
  maxShortcutDepth?: number;
};

class DriveMetadataResolverMappedError extends Error {
  readonly driveError: DriveMetadataError;

  constructor(driveError: DriveMetadataError) {
    super(driveError.message);
    this.name = 'DriveMetadataResolverMappedError';
    this.driveError = driveError;
  }
}

type DriveApiFile = z.infer<typeof driveApiFileSchema>;
type FetchDriveMetadataOptions = {
  correlationId: string;
  fileId: string;
  resourceKey?: string;
};
type ResolveDriveMetadataOptions = {
  allowAuthorizationRequired: boolean;
  correlationId: string;
  followingShortcut: boolean;
  visitedIds: Set<string>;
};

function createCapabilities(
  capabilities: DriveApiFile['capabilities'],
): DriveFileCapabilities {
  return {
    canCopy: capabilities?.canCopy ?? false,
    canDownload: capabilities?.canDownload ?? false,
    canEdit: capabilities?.canEdit ?? false,
    canModifyContent: capabilities?.canModifyContent ?? false,
    canShare: capabilities?.canShare ?? false,
  };
}

function mapDriveFileKind(mimeType: string): DriveFileKind {
  switch (mimeType) {
    case GOOGLE_DOCS_MIME_TYPE:
      return 'google-docs';
    case GOOGLE_SHEETS_MIME_TYPE:
      return 'google-sheets';
    case GOOGLE_SLIDES_MIME_TYPE:
      return 'google-slides';
    case OFFICE_XLSX_MIME_TYPE:
      return 'office-xlsx';
    case OFFICE_DOCX_MIME_TYPE:
      return 'office-docx';
    case OFFICE_PPTX_MIME_TYPE:
      return 'office-pptx';
    default:
      return 'unsupported';
  }
}

function resolveRevisionId(file: DriveApiFile): string | null {
  return file.headRevisionId ?? file.version ?? null;
}

function createDriveMetadataFailure(
  reference: DriveFileReference,
  error: DriveMetadataError,
): DriveMetadataFailure {
  return driveMetadataFailureSchema.parse({
    error,
    metadata: null,
    ok: false,
    reference,
  });
}

function createDriveMetadataSuccess(
  reference: DriveFileReference,
  metadata: DriveResolvedMetadata,
): DriveMetadataSuccess {
  return driveMetadataSuccessSchema.parse({
    error: null,
    metadata,
    ok: true,
    reference,
  });
}

function isReadOnlyFile(file: DriveApiFile): boolean {
  const capabilities = createCapabilities(file.capabilities);
  return !capabilities.canEdit || !capabilities.canModifyContent;
}

function createMappedDriveError(
  code: DriveMetadataErrorCode,
  correlationId: string,
  message: string,
): DriveMetadataError {
  return {
    code,
    correlationId,
    message,
    retryable:
      code === 'rate-limited' ||
      code === 'quota-exceeded' ||
      code === 'network-error',
  };
}

function mapAuthErrorCode(errorCode: AuthErrorCode): DriveMetadataErrorCode {
  switch (errorCode) {
    case 'INSUFFICIENT_SCOPE':
      return 'insufficient-scope';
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

function mapDriveApiError(
  error: unknown,
  options: {
    allowAuthorizationRequired: boolean;
    correlationId: string;
    followingShortcut: boolean;
  },
): DriveMetadataError {
  if (error instanceof GoogleApiClientError) {
    switch (error.code) {
      case 'INSUFFICIENT_SCOPE':
        return createMappedDriveError(
          'insufficient-scope',
          options.correlationId,
          error.message,
        );
      case 'FILE_NOT_FOUND':
        return createMappedDriveError(
          options.allowAuthorizationRequired && !options.followingShortcut
            ? 'authorization-required'
            : 'not-found',
          options.correlationId,
          options.allowAuthorizationRequired && !options.followingShortcut
            ? 'This file is not yet authorized for drive.file access.'
            : error.message,
        );
      case 'RATE_LIMITED':
        return createMappedDriveError(
          'rate-limited',
          options.correlationId,
          error.message,
        );
      case 'QUOTA_EXCEEDED':
        return createMappedDriveError(
          'quota-exceeded',
          options.correlationId,
          error.message,
        );
      case 'INVALID_RESPONSE':
        return createMappedDriveError(
          'invalid-response',
          options.correlationId,
          error.message,
        );
      case 'NETWORK_ERROR':
      case 'REQUEST_TIMEOUT':
      case 'CANCELLED':
        return createMappedDriveError(
          'network-error',
          options.correlationId,
          error.message,
        );
      case 'AUTH_REQUIRED':
      case 'AUTH_DENIED':
      case 'AUTH_CANCELLED':
      case 'TOKEN_EXPIRED':
      case 'OAUTH_NOT_CONFIGURED':
      case 'OAUTH_CLIENT_MISMATCH':
      case 'UNKNOWN':
        return createMappedDriveError(
          mapAuthErrorCode(error.code),
          options.correlationId,
          error.message,
        );
      case 'GOOGLE_API_ERROR':
      default:
        if (error.status === 403) {
          if (/read.?only|cannot.?modify/i.test(error.message)) {
            return createMappedDriveError(
              'read-only',
              options.correlationId,
              error.message,
            );
          }

          return createMappedDriveError(
            'permission-denied',
            options.correlationId,
            error.message,
          );
        }

        return createMappedDriveError(
          'network-error',
          options.correlationId,
          error.message,
        );
    }
  }

  return createMappedDriveError(
    'invalid-response',
    options.correlationId,
    'Drive metadata resolver failed unexpectedly.',
  );
}

function assertDriveApiFile(
  data: unknown,
  correlationId: string,
): DriveApiFile {
  const parsed = driveApiFileSchema.safeParse(data);
  if (!parsed.success) {
    throw new GoogleApiClientError(
      'INVALID_RESPONSE',
      'Drive metadata response did not match the expected schema.',
      correlationId,
    );
  }

  return parsed.data;
}

function buildDriveFieldsQuery(): string {
  return DRIVE_FILE_SOURCE_FIELDS;
}

export function createDriveMetadataResolver(
  dependencies: DriveMetadataResolverDependencies,
) {
  const maxShortcutDepth = dependencies.maxShortcutDepth ?? 3;

  async function fetchDriveMetadata({
    correlationId,
    fileId,
    resourceKey,
  }: FetchDriveMetadataOptions): Promise<DriveApiFile> {
    const response = await dependencies.apiClient.request<unknown>({
      correlationId,
      endpoint: {
        host: 'www.googleapis.com',
        path: `/drive/v3/files/${encodeURIComponent(fileId)}`,
        query: {
          fields: buildDriveFieldsQuery(),
          resourceKey,
          supportsAllDrives: true,
        },
      },
      method: 'GET',
      responseType: 'json',
    });

    return assertDriveApiFile(response.data, response.correlationId);
  }

  async function resolveDriveMetadata(
    reference: DriveFileReference,
    options: ResolveDriveMetadataOptions,
  ): Promise<DriveResolvedMetadata> {
    if (options.visitedIds.has(reference.fileId)) {
      throw new GoogleApiClientError(
        'INVALID_RESPONSE',
        'Drive shortcut cycle detected.',
        options.correlationId,
      );
    }

    options.visitedIds.add(reference.fileId);

    const sourceFile = await fetchDriveMetadata({
      correlationId: options.correlationId,
      fileId: reference.fileId,
      resourceKey: reference.resourceKey,
    });

    if (sourceFile.mimeType !== GOOGLE_SHORTCUT_MIME_TYPE) {
      const capabilities = createCapabilities(sourceFile.capabilities);
      return {
        capabilities,
        fileId: sourceFile.id,
        isReadOnly: isReadOnlyFile(sourceFile),
        isSharedDriveItem: Boolean(sourceFile.driveId),
        kind: mapDriveFileKind(sourceFile.mimeType),
        mimeType: sourceFile.mimeType,
        modifiedTime: sourceFile.modifiedTime ?? null,
        name: sourceFile.name,
        revisionId: resolveRevisionId(sourceFile),
        sizeBytes: sourceFile.size ? Number(sourceFile.size) : null,
        shortcut: null,
        sourceFileId: sourceFile.id,
        sourceMimeType: sourceFile.mimeType,
        sourceName: sourceFile.name,
        webViewLink: sourceFile.webViewLink ?? null,
      };
    }

    if (options.visitedIds.size > maxShortcutDepth) {
      throw new GoogleApiClientError(
        'INVALID_RESPONSE',
        'Drive shortcut depth exceeded the configured limit.',
        options.correlationId,
      );
    }

    const targetFileId = sourceFile.shortcutDetails?.targetId;
    const targetMimeType = sourceFile.shortcutDetails?.targetMimeType;

    if (!targetFileId || !targetMimeType) {
      throw new GoogleApiClientError(
        'INVALID_RESPONSE',
        'Drive shortcut metadata is missing target details.',
        options.correlationId,
      );
    }

    let targetFile: DriveResolvedMetadata;
    try {
      targetFile = await resolveDriveMetadata(
        {
          fileId: targetFileId,
          source: reference.source,
        },
        {
          ...options,
          followingShortcut: true,
        },
      );
    } catch (error) {
      throw new DriveMetadataResolverMappedError(
        mapDriveApiError(error, {
          allowAuthorizationRequired: false,
          correlationId: options.correlationId,
          followingShortcut: true,
        }),
      );
    }

    return {
      ...targetFile,
      shortcut: {
        depth: options.visitedIds.size - 1,
        sourceFileId: sourceFile.id,
        sourceMimeType: sourceFile.mimeType,
        sourceName: sourceFile.name,
        targetFileId,
        targetMimeType,
      },
      sourceFileId: sourceFile.id,
      sourceMimeType: sourceFile.mimeType,
      sourceName: sourceFile.name,
      sizeBytes: targetFile.sizeBytes,
    };
  }

  async function resolveFile(
    input: DriveFileReference,
  ): Promise<DriveMetadataResult> {
    const reference = driveFileReferenceSchema.parse(input);
    const correlationId = crypto.randomUUID();

    try {
      const metadata = await resolveDriveMetadata(reference, {
        allowAuthorizationRequired: reference.source === 'browser-tab',
        correlationId,
        followingShortcut: false,
        visitedIds: new Set<string>(),
      });
      return createDriveMetadataSuccess(reference, metadata);
    } catch (error) {
      const mappedError =
        error instanceof DriveMetadataResolverMappedError
          ? error.driveError
          : mapDriveApiError(error, {
              allowAuthorizationRequired: reference.source === 'browser-tab',
              correlationId,
              followingShortcut: false,
            });
      dependencies.logger.warn('Drive metadata resolution failed.', {
        code: mappedError.code,
        correlationId: mappedError.correlationId,
        source: reference.source,
      });
      return createDriveMetadataFailure(reference, mappedError);
    }
  }

  async function resolveFiles(
    inputs: readonly DriveFileReference[],
  ): Promise<DriveMetadataResult[]> {
    return Promise.all(inputs.map((input) => resolveFile(input)));
  }

  return {
    resolveFile,
    resolveFiles,
  };
}
