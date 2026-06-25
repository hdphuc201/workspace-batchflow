import 'fake-indexeddb/auto';

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { AuthSnapshot } from '../../src/auth/model';
import type { TabScanResult } from '../../src/collector/tab-scan';
import type {
  SavedSession,
  SavedSessionDraft,
} from '../../src/collector/sessions';
import App, { EmptyState, ErrorBoundary } from './App';

const DATABASE_NAME = 'workspace-batchflow';
let savedSessionsStore: SavedSession[] = [];

vi.mock('../../src/collector/sessions', async () => {
  const actual = await vi.importActual<
    typeof import('../../src/collector/sessions')
  >('../../src/collector/sessions');

  function createSessionFromDraft(
    draft: SavedSessionDraft,
    existing?: SavedSession,
  ): SavedSession {
    const nowIso = (draft.now ?? new Date()).toISOString();

    return {
      schemaVersion: actual.SAVED_SESSION_SCHEMA_VERSION,
      id: existing?.id ?? `session-${savedSessionsStore.length + 1}`,
      name: draft.name.trim(),
      createdAt: existing?.createdAt ?? nowIso,
      updatedAt: nowIso,
      tabs: draft.tabs.map((tab) => ({
        title: tab.title,
        url: 'sourceUrl' in tab ? tab.sourceUrl : tab.url,
        normalizedUrl: tab.normalizedUrl,
        domain: tab.domain,
        fileType: tab.fileType,
        fileId: tab.fileId,
        publishedFormId: tab.publishedFormId,
        internalItemId: tab.internalItemId,
        internalItemKind: tab.internalItemKind,
        isWorkspaceUrl: tab.isWorkspaceUrl,
        isSupported: tab.isSupported,
        unsupportedReason: tab.unsupportedReason,
        urlKind: tab.urlKind,
        windowId: tab.windowId,
        windowIndex: tab.windowIndex,
        tabIndex: tab.tabIndex,
        browserOrder: tab.browserOrder,
        groupId: tab.groupId,
        pinned: tab.pinned,
        favIconUrl: tab.favIconUrl,
      })),
      outputPreferences: draft.outputPreferences,
    };
  }

  function replaceSession(session: SavedSession) {
    savedSessionsStore = [
      session,
      ...savedSessionsStore.filter((current) => current.id !== session.id),
    ];
  }

  return {
    ...actual,
    createSavedSessionRepository: () => ({
      listSessions: async () => [...savedSessionsStore],
      saveSession: async (draft: SavedSessionDraft) => {
        const session = createSessionFromDraft(draft);
        replaceSession(session);
        return session;
      },
      renameSession: async (id: string, name: string) => {
        const current = savedSessionsStore.find((session) => session.id === id);
        if (!current) {
          throw new Error('Saved session was not found.');
        }

        const renamed = createSessionFromDraft(
          {
            name,
            tabs: current.tabs,
            outputPreferences: current.outputPreferences,
            now: new Date(),
          },
          current,
        );

        replaceSession(renamed);
        return renamed;
      },
      duplicateSession: async (id: string) => {
        const current = savedSessionsStore.find((session) => session.id === id);
        if (!current) {
          throw new Error('Saved session was not found.');
        }

        const duplicated = createSessionFromDraft(
          {
            name: `${current.name} copy`,
            tabs: current.tabs,
            outputPreferences: current.outputPreferences,
            now: new Date(),
          },
          undefined,
        );

        replaceSession(duplicated);
        return duplicated;
      },
      deleteSession: async (id: string) => {
        savedSessionsStore = savedSessionsStore.filter(
          (session) => session.id !== id,
        );
      },
      importSessions: async (archive: { sessions: SavedSession[] }) => {
        for (const session of archive.sessions) {
          replaceSession(session);
        }

        return archive.sessions;
      },
    }),
  };
});

function ThrowingView({ shouldThrow }: { shouldThrow: boolean }) {
  if (shouldThrow) {
    throw new Error('Test render failure');
  }

  return <p>Recovered view</p>;
}

