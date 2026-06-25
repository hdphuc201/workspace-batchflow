import {
  createAuthConnectRequest,
  createAuthDisconnectRequest,
  createAuthRetryRequest,
  createAuthStatusRequest,
  createCollectorScanTabsRequest,
  createCorePingRequest,
  createExplorerResolveFileRequest,
  MessageRequestError,
  parseRuntimeMessageResponse,
  type AuthConnectSuccessResponse,
  type AuthDisconnectSuccessResponse,
  type AuthRetrySuccessResponse,
  type AuthStatusSuccessResponse,
  type CollectorScanTabsRequest,
  type CollectorScanTabsSuccessResponse,
  type CorePingSuccessResponse,
  type ExplorerResolveFileRequest,
  type ExplorerResolveFileSuccessResponse,
  type ExplorerResolveFileResponsePayload,
  type RuntimeMessageRequest,
  type RuntimeMessageSuccessResponse,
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

async function sendRuntimeRequest<
  TResponse extends RuntimeMessageSuccessResponse,
>(
  runtime: RuntimeMessageClient,
  request: RuntimeMessageRequest,
  expectedType: TResponse['type'],
  timeoutMs: number,
): Promise<TResponse> {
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

  if (response.data.type !== expectedType) {
    throw new MessageRequestError(
      'INVALID_PAYLOAD',
      'Runtime message response type mismatch.',
    );
  }

  return response.data as TResponse;
}

export async function sendCorePing(
  runtime: RuntimeMessageClient,
  options: SendRuntimeRequestOptions = {},
): Promise<CorePingSuccessResponse> {
  return sendRuntimeRequest<CorePingSuccessResponse>(
    runtime,
    createCorePingRequest(options.requestId),
    'core/ping',
    options.timeoutMs ?? 1500,
  );
}

export async function sendCollectorScanTabs(
  runtime: RuntimeMessageClient,
  payload: CollectorScanTabsRequest['payload'],
  options: SendRuntimeRequestOptions = {},
): Promise<CollectorScanTabsSuccessResponse> {
  return sendRuntimeRequest<CollectorScanTabsSuccessResponse>(
    runtime,
    createCollectorScanTabsRequest(payload, options.requestId),
    'collector/scan-tabs',
    options.timeoutMs ?? 3000,
  );
}

export async function sendAuthStatus(
  runtime: RuntimeMessageClient,
  options: SendRuntimeRequestOptions = {},
): Promise<AuthStatusSuccessResponse> {
  return sendRuntimeRequest<AuthStatusSuccessResponse>(
    runtime,
    createAuthStatusRequest(options.requestId),
    'auth/status',
    options.timeoutMs ?? 2000,
  );
}

export async function sendAuthConnect(
  runtime: RuntimeMessageClient,
  options: SendRuntimeRequestOptions = {},
): Promise<AuthConnectSuccessResponse> {
  return sendRuntimeRequest<AuthConnectSuccessResponse>(
    runtime,
    createAuthConnectRequest(options.requestId),
    'auth/connect',
    options.timeoutMs ?? 10000,
  );
}

export async function sendAuthDisconnect(
  runtime: RuntimeMessageClient,
  options: SendRuntimeRequestOptions = {},
): Promise<AuthDisconnectSuccessResponse> {
  return sendRuntimeRequest<AuthDisconnectSuccessResponse>(
    runtime,
    createAuthDisconnectRequest(options.requestId),
    'auth/disconnect',
    options.timeoutMs ?? 5000,
  );
}

export async function sendAuthRetry(
  runtime: RuntimeMessageClient,
  options: SendRuntimeRequestOptions = {},
): Promise<AuthRetrySuccessResponse> {
  return sendRuntimeRequest<AuthRetrySuccessResponse>(
    runtime,
    createAuthRetryRequest(options.requestId),
    'auth/retry',
    options.timeoutMs ?? 10000,
  );
}

export async function sendExplorerResolveFile(
  runtime: RuntimeMessageClient,
  payload: ExplorerResolveFileRequest['payload'],
  options: SendRuntimeRequestOptions = {},
): Promise<ExplorerResolveFileResponsePayload> {
  const response = await sendRuntimeRequest<ExplorerResolveFileSuccessResponse>(
    runtime,
    createExplorerResolveFileRequest(payload, options.requestId),
    'explorer/resolve-file',
    options.timeoutMs ?? 10000,
  );

  return response.payload;
}
