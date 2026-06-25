import type { PickerSelectedFile } from '../../../src/explorer/file-selection';

export const PICKER_BRIDGE_SESSION_STATUSES = [
  'opening',
  'awaiting-selection',
  'selected',
  'cancelled',
  'expired',
  'failed',
] as const;

export type PickerBridgeSessionStatus =
  (typeof PICKER_BRIDGE_SESSION_STATUSES)[number];

export type PickerBridgeSessionRecord = {
  consumed: boolean;
  createdAt: string;
  expiresAt: string;
  extensionId: string;
  requestedMimeTypes: readonly string[];
  selectedFiles: readonly PickerSelectedFile[];
  sessionId: string;
  state: PickerBridgeSessionStatus;
  stateNonce: string;
};

export type PickerBridgeCreateSessionInput = {
  extensionId: string;
  requestedMimeTypes: readonly string[];
  startOrigin: string;
};

export type PickerBridgeCreateSessionResult = {
  expiresAt: string;
  sessionId: string;
  startUrl: string;
  state: PickerBridgeSessionStatus;
};

export type PickerBridgeCallbackResult =
  | {
      ok: true;
      session: PickerBridgeSessionRecord;
    }
  | {
      ok: false;
      code:
        | 'invalid-state'
        | 'expired'
        | 'exchange-failed'
        | 'malformed-callback'
        | 'unauthorized-extension';
      message: string;
    };

export type PickerBridgeFlowDependencies = {
  allowExtensionId: (extensionId: string) => boolean;
  exchangeCode: (input: {
    code: string;
    redirectUri: string;
    state: string;
  }) => Promise<{
    accessToken: string;
  }>;
  now?: () => Date;
  random?: () => string;
  resolveFiles: (input: {
    accessToken: string;
    requestedMimeTypes: readonly string[];
    pickedFileIds: readonly string[];
  }) => Promise<readonly PickerSelectedFile[]>;
  sessionTtlMs?: number;
};

export type PickerBridgeSessionStore = {
  createSession: (session: PickerBridgeSessionRecord) => void;
  getSession: (sessionId: string) => PickerBridgeSessionRecord | null;
  saveSession: (session: PickerBridgeSessionRecord) => void;
};

const DEFAULT_MIME_TYPES = [
  'application/vnd.google-apps.document',
  'application/vnd.google-apps.presentation',
  'application/vnd.google-apps.spreadsheet',
] as const;

function randomToken(random: () => string, length = 32) {
  const raw = random().replace(/[^a-zA-Z0-9]/g, '');
  return `${raw}${random().replace(/[^a-zA-Z0-9]/g, '')}`.slice(0, length);
}

function createDefaultSessionId(now: Date, random: () => string) {
  return `picker-${now.getTime()}-${randomToken(random, 18)}`;
}

function createDefaultState(now: Date, random: () => string) {
  return `state-${now.getTime()}-${randomToken(random, 24)}`;
}

function normalizeMimeTypes(mimeTypes: readonly string[]) {
  return [...new Set(mimeTypes.filter(Boolean))];
}

function isTerminalState(state: PickerBridgeSessionStatus) {
  return (
    state === 'selected' ||
    state === 'cancelled' ||
    state === 'expired' ||
    state === 'failed'
  );
}

export function createPickerBridgeSessionStore() {
  const sessions = new Map<string, PickerBridgeSessionRecord>();

  return {
    createSession(session: PickerBridgeSessionRecord) {
      sessions.set(session.sessionId, session);
    },
    getSession(sessionId: string) {
      return sessions.get(sessionId) ?? null;
    },
    saveSession(session: PickerBridgeSessionRecord) {
      sessions.set(session.sessionId, session);
    },
  } satisfies PickerBridgeSessionStore;
}

