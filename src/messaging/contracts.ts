import { z } from 'zod';

import { authSnapshotSchema } from '../auth/model';
import { tabScanResultSchema, tabScanScopeSchema } from '../collector/tab-scan';
import {
  fileSelectionFailureSchema,
  fileSelectionSuccessSchema,
} from '../explorer/file-selection';

const SECRET_PATTERN =
  /\b(token|access[_-]?token|api[_-]?key|authorization|bearer)\b/i;

export const MESSAGE_ERROR_CODES = [
  'INVALID_PAYLOAD',
  'UNSUPPORTED_MESSAGE',
  'TIMEOUT',
  'INTERNAL_ERROR',
  'AUTH_REQUIRED',
  'AUTH_DENIED',
  'AUTH_CANCELLED',
  'TOKEN_EXPIRED',
  'OAUTH_NOT_CONFIGURED',
  'OAUTH_CLIENT_MISMATCH',
  'INSUFFICIENT_SCOPE',
  'NETWORK_ERROR',
  'UNKNOWN',
  'FILE_NOT_FOUND',
  'RATE_LIMITED',
  'QUOTA_EXCEEDED',
  'REQUEST_TIMEOUT',
  'INVALID_RESPONSE',
  'GOOGLE_API_ERROR',
  'CANCELLED',
] as const;

export const messageErrorCodeSchema = z.enum(MESSAGE_ERROR_CODES);

export const baseRuntimeMessageSchema = z
  .object({
    requestId: z.string().min(1),
    type: z.string().min(1),
    payload: z.unknown(),
  })
  .strict();

export const corePingRequestSchema = z
  .object({
    requestId: z.string().min(1),
    type: z.literal('core/ping'),
    payload: z.object({}).strict(),
  })
  .strict();

export const collectorScanTabsRequestSchema = z
  .object({
    requestId: z.string().min(1),
    type: z.literal('collector/scan-tabs'),
    payload: tabScanScopeSchema,
  })
  .strict();

const driveFileSourceSchema = z.enum([
  'browser-tab',
  'picker',
  'manual',
  'unknown',
]);

const explorerResolutionModeSchema = z.enum([
  'authenticated',
  'picker',
  'public',
]);

const explorerResolutionStatusSchema = z.enum([
  'authenticated-accessible',
  'additional-oauth-consent-required',
  'bridge-unavailable',
  'configuration-error',
  'file-not-found',
  'file-not-public',
  'office-authorization-required',
  'office-authorized',
  'office-file-too-large',
  'office-public',
  'permission-denied',
  'download-disabled',
  'public-file',
  'resource-key-required',
  'sign-in-required',
  'unsupported-file-type',
  'unsupported-or-corrupted-office-file',
  'unsupported-url',
]);

const explorerResolutionSchema = z
  .object({
    message: z.string().min(1).nullable(),
    mode: explorerResolutionModeSchema,
    status: explorerResolutionStatusSchema,
  })
  .strict();

const authEmptyPayloadSchema = z.object({}).strict();

export const authStatusRequestSchema = z
  .object({
    requestId: z.string().min(1),
    type: z.literal('auth/status'),
    payload: authEmptyPayloadSchema,
  })
  .strict();

export const authConnectRequestSchema = z
  .object({
    requestId: z.string().min(1),
    type: z.literal('auth/connect'),
    payload: authEmptyPayloadSchema,
  })
  .strict();

export const authDisconnectRequestSchema = z
  .object({
    requestId: z.string().min(1),
    type: z.literal('auth/disconnect'),
    payload: authEmptyPayloadSchema,
  })
  .strict();

export const authRetryRequestSchema = z
  .object({
    requestId: z.string().min(1),
    type: z.literal('auth/retry'),
    payload: authEmptyPayloadSchema,
  })
  .strict();

export const pickerSelectFilesRequestSchema = z
  .object({
    requestId: z.string().min(1),
    type: z.literal('picker/select-files'),
    payload: authEmptyPayloadSchema,
  })
  .strict();

export const explorerResolveFileRequestSchema = z
  .object({
    requestId: z.string().min(1),
    type: z.literal('explorer/resolve-file'),
    payload: z
      .object({
        fileId: z.string().min(1),
        resourceKey: z.string().min(1).optional(),
        source: driveFileSourceSchema,
        sourceUrl: z.string().url().optional(),
      })
      .strict(),
  })
  .strict();

export const corePingResponsePayloadSchema = z
  .object({
    status: z.literal('ok'),
    version: z.string().min(1),
  })
  .strict();

export const collectorScanTabsResponsePayloadSchema = tabScanResultSchema;
export const authSnapshotResponsePayloadSchema = authSnapshotSchema;

