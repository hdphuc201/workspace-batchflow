import {
  MessageRequestError,
  createCorePingRequest,
  parseRuntimeMessageResponse,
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

export async function sendCorePing(
  runtime: RuntimeMessageClient,
  options: SendRuntimeRequestOptions = {},
): Promise<RuntimeMessageSuccessResponse> {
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

  return response.data;
}