export function createPickerBridgeFlow(
  dependencies: PickerBridgeFlowDependencies,
  store: PickerBridgeSessionStore = createPickerBridgeSessionStore(),
) {
  const now = dependencies.now ?? (() => new Date());
  const random = dependencies.random ?? (() => crypto.randomUUID());
  const sessionTtlMs = dependencies.sessionTtlMs ?? 10 * 60 * 1000;

  function createSession(
    input: PickerBridgeCreateSessionInput,
  ): PickerBridgeCreateSessionResult | { code: string; message: string } {
    if (!dependencies.allowExtensionId(input.extensionId)) {
      return {
        code: 'unauthorized-extension',
        message: 'Extension ID is not allowlisted.',
      };
    }

    const createdAt = now();
    const sessionId = createDefaultSessionId(createdAt, random);
    const stateNonce = createDefaultState(createdAt, random);
    const expiresAt = new Date(
      createdAt.getTime() + sessionTtlMs,
    ).toISOString();
    const requestedMimeTypes = normalizeMimeTypes(
      input.requestedMimeTypes.length > 0
        ? input.requestedMimeTypes
        : DEFAULT_MIME_TYPES,
    );
    const session: PickerBridgeSessionRecord = {
      consumed: false,
      createdAt: createdAt.toISOString(),
      expiresAt,
      extensionId: input.extensionId,
      requestedMimeTypes,
      selectedFiles: [],
      sessionId,
      state: 'opening',
      stateNonce,
    };

    store.createSession(session);

    return {
      expiresAt,
      sessionId,
      startUrl:
        new URL('/picker/start', input.startOrigin).toString() +
        `?session=${encodeURIComponent(sessionId)}`,
      state: session.state,
    };
  }

  async function handleCallback(input: {
    code?: string;
    error?: string;
    pickedFileIds?: readonly string[];
    redirectUri: string;
    scope?: string;
    sessionId?: string;
    state?: string;
  }): Promise<PickerBridgeCallbackResult> {
    if (!input.sessionId || !input.state) {
      return {
        ok: false,
        code: 'malformed-callback',
        message: 'Missing callback state.',
      };
    }

    const session = store.getSession(input.sessionId);
    if (!session) {
      return {
        ok: false,
        code: 'malformed-callback',
        message: 'Unknown picker session.',
      };
    }

    if (session.expiresAt <= now().toISOString()) {
      session.state = 'expired';
      store.saveSession(session);
      return {
        ok: false,
        code: 'expired',
        message: 'Picker session expired.',
      };
    }

    if (session.stateNonce !== input.state) {
      return {
        ok: false,
        code: 'invalid-state',
        message: 'Picker state mismatch.',
      };
    }

    if (input.error) {
      session.state = 'cancelled';
      store.saveSession(session);
      return {
        ok: false,
        code: 'malformed-callback',
        message: input.error,
      };
    }

    if (
      !input.code ||
      !input.pickedFileIds ||
      input.pickedFileIds.length === 0
    ) {
      return {
        ok: false,
        code: 'malformed-callback',
        message: 'Picker callback is missing code or picked files.',
      };
    }

    try {
      const token = await dependencies.exchangeCode({
        code: input.code,
        redirectUri: input.redirectUri,
        state: input.state,
      });
      const files = await dependencies.resolveFiles({
        accessToken: token.accessToken,
        pickedFileIds: [...new Set(input.pickedFileIds)],
        requestedMimeTypes: session.requestedMimeTypes,
      });

      session.state = 'selected';
      session.selectedFiles = files;
      store.saveSession(session);

      return {
        ok: true,
        session,
      };
    } catch (error) {
      session.state = 'failed';
      store.saveSession(session);
      return {
        ok: false,
        code: 'exchange-failed',
        message:
          error instanceof Error ? error.message : 'Picker exchange failed.',
      };
    }
  }

  function getSessionStatus(sessionId: string) {
    const session = store.getSession(sessionId);
    if (!session) {
      return null;
    }

    if (
      !isTerminalState(session.state) &&
      session.expiresAt <= now().toISOString()
    ) {
      session.state = 'expired';
      store.saveSession(session);
    }

    return {
      consumed: session.consumed,
      expiresAt: session.expiresAt,
      files: session.selectedFiles,
      sessionId: session.sessionId,
      status: session.state,
    };
  }

  function consumeSession(sessionId: string) {
    const session = store.getSession(sessionId);
    if (!session) {
      return null;
    }

    if (session.consumed) {
      return {
        code: 'already-consumed',
        message: 'Picker result has already been consumed.',
      } as const;
    }

    session.consumed = true;
    store.saveSession(session);
    return {
      consumed: true,
      files: session.selectedFiles,
      sessionId: session.sessionId,
      status: session.state,
    };
  }

  return {
    consumeSession,
    createSession,
    getSessionStatus,
    handleCallback,
    store,
  };
}
