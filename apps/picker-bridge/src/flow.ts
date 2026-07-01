import { randomUUID } from 'node:crypto';

import {
  PICKER_ALLOWED_MIME_TYPES,
  type PickerAllowedMimeType,
  type PickerBridgeCallbackResult,
  type PickerBridgeCreateSessionInput,
  type PickerBridgeCreateSessionResult,
  type PickerBridgeFlowError,
  type PickerBridgeSessionRecord,
  type PickerBridgeSessionStatusResponse,
  type PickerSelectedFile,
  type PickerSessionStore,
} from './contracts';
import { createMemoryPickerSessionStore } from './store';

export type PickerBridgeFlowDependencies = {
  allowExtensionId: (extensionId: string) => boolean;
  createBindingToken: (session: PickerBridgeSessionRecord) => string;
  createSignedState: (session: PickerBridgeSessionRecord) => string;
  exchangeCode: (input: { code: string; redirectUri: string }) => Promise<{
    accessToken: string;
  }>;
  now?: () => Date;
  publicOrigin: string;
  random?: () => string;
  resolveFiles: (input: {
    accessToken: string;
    pickedFileIds: readonly string[];
    requestedMimeTypes: readonly PickerAllowedMimeType[];
  }) => Promise<readonly PickerSelectedFile[]>;
  sessionTtlMs?: number;
  verifySignedState: (value: string) => {
    expiresAt: string;
    sessionId: string;
    stateNonce: string;
  } | null;
};

function randomToken(random: () => string, length = 24) {
  const token = `${random()}${random()}${random()}`.replace(
    /[^a-zA-Z0-9]/g,
    '',
  );
  return token.slice(0, length);
}

function createSessionId(now: Date, random: () => string) {
  return `pbs_${now.getTime()}_${randomToken(random, 18)}`;
}

function createStateNonce(now: Date, random: () => string) {
  return `pst_${now.getTime()}_${randomToken(random, 24)}`;
}

function createFlowError(
  code: PickerBridgeFlowError['code'],
  message: string,
): PickerBridgeFlowError {
  return { code, message };
}

function normalizeRequestedMimeTypes(
  requestedMimeTypes: readonly string[] | undefined,
): readonly PickerAllowedMimeType[] {
  const normalized = [...new Set(requestedMimeTypes ?? [])].filter(
    (mimeType): mimeType is PickerAllowedMimeType =>
      PICKER_ALLOWED_MIME_TYPES.includes(mimeType as PickerAllowedMimeType),
  );

  return normalized.length > 0 ? normalized : PICKER_ALLOWED_MIME_TYPES;
}

function toStatusResponse(
  session: PickerBridgeSessionRecord,
): PickerBridgeSessionStatusResponse {
  return {
    consumed: session.consumed,
    error:
      session.state === 'cancelled'
        ? {
            code: 'cancelled',
            message: 'Picker selection was cancelled.',
          }
        : session.state === 'expired'
          ? {
              code: 'expired',
              message: 'Picker session expired.',
            }
          : session.state === 'failed'
            ? {
                code: 'failed',
                message: 'Picker selection failed.',
              }
            : null,
    expiresAt: session.expiresAt,
    selectedCount: session.selectedFiles.length,
    sessionId: session.sessionId,
    status: session.state,
  };
}

function parsePickedFileIds(values: readonly string[]) {
  const ids = values
    .flatMap((value) => value.split(','))
    .map((value) => value.trim())
    .filter(Boolean);

  return [...new Set(ids)];
}

