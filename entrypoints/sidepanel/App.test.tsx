import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { TabScanResult } from '../../src/collector/tab-scan';
import App, { EmptyState, ErrorBoundary } from './App';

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
  scanPayload?: TabScanResult;
  scanError?: Error;
  scanPromise?: Promise<unknown>;
}) {
  const scanPayload = options?.scanPayload ?? createScanPayload();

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
  afterEach(() => {
    vi.restoreAllMocks();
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

  it('filters scanned tabs by search, file type, pinned state, window, and tab group', async () => {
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
  });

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
  });

  it('changes placeholder content when navigation is clicked', async () => {
    render(<App />);

    await userEvent.click(screen.getByRole('button', { name: 'Process' }));
    expect(
      screen.getByRole('heading', { name: 'Choose files and actions' }),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Jobs' }));
    expect(screen.getByRole('heading', { name: 'Jobs' })).toBeInTheDocument();
    expect(screen.getByText('No jobs yet')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Results' }));
    expect(screen.getByText('No results yet')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Settings' }));
    expect(
      screen.getByText('Settings are not available yet'),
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