export const runtimeMessageErrorSchema = z
  .object({
    code: messageErrorCodeSchema,
    message: z.string().min(1),
  })
  .strict();

export const corePingSuccessResponseSchema = z
  .object({
    requestId: z.string().min(1),
    ok: z.literal(true),
    type: z.literal('core/ping'),
    payload: corePingResponsePayloadSchema,
  })
  .strict();

export const collectorScanTabsSuccessResponseSchema = z
  .object({
    requestId: z.string().min(1),
    ok: z.literal(true),
    type: z.literal('collector/scan-tabs'),
    payload: collectorScanTabsResponsePayloadSchema,
  })
  .strict();

export const authStatusSuccessResponseSchema = z
  .object({
    requestId: z.string().min(1),
    ok: z.literal(true),
    type: z.literal('auth/status'),
    payload: authSnapshotResponsePayloadSchema,
  })
  .strict();

export const authConnectSuccessResponseSchema = z
  .object({
    requestId: z.string().min(1),
    ok: z.literal(true),
    type: z.literal('auth/connect'),
    payload: authSnapshotResponsePayloadSchema,
  })
  .strict();

export const authDisconnectSuccessResponseSchema = z
  .object({
    requestId: z.string().min(1),
    ok: z.literal(true),
    type: z.literal('auth/disconnect'),
    payload: authSnapshotResponsePayloadSchema,
  })
  .strict();

export const authRetrySuccessResponseSchema = z
  .object({
    requestId: z.string().min(1),
    ok: z.literal(true),
    type: z.literal('auth/retry'),
    payload: authSnapshotResponsePayloadSchema,
  })
  .strict();

export const pickerSelectFilesSuccessResponseSchema = z
  .object({
    requestId: z.string().min(1),
    ok: z.literal(true),
    type: z.literal('picker/select-files'),
    payload: fileSelectionSuccessSchema,
  })
  .strict();

export const pickerSelectFilesFailureResponseSchema = z
  .object({
    requestId: z.string().min(1),
    ok: z.literal(false),
    type: z.literal('picker/select-files'),
    error: fileSelectionFailureSchema.shape.error,
  })
  .strict();

export const explorerResolveFileSuccessResponseSchema = z
  .object({
    requestId: z.string().min(1),
    ok: z.literal(true),
    type: z.literal('explorer/resolve-file'),
    payload: z
      .object({
        drive: z
          .object({
            error: z
              .object({
                code: z.string().min(1),
                message: z.string().min(1),
              })
              .passthrough()
              .nullable(),
            metadata: z.unknown().nullable(),
            ok: z.boolean(),
            reference: z
              .object({
                fileId: z.string().min(1),
                resourceKey: z.string().min(1).optional(),
                source: driveFileSourceSchema,
              })
              .strict(),
          })
          .strict(),
        structure: z
          .object({
            error: z
              .object({
                code: z.string().min(1),
                message: z.string().min(1),
              })
              .passthrough()
              .nullable(),
            kind: z
              .enum([
                'google-docs',
                'google-sheets',
                'google-slides',
                'office-docx',
                'office-pptx',
                'office-xlsx',
              ])
              .nullable(),
            ok: z.boolean(),
            structure: z.unknown().nullable(),
          })
          .strict()
          .nullable(),
        resolution: explorerResolutionSchema.optional(),
      })
      .strict(),
  })
  .strict();

export const runtimeMessageFailureResponseSchema = z
  .object({
    requestId: z.string().min(1),
    ok: z.literal(false),
    error: runtimeMessageErrorSchema,
  })
  .strict();

export const runtimeMessageResponseSchema = z.union([
  corePingSuccessResponseSchema,
  collectorScanTabsSuccessResponseSchema,
  authStatusSuccessResponseSchema,
  authConnectSuccessResponseSchema,
  authDisconnectSuccessResponseSchema,
  authRetrySuccessResponseSchema,
  pickerSelectFilesSuccessResponseSchema,
  explorerResolveFileSuccessResponseSchema,
  runtimeMessageFailureResponseSchema,
]);

export type CorePingRequest = z.infer<typeof corePingRequestSchema>;
export type CollectorScanTabsRequest = z.infer<
  typeof collectorScanTabsRequestSchema
>;
export type AuthStatusRequest = z.infer<typeof authStatusRequestSchema>;
export type AuthConnectRequest = z.infer<typeof authConnectRequestSchema>;
export type AuthDisconnectRequest = z.infer<typeof authDisconnectRequestSchema>;
export type AuthRetryRequest = z.infer<typeof authRetryRequestSchema>;
export type PickerSelectFilesRequest = z.infer<
  typeof pickerSelectFilesRequestSchema
