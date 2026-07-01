import { startTransition, useEffect, useState } from 'react';

import { GOOGLE_OAUTH_SCOPES } from '../../src/auth/config';
import type { AuthErrorCode, AuthSnapshot } from '../../src/auth/model';
import { type RuntimeMessageClient } from '../../src/messaging/client';
import { MessageRequestError } from '../../src/messaging/contracts';
import {
  sendAuthConnect,
  sendAuthDisconnect,
  sendAuthRetry,
  sendAuthStatus,
} from '../../src/messaging/client';

type BusyState = 'connecting' | 'disconnecting' | 'reconnecting' | null;
type AuthUiState =
  | 'not-configured'
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'permission-denied'
  | 'cancelled'
  | 'token-expired'
  | 'insufficient-scope'
  | 'network-error'
  | 'reconnecting'
  | 'disconnecting';

type AuthUiError = {
  code: AuthErrorCode | 'NETWORK_ERROR';
  message: string;
};

type GoogleAuthSettingsProps = {
  runtime?: RuntimeMessageClient;
};

const SCOPE_LABELS: Record<string, string> = {
  'https://www.googleapis.com/auth/drive.file': 'Files selected with Picker',
  'https://www.googleapis.com/auth/documents.readonly':
    'Docs you can already open',
  'https://www.googleapis.com/auth/presentations.readonly':
    'Slides you can already open',
  'https://www.googleapis.com/auth/spreadsheets.readonly':
    'Sheets you can already open',
};

function getUiState(
  snapshot: AuthSnapshot | null,
  busy: BusyState,
  error: AuthUiError | null,
): AuthUiState {
  if (busy === 'connecting') {
    return 'connecting';
  }

  if (busy === 'disconnecting') {
    return 'disconnecting';
  }

  if (busy === 'reconnecting') {
    return 'reconnecting';
  }

  if (snapshot?.status === 'connected') {
    return 'connected';
  }

  if (snapshot?.status === 'not-configured') {
    return 'not-configured';
  }

  switch (error?.code) {
    case 'AUTH_DENIED':
      return 'permission-denied';
    case 'AUTH_CANCELLED':
      return 'cancelled';
    case 'TOKEN_EXPIRED':
      return 'token-expired';
    case 'INSUFFICIENT_SCOPE':
      return 'insufficient-scope';
    case 'NETWORK_ERROR':
      return 'network-error';
    default:
      return 'disconnected';
  }
}

function getStatusMessage(state: AuthUiState): string {
  switch (state) {
    case 'not-configured':
      return 'Google OAuth is not configured for this build.';
    case 'connecting':
      return 'Connecting to Google...';
    case 'connected':
      return 'Google is connected.';
    case 'permission-denied':
      return 'Google access was denied.';
    case 'cancelled':
      return 'Google connection was cancelled.';
    case 'token-expired':
      return 'Google access expired. Reconnect to continue.';
    case 'insufficient-scope':
      return 'Google access did not grant the required scope.';
    case 'network-error':
      return 'Google connection could not be completed because of a network error.';
    case 'reconnecting':
      return 'Reconnecting to Google...';
    case 'disconnecting':
      return 'Disconnecting Google...';
    default:
      return 'Google is not connected.';
  }
}

function toUiError(error: unknown): AuthUiError {
  if (error instanceof MessageRequestError) {
    return {
      code: error.code as AuthErrorCode,
      message: error.message,
    };
  }

  if (error instanceof Error) {
    return {
      code: 'NETWORK_ERROR',
      message: error.message || 'Request failed.',
    };
  }

  return {
    code: 'NETWORK_ERROR',
    message: 'Request failed.',
  };
}

