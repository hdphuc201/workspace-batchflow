import {
  createCollectorScanTabsRequest,
  type CorePingSuccessResponse,
  MessageRequestError,
  type CollectorScanTabsRequest,
  type CollectorScanTabsSuccessResponse,
  createCorePingRequest,
  parseRuntimeMessageResponse,
} from './contracts';

export type RuntimeMessageClient = {
  sendMessage: (message: unknown) => Promise<unknown> | unknown;
};

export type SendRuntimeRequestOptions = {
  requestId?: string;
  timeoutMs?: number;
};

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = globalThis.setTimeout(() => {
      reject(new MessageRequestError('TIMEOUT', 'Runtime message timed out.'));
    }, timeoutMs);

    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

export async function sendCorePing(
  runtime: RuntimeMessageClient,
  options: SendRuntimeRequestOptions = {},
): Promise<CorePingSuccessResponse> {
  const request = createCorePingRequest(options.requestId);
  const timeoutMs = options.timeoutMs ?? 1500;

  const rawResponse = await withTimeout(
    Promise.resolve(runtime.sendMessage(request)),
    timeoutMs,
  );

  const response = parseRuntimeMessageResponse(rawResponse);
  if (!response.success) {
    throw new MessageRequestError(
      'INVALID_PAYLOAD',
      'Invalid runtime message response.',
    );
  }

  if (response.data.requestId !== request.requestId) {
    throw new MessageRequestError(
      'INVALID_PAYLOAD',
      'Runtime message response request ID mismatch.',
    );
  }

  if (!response.data.ok) {
    throw new MessageRequestError(
      response.data.error.code,
      response.data.error.message,
    );
  }

  if (response.data.type !== 'core/ping') {
    throw new MessageRequestError(
      'INVALID_PAYLOAD',
      'Runtime message response type mismatch.',
    );
  }

  return response.data;
}

export async function sendCollectorScanTabs(
  runtime: RuntimeMessageClient,
  payload: CollectorScanTabsRequest['payload'],
  options: SendRuntimeRequestOptions = {},
): Promise<CollectorScanTabsSuccessResponse> {
  const request = createCollectorScanTabsRequest(payload, options.requestId);
  const timeoutMs = options.timeoutMs ?? 3000;

  const rawResponse = await withTimeout(
    Promise.resolve(runtime.sendMessage(request)),
    timeoutMs,
  );

  const response = parseRuntimeMessageResponse(rawResponse);
  if (!response.success) {
    throw new MessageRequestError(
      'INVALID_PAYLOAD',
      'Invalid runtime message response.',
    );
  }

  if (response.data.requestId !== request.requestId) {
    throw new MessageRequestError(
      'INVALID_PAYLOAD',
      'Runtime message response request ID mismatch.',
    );
  }

  if (!response.data.ok) {
    throw new MessageRequestError(
      response.data.error.code,
      response.data.error.message,
    );
  }

  if (response.data.type !== 'collector/scan-tabs') {
    throw new MessageRequestError(
      'INVALID_PAYLOAD',
      'Runtime message response type mismatch.',
    );
  }

  return response.data;
}