>;
export type ExplorerResolveFileRequest = z.infer<
  typeof explorerResolveFileRequestSchema
>;

export type RuntimeMessageRequest =
  | CorePingRequest
  | CollectorScanTabsRequest
  | AuthStatusRequest
  | AuthConnectRequest
  | AuthDisconnectRequest
  | AuthRetryRequest
  | PickerSelectFilesRequest
  | ExplorerResolveFileRequest;

export type CorePingResponsePayload = z.infer<
  typeof corePingResponsePayloadSchema
>;
export type CollectorScanTabsResponsePayload = z.infer<
  typeof collectorScanTabsResponsePayloadSchema
>;
export type AuthSnapshotResponsePayload = z.infer<
  typeof authSnapshotResponsePayloadSchema
>;
export type ExplorerResolveFileResponsePayload = z.infer<
  typeof explorerResolveFileSuccessResponseSchema
>['payload'];
export type ExplorerResolution = z.infer<typeof explorerResolutionSchema>;
export type ExplorerResolveFileSuccessResponse = z.infer<
  typeof explorerResolveFileSuccessResponseSchema
>;

export type RuntimeSuccessPayloadByType = {
  'core/ping': CorePingResponsePayload;
  'collector/scan-tabs': CollectorScanTabsResponsePayload;
  'auth/status': AuthSnapshotResponsePayload;
  'auth/connect': AuthSnapshotResponsePayload;
  'auth/disconnect': AuthSnapshotResponsePayload;
  'auth/retry': AuthSnapshotResponsePayload;
  'picker/select-files': z.infer<typeof fileSelectionSuccessSchema>;
  'explorer/resolve-file': ExplorerResolveFileResponsePayload;
};

export type RuntimeMessageSuccessResponse =
  | z.infer<typeof corePingSuccessResponseSchema>
  | z.infer<typeof collectorScanTabsSuccessResponseSchema>
  | z.infer<typeof authStatusSuccessResponseSchema>
  | z.infer<typeof authConnectSuccessResponseSchema>
  | z.infer<typeof authDisconnectSuccessResponseSchema>
  | z.infer<typeof authRetrySuccessResponseSchema>
  | z.infer<typeof pickerSelectFilesSuccessResponseSchema>
  | z.infer<typeof explorerResolveFileSuccessResponseSchema>;

export type CorePingSuccessResponse = z.infer<
  typeof corePingSuccessResponseSchema
>;
export type CollectorScanTabsSuccessResponse = z.infer<
  typeof collectorScanTabsSuccessResponseSchema
>;
export type AuthStatusSuccessResponse = z.infer<
  typeof authStatusSuccessResponseSchema
>;
export type AuthConnectSuccessResponse = z.infer<
  typeof authConnectSuccessResponseSchema
>;
export type AuthDisconnectSuccessResponse = z.infer<
  typeof authDisconnectSuccessResponseSchema
>;
export type AuthRetrySuccessResponse = z.infer<
  typeof authRetrySuccessResponseSchema
>;
export type PickerSelectFilesSuccessResponse = z.infer<
  typeof pickerSelectFilesSuccessResponseSchema
>;

export type MessageErrorCode = z.infer<typeof messageErrorCodeSchema>;
export type RuntimeMessageError = z.infer<typeof runtimeMessageErrorSchema>;
export type RuntimeMessageFailureResponse = z.infer<
  typeof runtimeMessageFailureResponseSchema
>;
export type RuntimeMessageResponse = z.infer<
  typeof runtimeMessageResponseSchema
>;

export type MessageParseError = {
  code: MessageErrorCode;
  message: string;
  requestId: string;
};

export class MessageRequestError extends Error {
  code: MessageErrorCode;

  constructor(code: MessageErrorCode, message: string) {
    super(sanitizeErrorMessage(message));
    this.name = 'MessageRequestError';
    this.code = code;
  }
}

function fallbackRequestId() {
  return 'invalid-request';
}

