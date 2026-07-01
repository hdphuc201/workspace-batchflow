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
  bindingToken: string;
  expiresAt: string;
  sessionId: string;
  startUrl: string;
  status: 'opening';
};

export type PickerBridgeSessionStatusResponse = {
  consumed: boolean;
  error?: {
    code: string;
    message: string;
  } | null;
  expiresAt: string;
  selectedCount: number;
  sessionId: string;
  status: PickerBridgeSessionStatus;
};

export type PickerBridgeConsumeResponse = {
  consumed: true;
  expiresAt: string;
  files: readonly PickerSelectedFile[];
  mode: 'extension-file-ids';
  sessionId: string;
  status: 'selected';
};

export type PickerBridgePublicResolveRequest = {
  fileId: string;
  kind: 'google-docs' | 'google-sheets' | 'google-slides';
  resourceKey?: string;
  sourceUrl?: string;
};

export type PickerBridgePublicResolveResponse =
  | {
      file: {
        fileId: string;
        isReadOnly: boolean;
        kind:
          | 'google-docs'
          | 'google-sheets'
          | 'google-slides'
          | 'office-docx'
          | 'office-pptx'
          | 'office-xlsx';
        title: string;
        webViewLink: string;
      };
      ok: true;
      resolution: {
        message: string | null;
        mode: 'public';
        status: 'office_public_ready' | 'public-file';
      };
      structure: unknown;
    }
  | {
      error: {
        code: string;
        message: string;
      };
      ok: false;
      resolution: {
        message: string | null;
        mode: 'public';
        status: string;
      };
    };

export type PickerBridgeClientDependencies = {
  bridgeUrl: string;
  extensionId: string;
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
          body: JSON.stringify({
            requestedMimeTypes: [
              'application/vnd.google-apps.document',
              'application/vnd.google-apps.presentation',
              'application/vnd.google-apps.spreadsheet',
              'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
              'application/vnd.openxmlformats-officedocument.presentationml.presentation',
              'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            ],
          }),
          headers: {
            origin: `chrome-extension://${dependencies.extensionId}`,
          },
        },
      );
    },

    async getSessionStatus(
      sessionId: string,
      bindingToken: string,
    ): Promise<PickerBridgeSessionStatusResponse> {
      return requestJson<PickerBridgeSessionStatusResponse>(
        `/api/picker/sessions/${encodeURIComponent(sessionId)}`,
        {
          headers: {
            origin: `chrome-extension://${dependencies.extensionId}`,
            'x-picker-session-token': bindingToken,
          },
        },
      );
    },

    async consumeSession(
      sessionId: string,
      bindingToken: string,
    ): Promise<PickerBridgeConsumeResponse> {
      return requestJson<PickerBridgeConsumeResponse>(
        `/api/picker/sessions/${encodeURIComponent(sessionId)}/consume`,
        {
          method: 'POST',
          body: JSON.stringify({}),
          headers: {
            origin: `chrome-extension://${dependencies.extensionId}`,
            'x-picker-session-token': bindingToken,
          },
        },
      );
    },

    async resolvePublicWorkspaceFile(
      request: PickerBridgePublicResolveRequest,
    ): Promise<PickerBridgePublicResolveResponse> {
      const response = await fetchImpl(
        `${bridgeUrl}/api/public/workspace/resolve`,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            origin: `chrome-extension://${dependencies.extensionId}`,
          },
          body: JSON.stringify(request),
        },
      );

      return parseJsonResponse<PickerBridgePublicResolveResponse>(response);
    },

    async waitForSelection(
      session: Pick<
        PickerBridgeSessionCreateResponse,
        'bindingToken' | 'sessionId'
      >,
      options: {
        timeoutMs?: number;
        pollIntervalMs?: number;
      } = {},
    ): Promise<
      PickerBridgeSessionStatusResponse | PickerBridgeConsumeResponse
    > {
      const timeoutMs = options.timeoutMs ?? 120000;
      const pollIntervalMs = options.pollIntervalMs ?? 1000;
      const startedAt = Date.now();

      for (;;) {
        const status = await this.getSessionStatus(
          session.sessionId,
          session.bindingToken,
        );
        if (status.status === 'selected') {
          return this.consumeSession(session.sessionId, session.bindingToken);
        }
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
            selectedCount: status.selectedCount,
            sessionId: session.sessionId,
            status: 'expired',
          };
        }

        dependencies.logger.debug('Waiting for picker selection.', {
          sessionId: session.sessionId,
          status: status.status,
        });

        await wait(pollIntervalMs);
      }
    },
  };
}
