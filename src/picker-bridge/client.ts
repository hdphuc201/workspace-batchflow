import type { Logger } from '../background/types';
import type { PickerSelectedFile } from '../explorer/file-selection';

export const PICKER_BRIDGE_TERMINAL_STATUSES = [
  'selected',
  'cancelled',
  'expired',
  'failed',
] as const;

export type PickerBridgeTerminalStatus =
  (typeof PICKER_BRIDGE_TERMINAL_STATUSES)[number];

export type PickerBridgeSessionStatus =
  | 'opening'
  | 'awaiting-selection'
  | PickerBridgeTerminalStatus;

export type PickerBridgeSessionCreateResponse = {
  expiresAt: string;
  sessionId: string;
  startUrl: string;
  status: Exclude<PickerBridgeSessionStatus, PickerBridgeTerminalStatus>;
};

export type PickerBridgeSessionStatusResponse = {
  consumed?: boolean;
  error?: {
    code: string;
    message: string;
  } | null;
  expiresAt: string;
  files?: readonly PickerSelectedFile[];
  sessionId: string;
  status: PickerBridgeSessionStatus;
};

export type PickerBridgeClientDependencies = {
  bridgeUrl: string;
  fetchImpl?: typeof fetch;
  logger: Logger;
  wait?: (ms: number) => Promise<void>;
};

function normalizeBridgeUrl(bridgeUrl: string) {
  return bridgeUrl.trim().replace(/\/+$/, '');
}

async function parseJsonResponse<T>(response: Response): Promise<T> {
  const text = await response.text();
  if (!text.trim()) {
    throw new Error('Bridge returned an empty response.');
  }

  return JSON.parse(text) as T;
}

function isTerminalStatus(
  status: PickerBridgeSessionStatus,
): status is PickerBridgeTerminalStatus {
  return (
    status === 'selected' ||
    status === 'cancelled' ||
    status === 'expired' ||
    status === 'failed'
  );
}

function getDefaultWait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    globalThis.setTimeout(resolve, ms);
  });
}

export function createPickerBridgeClient(
  dependencies: PickerBridgeClientDependencies,
) {
  const fetchImpl = dependencies.fetchImpl ?? fetch;
  const wait = dependencies.wait ?? getDefaultWait;
  const bridgeUrl = normalizeBridgeUrl(dependencies.bridgeUrl);

  async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
    const response = await fetchImpl(`${bridgeUrl}${path}`, {
      ...init,
      headers: {
        'content-type': 'application/json',
        ...(init?.headers ?? {}),
      },
    });

    if (!response.ok) {
      throw new Error(
        `Picker bridge request failed with status ${response.status}.`,
      );
    }

    return parseJsonResponse<T>(response);
  }

  return {
    async createSession(): Promise<PickerBridgeSessionCreateResponse> {
      return requestJson<PickerBridgeSessionCreateResponse>(
        '/api/picker/sessions',
        {
          method: 'POST',
          body: JSON.stringify({}),
        },
      );
    },

    async getSessionStatus(
      sessionId: string,
    ): Promise<PickerBridgeSessionStatusResponse> {
      return requestJson<PickerBridgeSessionStatusResponse>(
        `/api/picker/sessions/${encodeURIComponent(sessionId)}`,
      );
    },

    async waitForSelection(
      sessionId: string,
      options: {
        timeoutMs?: number;
        pollIntervalMs?: number;
      } = {},
    ): Promise<PickerBridgeSessionStatusResponse> {
      const timeoutMs = options.timeoutMs ?? 120000;
      const pollIntervalMs = options.pollIntervalMs ?? 1000;
      const startedAt = Date.now();

      for (;;) {
        const status = await requestJson<PickerBridgeSessionStatusResponse>(
          `/api/picker/sessions/${encodeURIComponent(sessionId)}`,
        );
        if (isTerminalStatus(status.status)) {
          return status;
        }

        if (Date.now() - startedAt >= timeoutMs) {
          return {
            consumed: false,
            error: {
              code: 'expired',
              message: 'Picker selection timed out.',
            },
            expiresAt: status.expiresAt,
            sessionId,
            status: 'expired',
          };
        }

        dependencies.logger.debug('Waiting for picker selection.', {
          sessionId,
          status: status.status,
        });

        await wait(pollIntervalMs);
      }
    },
  };
}