export function createRequestId() {
  if (
    typeof globalThis.crypto !== 'undefined' &&
    typeof globalThis.crypto.randomUUID === 'function'
  ) {
    return globalThis.crypto.randomUUID();
  }

  return `request-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function sanitizeErrorMessage(message: string) {
  if (SECRET_PATTERN.test(message)) {
    return 'Request failed.';
  }

  return message;
}

export function extractRequestId(input: unknown) {
  if (
    typeof input === 'object' &&
    input !== null &&
    'requestId' in input &&
    typeof input.requestId === 'string' &&
    input.requestId.length > 0
  ) {
    return input.requestId;
  }

  return fallbackRequestId();
}

export function parseRuntimeMessageRequest(
  input: unknown,
):
  | { success: true; data: RuntimeMessageRequest }
  | { success: false; error: MessageParseError } {
  const envelope = baseRuntimeMessageSchema.safeParse(input);

  if (!envelope.success) {
    return {
      success: false,
      error: {
        code: 'INVALID_PAYLOAD',
        message: 'Invalid runtime message payload.',
        requestId: extractRequestId(input),
      },
    };
  }

  const schemaByType = {
    'core/ping': corePingRequestSchema,
    'collector/scan-tabs': collectorScanTabsRequestSchema,
    'auth/status': authStatusRequestSchema,
    'auth/connect': authConnectRequestSchema,
    'auth/disconnect': authDisconnectRequestSchema,
    'auth/retry': authRetryRequestSchema,
    'picker/select-files': pickerSelectFilesRequestSchema,
    'explorer/resolve-file': explorerResolveFileRequestSchema,
  } as const;

  const requestSchema =
    schemaByType[envelope.data.type as keyof typeof schemaByType];

  if (!requestSchema) {
    return {
      success: false,
      error: {
        code: 'UNSUPPORTED_MESSAGE',
        message: 'Unsupported runtime message.',
        requestId: envelope.data.requestId,
      },
    };
  }

  const request = requestSchema.safeParse(envelope.data);

  if (!request.success) {
    return {
      success: false,
      error: {
        code: 'INVALID_PAYLOAD',
        message: 'Invalid runtime message payload.',
        requestId: envelope.data.requestId,
      },
    };
  }

  return {
    success: true,
    data: request.data,
  };
}

export function parseRuntimeMessageResponse(input: unknown) {
  return runtimeMessageResponseSchema.safeParse(input);
}

export function createRuntimeMessageError(
  code: MessageErrorCode,
  message: string,
): RuntimeMessageError {
  return {
    code,
    message: sanitizeErrorMessage(message),
  };
}

export function createSuccessResponse<T extends RuntimeMessageRequest>(
  request: T,
  payload: RuntimeSuccessPayloadByType[T['type']],
): RuntimeMessageSuccessResponse {
  return {
    requestId: request.requestId,
    ok: true,
    type: request.type,
    payload: payload as RuntimeSuccessPayloadByType[T['type']],
  } as RuntimeMessageSuccessResponse;
}

export function createErrorResponse(
  requestId: string,
  code: MessageErrorCode,
  message: string,
): RuntimeMessageFailureResponse {
  return {
    requestId,
    ok: false,
    error: createRuntimeMessageError(code, message),
  };
}

export function createCorePingRequest(
  requestId = createRequestId(),
): CorePingRequest {
  return {
    requestId,
    type: 'core/ping',
    payload: {},
  };
}

export function createCollectorScanTabsRequest(
  payload: CollectorScanTabsRequest['payload'],
  requestId = createRequestId(),
): CollectorScanTabsRequest {
  return {
    requestId,
    type: 'collector/scan-tabs',
    payload,
  };
}

export function createAuthStatusRequest(
  requestId = createRequestId(),
): AuthStatusRequest {
  return {
    requestId,
    type: 'auth/status',
    payload: {},
  };
}

export function createAuthConnectRequest(
  requestId = createRequestId(),
): AuthConnectRequest {
  return {
    requestId,
    type: 'auth/connect',
    payload: {},
  };
}

export function createAuthDisconnectRequest(
  requestId = createRequestId(),
): AuthDisconnectRequest {
  return {
    requestId,
    type: 'auth/disconnect',
    payload: {},
  };
}

export function createAuthRetryRequest(
  requestId = createRequestId(),
): AuthRetryRequest {
  return {
    requestId,
    type: 'auth/retry',
    payload: {},
  };
}

export function createPickerSelectFilesRequest(
  requestId = createRequestId(),
): PickerSelectFilesRequest {
  return {
    requestId,
    type: 'picker/select-files',
    payload: {},
  };
}

export function createExplorerResolveFileRequest(
  payload: ExplorerResolveFileRequest['payload'],
  requestId = createRequestId(),
): ExplorerResolveFileRequest {
  return {
    requestId,
    type: 'explorer/resolve-file',
    payload,
  };
}

export function serializeMessageError(error: unknown): RuntimeMessageError {
  if (error instanceof MessageRequestError) {
    return createRuntimeMessageError(error.code, error.message);
  }

  return createRuntimeMessageError('INTERNAL_ERROR', 'Request failed.');
}