export function GoogleAuthSettings({ runtime }: GoogleAuthSettingsProps) {
  const [snapshot, setSnapshot] = useState<AuthSnapshot | null>(null);
  const [busy, setBusy] = useState<BusyState>(null);
  const [error, setError] = useState<AuthUiError | null>(null);
  const [showSetupHint, setShowSetupHint] = useState(false);

  useEffect(() => {
    let isActive = true;

    if (!runtime) {
      startTransition(() => {
        if (!isActive) {
          return;
        }

        setSnapshot({
          configured: false,
          status: 'not-configured',
          scopes: [...GOOGLE_OAUTH_SCOPES],
          grantedScopes: [],
          canConnect: false,
          canDisconnect: false,
          canRetry: false,
          error: null,
        });
      });

      return () => {
        isActive = false;
      };
    }

    void (async () => {
      try {
        const response = await sendAuthStatus(runtime);
        if (!isActive) {
          return;
        }

        startTransition(() => {
          setSnapshot(response.payload);
          setError(null);
        });
      } catch (nextError) {
        if (!isActive) {
          return;
        }

        const nextUiError = toUiError(nextError);
        startTransition(() => {
          setError(nextUiError);
          setSnapshot(
            (current) =>
              current ?? {
                configured: true,
                status: 'disconnected',
                scopes: [...GOOGLE_OAUTH_SCOPES],
                grantedScopes: [],
                canConnect: true,
                canDisconnect: false,
                canRetry: true,
                error: null,
              },
          );
        });
      }
    })();

    return () => {
      isActive = false;
    };
  }, [runtime]);

  async function handleConnect() {
    if (!runtime || busy) {
      return;
    }

    setBusy('connecting');
    try {
      const response = await sendAuthConnect(runtime);
      setSnapshot(response.payload);
      setError(null);
    } catch (nextError) {
      setError(toUiError(nextError));
      setSnapshot(
        (current) =>
          current ?? {
            configured: true,
            status: 'disconnected',
            scopes: [...GOOGLE_OAUTH_SCOPES],
            grantedScopes: [],
            canConnect: true,
            canDisconnect: false,
            canRetry: true,
            error: null,
          },
      );
    } finally {
      setBusy(null);
    }
  }

  async function handleRetry() {
    if (!runtime || busy) {
      return;
    }

    setBusy('reconnecting');
    try {
      const response = await sendAuthRetry(runtime);
      setSnapshot(response.payload);
      setError(null);
    } catch (nextError) {
      setError(toUiError(nextError));
    } finally {
      setBusy(null);
    }
  }

  async function handleDisconnect() {
    if (!runtime || busy) {
      return;
    }

    setBusy('disconnecting');
    try {
      const response = await sendAuthDisconnect(runtime);
      setSnapshot(response.payload);
      setError(null);
    } catch (nextError) {
      setError(toUiError(nextError));
    } finally {
      setBusy(null);
    }
  }

  const state = getUiState(snapshot, busy, error);
  const statusMessage = getStatusMessage(state);
  const scopeSummary = (
    snapshot?.scopes.length ? snapshot.scopes : [...GOOGLE_OAUTH_SCOPES]
  ).map((scope) => SCOPE_LABELS[scope] ?? scope);

  return (
    <section
      className="view-panel auth-panel"
      aria-labelledby="settings-heading"
    >
      <div className="view-panel__header">
        <p className="eyebrow">Workspace BatchFlow</p>
        <h2 id="settings-heading">Google access</h2>
        <p>
          Connect Google to resolve browser-tab Workspace files with the
          narrowest read-only scopes needed for Docs, Sheets, Slides, and
          Picker-selected files.
        </p>
      </div>

      <section
        className="collector-section"
        aria-labelledby="auth-status-heading"
      >
        <div className="collector-section__header">
          <div>
            <h3 id="auth-status-heading">Connection status</h3>
            <p>
              OAuth runs through the background service worker, not directly
              from React.
            </p>
          </div>
        </div>

        <div className="auth-panel__status">
          <p className="auth-panel__state-label">State</p>
          <p
            className="auth-panel__state-value"
            role="status"
            aria-live="polite"
            aria-label="Google connection status"
          >
            {statusMessage}
          </p>
        </div>

        {error ? (
          <p className="collector-alert" role="alert">
            {error.message}
          </p>
        ) : null}

        <div className="auth-panel__actions">
          <button
            type="button"
            onClick={handleConnect}
            disabled={
              !runtime ||
              busy !== null ||
              state === 'connected' ||
              state === 'not-configured'
            }
          >
            Connect Google
          </button>
          <button
            type="button"
            onClick={handleRetry}
            disabled={!runtime || busy !== null || state === 'connected'}
          >
            Retry
          </button>
          <button
            type="button"
            onClick={handleDisconnect}
            disabled={!runtime || busy !== null || state !== 'connected'}
          >
            Disconnect
          </button>
        </div>

        <div className="auth-panel__copy">
          <p>Current Google access uses these scopes:</p>
          <ul>
            {scopeSummary.map((label) => (
              <li key={label}>{label}</li>
            ))}
          </ul>
          <p>
            Sensitive read-only Workspace scopes require OAuth app verification
            before public release. Picker still uses `drive.file` for app-scoped
            file selection.
          </p>
        </div>
      </section>

      <section
        className="collector-section"
        aria-labelledby="auth-privacy-heading"
      >
        <div className="collector-section__header">
          <div>
            <h3 id="auth-privacy-heading">Privacy and behavior</h3>
            <p>Current implementation guarantees that:</p>
          </div>
        </div>
        <ul className="auth-panel__privacy-list">
          <li>Tab Collector remains usable without connecting Google.</li>
          <li>Access tokens are never shown in this UI.</li>
          <li>
            Access tokens are not stored in extension local state for long-term
            reuse.
          </li>
          <li>
            Public and authenticated Workspace resolution stay behind the
            background layer.
          </li>
        </ul>
      </section>

      {import.meta.env.MODE !== 'production' ? (
        <section
          className="collector-section"
          aria-labelledby="auth-setup-heading"
        >
          <div className="collector-section__header">
            <div>
              <h3 id="auth-setup-heading">Development setup</h3>
              <p>Use the repository guide before testing real OAuth flows.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowSetupHint((value) => !value)}
          >
            {showSetupHint ? 'Hide setup help' : 'Show setup help'}
          </button>
          {showSetupHint ? (
            <div className="auth-panel__setup-hint">
              <p>Read `docs/GOOGLE_CLOUD_SETUP.md` in the repository.</p>
              <p>
                Configure `WXT_GOOGLE_OAUTH_CLIENT_ID`, then rebuild the
                extension before testing a real consent flow. Legacy `WBF_*`
                OAuth variables are still accepted locally during migration.
                Browser-tab resolution now requests the sensitive read-only
                Workspace scopes documented in `docs/API_SCOPES.md`.
              </p>
            </div>
          ) : null}
        </section>
      ) : null}
    </section>
  );
}