export function createPickerBridgeFlow(
  dependencies: PickerBridgeFlowDependencies,
  store: PickerSessionStore = createMemoryPickerSessionStore(),
) {
  const now = dependencies.now ?? (() => new Date());
  const random = dependencies.random ?? (() => randomUUID());
  const sessionTtlMs = dependencies.sessionTtlMs ?? 10 * 60 * 1000;

  return {
    store,

    async createSession(
      input: PickerBridgeCreateSessionInput,
    ): Promise<PickerBridgeCreateSessionResult | PickerBridgeFlowError> {
      if (!dependencies.allowExtensionId(input.extensionId)) {
        return createFlowError(
          'unauthorized-extension',
          'Extension ID is not allowlisted.',
        );
      }

      const createdAt = now();
      const session: PickerBridgeSessionRecord = {
        consumed: false,
        createdAt: createdAt.toISOString(),
        expiresAt: new Date(createdAt.getTime() + sessionTtlMs).toISOString(),
        extensionId: input.extensionId,
        requestedMimeTypes: normalizeRequestedMimeTypes(
          input.requestedMimeTypes,
        ),
        selectedFiles: [],
        sessionId: createSessionId(createdAt, random),
        state: 'opening',
        stateNonce: createStateNonce(createdAt, random),
      };

      await store.create(session);

      return {
        bindingToken: dependencies.createBindingToken(session),
        expiresAt: session.expiresAt,
        sessionId: session.sessionId,
        startUrl: `${dependencies.publicOrigin}/picker/start?session=${encodeURIComponent(session.sessionId)}`,
        status: 'opening',
      };
    },

    async getSessionStatus(sessionId: string) {
      const session = await store.get(sessionId);
      if (!session) {
        return null;
      }

      if (
        session.state !== 'selected' &&
        session.state !== 'cancelled' &&
        session.state !== 'failed' &&
        Date.parse(session.expiresAt) <= now().getTime()
      ) {
        const updated = await store.update(sessionId, (current) => ({
          ...current,
          state: 'expired',
        }));
        return updated ? toStatusResponse(updated) : null;
      }

      return toStatusResponse(session);
    },

    async buildStartUrl(sessionId: string) {
      const session = await store.get(sessionId);
      if (!session) {
        return null;
      }

      if (Date.parse(session.expiresAt) <= now().getTime()) {
        await store.update(sessionId, (current) => ({
          ...current,
          state: 'expired',
        }));
        return null;
      }

      if (session.state === 'opening') {
        await store.update(sessionId, (current) => ({
          ...current,
          state: 'awaiting-selection',
        }));
      }

      return dependencies.createSignedState(session);
    },

    async handleCallback(input: {
      code?: string;
      error?: string;
      pickedFileIds?: readonly string[];
      redirectUri: string;
      state?: string;
    }): Promise<PickerBridgeCallbackResult> {
      if (!input.state) {
        return {
          ok: false,
          error: createFlowError(
            'malformed-callback',
            'Picker callback is missing state.',
          ),
        };
      }

      const verifiedState = dependencies.verifySignedState(input.state);
      if (!verifiedState) {
        return {
          ok: false,
          error: createFlowError('invalid-state', 'Picker state mismatch.'),
        };
      }

      const session = await store.get(verifiedState.sessionId);
      if (!session) {
        return {
          ok: false,
          error: createFlowError(
            'malformed-callback',
            'Unknown picker session.',
          ),
        };
      }

      if (
        session.stateNonce !== verifiedState.stateNonce ||
        session.expiresAt !== verifiedState.expiresAt
      ) {
        return {
          ok: false,
          error: createFlowError('invalid-state', 'Picker state mismatch.'),
        };
      }

      if (Date.parse(session.expiresAt) <= now().getTime()) {
        await store.update(session.sessionId, (current) => ({
          ...current,
          state: 'expired',
        }));
        return {
          ok: false,
          error: createFlowError('expired', 'Picker session expired.'),
        };
      }

      if (input.error) {
        const message =
          input.error === 'access_denied'
            ? 'Picker selection was cancelled.'
            : 'Picker authorization failed.';
        const nextState =
          input.error === 'access_denied' ? 'cancelled' : 'failed';
        await store.update(session.sessionId, (current) => ({
          ...current,
          state: nextState,
        }));
        return {
          ok: false,
          error: createFlowError(
            input.error === 'access_denied' ? 'cancelled' : 'failed',
            message,
          ),
        };
      }

      const pickedFileIds = parsePickedFileIds(input.pickedFileIds ?? []);
      if (!input.code || pickedFileIds.length === 0) {
        await store.update(session.sessionId, (current) => ({
          ...current,
          state: 'failed',
        }));
        return {
          ok: false,
          error: createFlowError(
            'malformed-callback',
            'Picker callback is missing a valid authorization result.',
          ),
        };
      }

      try {
        const token = await dependencies.exchangeCode({
          code: input.code,
          redirectUri: input.redirectUri,
        });
        const files = await dependencies.resolveFiles({
          accessToken: token.accessToken,
          pickedFileIds,
          requestedMimeTypes: session.requestedMimeTypes,
        });

        const updated = await store.update(session.sessionId, (current) => ({
          ...current,
          selectedFiles: files,
          state: 'selected',
        }));

        if (!updated) {
          return {
            ok: false,
            error: createFlowError('not-found', 'Picker session was removed.'),
          };
        }

        return {
          ok: true,
          session: updated,
        };
      } catch (error) {
        await store.update(session.sessionId, (current) => ({
          ...current,
          state: 'failed',
        }));
        return {
          ok: false,
          error: createFlowError(
            'exchange-failed',
            error instanceof Error ? error.message : 'Picker exchange failed.',
          ),
        };
      }
    },

    async consumeSession(sessionId: string) {
      return store.consume(sessionId);
    },
  };
}
