import { z } from 'zod';

import { tabScanResultSchema, tabScanScopeSchema } from '../collector/tab-scan';

const SECRET_PATTERN =
  /\b(token|access[_-]?token|api[_-]?key|authorization|bearer)\b/i;

export const MESSAGE_ERROR_CODES = [
  'INVALID_PAYLOAD',
  'UNSUPPORTED_MESSAGE',
  'TIMEOUT',
  'INTERNAL_ERROR',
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

export const corePingResponsePayloadSchema = z
  .object({
    status: z.literal('ok'),
    version: z.string().min(1),
  })
  .strict();

export const collectorScanTabsResponsePayloadSchema = tabScanResultSchema;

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
  runtimeMessageFailureResponseSchema,
]);

export type MessageErrorCode = z.infer<typeof messageErrorCodeSchema>;
export type CorePingRequest = z.infer<typeof corePingRequestSchema>;
export type CollectorScanTabsRequest = z.infer<
  typeof collectorScanTabsRequestSchema
>;
export type CorePingResponsePayload = z.infer<
  typeof corePingResponsePayloadSchema
>;
export type CollectorScanTabsResponsePayload = z.infer<
  typeof collectorScanTabsResponsePayloadSchema
>;
export type RuntimeMessageRequest = CorePingRequest | CollectorScanTabsRequest;
export type RuntimeMessageError = z.infer<typeof runtimeMessageErrorSchema>;
export type CorePingSuccessResponse = z.infer<
  typeof corePingSuccessResponseSchema
>;
export type CollectorScanTabsSuccessResponse = z.infer<
  typeof collectorScanTabsSuccessResponseSchema
>;
export type RuntimeMessageSuccessResponse =
  | CorePingSuccessResponse
  | CollectorScanTabsSuccessResponse;
export type RuntimeMessageFailureResponse = z.infer<
  typeof runtimeMessageFailureResponseSchema
>;
export type RuntimeMessageResponse = z.infer<
  typeof runtimeMessageResponseSchema
>;

type RuntimeSuccessPayloadByType = {
  'core/ping': CorePingResponsePayload;
  'collector/scan-tabs': CollectorScanTabsResponsePayload;
};

export class MessageRequestError extends Error {
  code: MessageErrorCode;

  constructor(code: MessageErrorCode, message: string) {
    super(sanitizeErrorMessage(message));
    this.name = 'MessageRequestError';
    this.code = code;
  }
}

type MessageParseError = {
  code: 'INVALID_PAYLOAD' | 'UNSUPPORTED_MESSAGE';
  message: string;
  requestId: string;
};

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

  if (envelope.data.type !== 'core/ping') {
    if (envelope.data.type !== 'collector/scan-tabs') {
      return {
        success: false,
        error: {
          code: 'UNSUPPORTED_MESSAGE',
          message: 'Unsupported runtime message.',
          requestId: envelope.data.requestId,
        },
      };
    }
  }

  const schema =
    envelope.data.type === 'core/ping'
      ? corePingRequestSchema
      : collectorScanTabsRequestSchema;
  const request = schema.safeParse(envelope.data);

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
    payload: payload as CorePingResponsePayload &
      CollectorScanTabsResponsePayload,
  };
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

export function serializeMessageError(error: unknown): RuntimeMessageError {
  if (error instanceof MessageRequestError) {
    return createRuntimeMessageError(error.code, error.message);
  }

  return createRuntimeMessageError('INTERNAL_ERROR', 'Request failed.');
}