function createScanPayload(): TabScanResult {
  return {
    scope: {
      scope: 'all-windows',
    },
    scannedAt: '2026-06-22T21:00:00.000Z',
    tabs: [
      {
        tabId: 1,
        windowId: 11,
        windowIndex: 0,
        tabIndex: 0,
        browserOrder: 1,
        title: 'Important Doc',
        url: 'https://docs.google.com/document/d/doc-1/edit?tab=tab-a',
        favIconUrl: 'https://example.com/doc.ico',
        groupId: 7,
        pinned: true,
        active: true,
        highlighted: true,
        status: 'complete',
        isChromeInternal: false,
        isExtensionPage: false,
      },
      {
        tabId: 2,
        windowId: 11,
        windowIndex: 0,
        tabIndex: 1,
        browserOrder: 2,
        title: 'Important Doc duplicate',
        url: 'https://docs.google.com/document/d/doc-1/view?tab=tab-b',
        groupId: 7,
        pinned: false,
        active: false,
        highlighted: false,
        status: 'complete',
        isChromeInternal: false,
        isExtensionPage: false,
      },
      {
        tabId: 3,
        windowId: 12,
        windowIndex: 1,
        tabIndex: 0,
        browserOrder: 3,
        title: 'Quarterly Sheet',
        url: 'https://docs.google.com/spreadsheets/d/sheet-1/edit#gid=100',
        groupId: 8,
        pinned: false,
        active: false,
        highlighted: false,
        status: 'complete',
        isChromeInternal: false,
        isExtensionPage: false,
      },
      {
        tabId: 4,
        windowId: 12,
        windowIndex: 1,
        tabIndex: 1,
        browserOrder: 4,
        title: 'Reference blog',
        url: 'https://example.com/blog',
        groupId: null,
        pinned: false,
        active: false,
        highlighted: false,
        status: 'complete',
        isChromeInternal: false,
        isExtensionPage: false,
      },
      {
        tabId: 5,
        windowId: 12,
        windowIndex: 1,
        tabIndex: 2,
        browserOrder: 5,
        title: 'Pending internal',
        pendingUrl: 'chrome://settings',
        groupId: null,
        pinned: false,
        active: false,
        highlighted: false,
        status: 'loading',
        isChromeInternal: true,
        isExtensionPage: false,
      },
    ],
    metadata: {
      currentWindowId: null,
      activeTabId: null,
      currentGroupId: null,
      windowCount: 2,
      unsupportedWindowIds: [],
    },
  };
}

function installBrowserRuntime(options?: {
  authConnectErrorCode?: string;
  authConnectErrorMessage?: string;
  authSnapshot?: AuthSnapshot;
  scanPayload?: TabScanResult;
  scanError?: Error;
  scanPromise?: Promise<unknown>;
}) {
  const scanPayload = options?.scanPayload ?? createScanPayload();
  const authSnapshot =
    options?.authSnapshot ??
    ({
      configured: true,
      status: 'disconnected',
      scopes: ['https://www.googleapis.com/auth/drive.file'],
      grantedScopes: [],
      canConnect: true,
      canDisconnect: false,
      canRetry: true,
      error: null,
    } satisfies AuthSnapshot);

  (
    globalThis as typeof globalThis & {
      browser?: {
        runtime?: {
          sendMessage?: (message: {
            requestId: string;
            type: string;
            payload: object;
          }) => Promise<unknown>;
        };
      };
    }
  ).browser = {
    runtime: {
      sendMessage: vi.fn((message) => {
        if (message.type === 'core/ping') {
          return Promise.resolve({
            requestId: message.requestId,
            ok: true,
            type: 'core/ping',
            payload: {
              status: 'ok',
              version: '0.0.0',
            },
          });
        }

        if (message.type === 'auth/status') {
          return Promise.resolve({
            requestId: message.requestId,
            ok: true,
            type: 'auth/status',
            payload: authSnapshot,
          });
        }

        if (message.type === 'auth/connect') {
          if (options?.authConnectErrorCode) {
            return Promise.resolve({
              requestId: message.requestId,
              ok: false,
              error: {
                code: options.authConnectErrorCode,
                message:
                  options.authConnectErrorMessage ??
                  'Google authorization failed.',
              },
            });
          }

          return Promise.resolve({
            requestId: message.requestId,
            ok: true,
            type: 'auth/connect',
            payload: {
              ...authSnapshot,
              status: 'connected',
              canConnect: false,
              canDisconnect: true,
              canRetry: false,
              grantedScopes: ['https://www.googleapis.com/auth/drive.file'],
            },
          });
        }

        if (message.type === 'auth/disconnect') {
          return Promise.resolve({
            requestId: message.requestId,
            ok: true,
            type: 'auth/disconnect',
            payload: authSnapshot,
          });
        }

        if (message.type === 'auth/retry') {
          return Promise.resolve({
            requestId: message.requestId,
            ok: true,
            type: 'auth/retry',
            payload: {
              ...authSnapshot,
              status: 'connected',
              canConnect: false,
              canDisconnect: true,
              canRetry: false,
              grantedScopes: ['https://www.googleapis.com/auth/drive.file'],
            },
          });
        }

        if (options?.scanPromise) {
          return options.scanPromise;
        }

        if (options?.scanError) {
          return Promise.reject(options.scanError);
        }

        return Promise.resolve({
          requestId: message.requestId,
          ok: true,
          type: 'collector/scan-tabs',
          payload: scanPayload,
        });
      }),
    },
  };
}

function getCollectorTitles(container: HTMLElement) {
  return [...container.querySelectorAll('.collector-item__title')].map((node) =>
    node.textContent?.trim(),
  );
}

describe('side panel App', () => {
  afterEach(async () => {
    // Prevent fake timers from leaking into later suites during full-run quality gates.
    vi.useRealTimers();
    vi.restoreAllMocks();
    savedSessionsStore = [];
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.deleteDatabase(DATABASE_NAME);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    }).catch(() => undefined);
    delete (
      globalThis as typeof globalThis & {
        browser?: unknown;
      }
    ).browser;
  });

  it('renders the application shell and collector empty state', () => {
    render(<App />);

    expect(
      screen.getByRole('heading', { name: 'Workspace BatchFlow' }),
    ).toBeInTheDocument();
    expect(
      screen.getByLabelText('Workspace BatchFlow sections'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Application status')).toBeInTheDocument();
    expect(screen.getByText('No tabs collected yet')).toBeInTheDocument();
  });

  it('renders all navigation items with accessible names', () => {
    render(<App />);

    for (const label of ['Collect', 'Process', 'Jobs', 'Results', 'Settings']) {
      expect(screen.getByRole('button', { name: label })).toBeInTheDocument();
    }

    expect(screen.getByLabelText('Scan scope')).toBeInTheDocument();
    expect(screen.getByLabelText('Search title or URL')).toBeInTheDocument();
    expect(screen.getByLabelText('Dedupe mode')).toBeInTheDocument();
  });

  it('scans tabs successfully and preserves browser order in the list', async () => {
    installBrowserRuntime();
    const { container } = render(<App />);

    await userEvent.click(screen.getByRole('button', { name: 'Scan tabs' }));

    expect(await screen.findByText('Important Doc')).toBeInTheDocument();
    expect(getCollectorTitles(container)).toEqual([
      'Important Doc',
      'Important Doc duplicate',
      'Quarterly Sheet',
      'Reference blog',
      'Pending internal',
    ]);
    expect(
      screen.getByText(/Background connected\. v0\.0\.0/),
    ).toBeInTheDocument();
  });

  it('shows a loading state while scan results are pending', async () => {
    let resolveScan: ((value: unknown) => void) | undefined;
    let pendingRequestId = '';
    (
      globalThis as typeof globalThis & {
        browser?: {
          runtime?: {
            sendMessage?: (message: {
              requestId: string;
              type: string;
              payload: object;
            }) => Promise<unknown>;
          };
        };
      }
    ).browser = {
      runtime: {
        sendMessage: vi.fn((message) => {
          if (message.type === 'core/ping') {
            return Promise.resolve({
              requestId: message.requestId,
              ok: true,
              type: 'core/ping',
              payload: {
                status: 'ok',
                version: '0.0.0',
              },
            });
          }

          return new Promise((resolve) => {
            pendingRequestId = message.requestId;
            resolveScan = resolve;
          });
        }),
      },
    };

    render(<App />);
    await userEvent.click(screen.getByRole('button', { name: 'Scan tabs' }));

    expect(
      screen.getByRole('status', { name: 'Loading collected browser tabs' }),
    ).toBeInTheDocument();

    resolveScan?.({
      requestId: pendingRequestId,
      ok: true,
      type: 'collector/scan-tabs',
      payload: createScanPayload(),
    });

    expect(await screen.findByText('Quarterly Sheet')).toBeInTheDocument();
  });

  it('renders scan errors without reporting false success', async () => {
    installBrowserRuntime({
      scanError: new Error('Browser tab scan failed.'),
    });

    render(<App />);
    await userEvent.click(screen.getByRole('button', { name: 'Scan tabs' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Browser tab scan failed.',
    );
  });

  it(
    'filters scanned tabs by search, file type, pinned state, window, and tab group',
    async () => {
    installBrowserRuntime();
    render(<App />);
    await userEvent.click(screen.getByRole('button', { name: 'Scan tabs' }));
    await screen.findByText('Important Doc');

    await userEvent.type(
      screen.getByRole('searchbox', { name: 'Search title or URL' }),
      'sheet',
    );
    expect(screen.getByText('Quarterly Sheet')).toBeInTheDocument();
    expect(screen.queryByText('Reference blog')).not.toBeInTheDocument();

    await userEvent.clear(
      screen.getByRole('searchbox', { name: 'Search title or URL' }),
    );
    await userEvent.selectOptions(
      screen.getByRole('combobox', { name: 'File type filter' }),
      'google-drive',
    );
    expect(
      screen.getByText('No tabs match the current filters'),
    ).toBeInTheDocument();

    await userEvent.selectOptions(
      screen.getByRole('combobox', { name: 'File type filter' }),
      'google-sheets',
    );
    expect(screen.getByText('Quarterly Sheet')).toBeInTheDocument();

    await userEvent.selectOptions(
      screen.getByRole('combobox', { name: 'File type filter' }),
      'all',
    );
    await userEvent.selectOptions(
      screen.getByRole('combobox', { name: 'Pinned filter' }),
      'pinned',
    );
    expect(screen.getByText('Important Doc')).toBeInTheDocument();
    expect(screen.queryByText('Quarterly Sheet')).not.toBeInTheDocument();

    await userEvent.selectOptions(
      screen.getByRole('combobox', { name: 'Pinned filter' }),
      'all',
    );
    await userEvent.selectOptions(
      screen.getByRole('combobox', { name: 'Window filter' }),
      '12',
    );
    expect(screen.getByText('Quarterly Sheet')).toBeInTheDocument();
    expect(screen.queryByText('Important Doc')).not.toBeInTheDocument();

    await userEvent.selectOptions(
      screen.getByRole('combobox', { name: 'Window filter' }),
      'all',
    );
    await userEvent.selectOptions(
      screen.getByRole('combobox', { name: 'Tab group filter' }),
      '8',
    );
    expect(screen.getByText('Quarterly Sheet')).toBeInTheDocument();
    expect(screen.queryByText('Important Doc')).not.toBeInTheDocument();
  },
  10000,
  );

  it('applies dedupe mode and selection controls against visible items only', async () => {
    installBrowserRuntime();
    render(<App />);
    await userEvent.click(screen.getByRole('button', { name: 'Scan tabs' }));
    await screen.findByText('Important Doc');

    await userEvent.selectOptions(
      screen.getByRole('combobox', { name: 'Dedupe mode' }),
      'workspace-file',
    );

    expect(
      screen.queryByText('Important Doc duplicate'),
    ).not.toBeInTheDocument();

    await userEvent.click(
      screen.getByRole('button', { name: 'Select all visible' }),
    );
    expect(screen.getByText('4 selected')).toBeInTheDocument();

    await userEvent.click(
      screen.getByRole('button', { name: 'Invert visible' }),
    );
    expect(screen.getByText('0 selected')).toBeInTheDocument();
  });

  it('updates the output preview from the selected tabs', async () => {
    installBrowserRuntime();
    render(<App />);
    await userEvent.click(screen.getByRole('button', { name: 'Scan tabs' }));
    await screen.findByText('Important Doc');

    await userEvent.click(
      screen.getByRole('button', { name: 'Select all visible' }),
    );
    await userEvent.selectOptions(
      screen.getByRole('combobox', { name: 'Output format' }),
      'title-only',
    );

    expect(
      screen.getByRole('textbox', { name: 'Output preview textarea' }),
    ).toHaveValue(
      [
        'Important Doc',
        'Important Doc duplicate',
        'Quarterly Sheet',
        'Reference blog',
        'Pending internal',
      ].join('\n'),
    );
  });

  it('copies the preview output for the current selection', async () => {
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });

    installBrowserRuntime();
    render(<App />);
    await userEvent.click(screen.getByRole('button', { name: 'Scan tabs' }));
    await screen.findByText('Important Doc');
    await userEvent.click(
      screen.getByRole('button', { name: 'Select all visible' }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Copy preview' }));

    expect(writeText).toHaveBeenCalled();
    expect(screen.getByText('Preview copied.')).toBeInTheDocument();
  }, 10000);

  it('saves, reloads, and restores a saved session', async () => {
    installBrowserRuntime();
    const user = userEvent.setup();
    const { unmount } = render(<App />);

    await user.click(screen.getByRole('button', { name: 'Scan tabs' }));
    await screen.findByText('Important Doc');
    await user.click(
      screen.getByRole('button', { name: 'Select all visible' }),
    );
    await screen.findByText('5 selected');
    await user.clear(screen.getByRole('textbox', { name: 'Session name' }));
    await user.type(
      screen.getByRole('textbox', { name: 'Session name' }),
      'Persistent tabs',
    );
    await user.click(
      screen.getByRole('button', { name: 'Save current selection' }),
    );

    expect(savedSessionsStore).toHaveLength(1);
    expect(savedSessionsStore[0].name).toBe('Persistent tabs');

    unmount();
    render(<App />);

    expect(await screen.findByText('Persistent tabs')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Scan tabs' }));
    await screen.findByText('Important Doc');
    await user.click(screen.getByRole('button', { name: 'Restore selection' }));
    expect(screen.getByText('5 selected')).toBeInTheDocument();
  }, 10000);

  it('changes placeholder content when navigation is clicked', async () => {
    installBrowserRuntime();
    render(<App />);

    await userEvent.click(screen.getByRole('button', { name: 'Process' }));
    expect(screen.getByRole('heading', { name: 'Explorer' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Jobs' }));
    expect(screen.getByRole('heading', { name: 'Jobs' })).toBeInTheDocument();
    expect(screen.getByText('No jobs yet')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Results' }));
    expect(screen.getByText('No results yet')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Settings' }));
    expect(
      await screen.findByRole('heading', { name: 'Google access' }),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Process' }));
    expect(
      await screen.findByRole('heading', { name: 'Explorer' }),
    ).toBeInTheDocument();
  });

  it('renders the reusable empty state', () => {
    render(<EmptyState title="Nothing here" body="Add content later." />);

    expect(screen.getByText('Nothing here')).toBeInTheDocument();
    expect(screen.getByText('Add content later.')).toBeInTheDocument();
  });

  it('renders an error fallback without exposing a stack trace and retries', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { rerender } = render(
      <ErrorBoundary>
        <ThrowingView shouldThrow />
      </ErrorBoundary>,
    );

    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(
      screen.getByText('Workspace BatchFlow could not render this view.'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Error:/)).not.toBeInTheDocument();
    expect(screen.queryByText(/at ThrowingView/)).not.toBeInTheDocument();

    rerender(
      <ErrorBoundary>
        <ThrowingView shouldThrow={false} />
      </ErrorBoundary>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(screen.getByText('Recovered view')).toBeInTheDocument();
  });
});
