import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createMemoryStorageArea } from '../../src/storage/settings';
import { ExplorerWorkspaceView } from './ExplorerWorkspace';

function createExplorerScanPayload() {
  return {
    metadata: {
      activeTabId: null,
      currentGroupId: null,
      currentWindowId: null,
      unsupportedWindowIds: [],
      windowCount: 1,
    },
    scannedAt: '2026-06-25T00:00:00.000Z',
    scope: {
      scope: 'current-window',
    },
    tabs: [
      {
        active: true,
        browserOrder: 1,
        favIconUrl: undefined,
        groupId: null,
        highlighted: true,
        isChromeInternal: false,
        isExtensionPage: false,
        pinned: false,
        status: 'complete',
        tabId: 1,
        tabIndex: 0,
        title: 'Doc tab',
        url: 'https://docs.google.com/document/d/doc-1/edit?tab=tab-child-1',
        windowId: 1,
        windowIndex: 0,
      },
      {
        active: false,
        browserOrder: 2,
        favIconUrl: undefined,
        groupId: null,
        highlighted: false,
        isChromeInternal: false,
        isExtensionPage: false,
        pinned: false,
        status: 'complete',
        tabId: 2,
        tabIndex: 1,
        title: 'Doc duplicate',
        url: 'https://docs.google.com/document/d/doc-1/edit?tab=tab-root-1',
        windowId: 1,
        windowIndex: 0,
      },
      {
        active: false,
        browserOrder: 3,
        favIconUrl: undefined,
        groupId: null,
        highlighted: false,
        isChromeInternal: false,
        isExtensionPage: false,
        pinned: false,
        status: 'complete',
        tabId: 3,
        tabIndex: 2,
        title: 'Sheet tab',
        url: 'https://docs.google.com/spreadsheets/d/sheet-1/edit#gid=100',
        windowId: 1,
        windowIndex: 0,
      },
      {
        active: false,
        browserOrder: 4,
        favIconUrl: undefined,
        groupId: null,
        highlighted: false,
        isChromeInternal: false,
        isExtensionPage: false,
        pinned: false,
        status: 'complete',
        tabId: 4,
        tabIndex: 3,
        title: 'Slide tab',
        url: 'https://docs.google.com/presentation/d/slide-1/edit#slide=id.slide-b',
        windowId: 1,
        windowIndex: 0,
      },
    ],
  };
}

function installBrowserRuntime(storageLocal = createMemoryStorageArea()) {
  let copiedText = '';
  const writeText = vi.fn(async () => {
    throw new Error('clipboard unavailable');
  });
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    get: () => ({ writeText }),
  });
  Object.defineProperty(document, 'execCommand', {
    configurable: true,
    value: vi.fn((command: string) => {
      if (command !== 'copy') {
        return false;
      }
      copiedText = document.querySelector('textarea')?.value ?? '';
      return true;
    }),
  });

  (
    globalThis as typeof globalThis & {
      browser?: {
        runtime?: {
          sendMessage?: (message: {
            requestId: string;
            type: string;
            payload: unknown;
          }) => Promise<unknown>;
        };
        storage?: {
          local?: typeof storageLocal;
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
            payload: {
              status: 'ok',
              version: '0.0.0',
            },
            type: 'core/ping',
          });
        }

        if (message.type === 'collector/scan-tabs') {
          return Promise.resolve({
            requestId: message.requestId,
            ok: true,
            payload: createExplorerScanPayload(),
            type: 'collector/scan-tabs',
          });
        }

        if (
          message.type === 'explorer/resolve-file' &&
          message.payload.fileId === 'doc-1'
        ) {
          return Promise.resolve({
            requestId: message.requestId,
            ok: true,
            payload: {
              drive: {
                error: null,
                metadata: {
                  fileId: 'doc-1',
                  kind: 'google-docs',
                  isReadOnly: false,
                  isSharedDriveItem: false,
                  shortcut: null,
                },
                ok: true,
                reference: {
                  fileId: 'doc-1',
                  source: 'browser-tab',
                },
              },
              resolution: {
                message: null,
                mode: 'authenticated',
                status: 'authenticated-accessible',
              },
              structure: {
                error: null,
                kind: 'google-docs',
                ok: true,
                structure: {
                  activeTabId: 'tab-child-1',
                  documentId: 'doc-1',
                  isLegacyFallback: false,
                  isReadOnly: false,
                  tabs: [
                    {
                      children: [
                        {
                          children: [],
                          depth: 1,
                          id: 'tab:tab-child-1',
                          index: 0,
                          isActive: true,
                          isLegacyFallback: false,
                          parentId: 'tab:tab-root-1',
                          tabId: 'tab-child-1',
                          title: 'Child Tab',
                          webViewLink:
                            'https://docs.google.com/document/d/doc-1/edit?tab=tab-child-1',
                        },
                      ],
                      depth: 0,
                      id: 'tab:tab-root-1',
                      index: 0,
                      isActive: false,
                      isLegacyFallback: false,
                      parentId: null,
                      tabId: 'tab-root-1',
                      title: 'Overview',
                      webViewLink:
                        'https://docs.google.com/document/d/doc-1/edit?tab=tab-root-1',
                    },
                  ],
                  title: 'Doc file',
                  webViewLink: 'https://docs.google.com/document/d/doc-1/edit',
                },
              },
            },
            type: 'explorer/resolve-file',
          });
        }

        if (
          message.type === 'explorer/resolve-file' &&
          message.payload.fileId === 'sheet-1'
        ) {
          return Promise.resolve({
            requestId: message.requestId,
            ok: true,
            payload: {
              drive: {
                error: null,
                metadata: {
                  fileId: 'sheet-1',
                  kind: 'google-sheets',
                  isReadOnly: true,
                  isSharedDriveItem: true,
                  shortcut: null,
                },
                ok: true,
                reference: {
                  fileId: 'sheet-1',
                  source: 'browser-tab',
                },
              },
              resolution: {
                message: 'Sheet metadata unavailable.',
                mode: 'authenticated',
                status: 'file-not-found',
              },
              structure: {
                error: {
                  code: 'not-found',
                  message: 'Sheet metadata unavailable.',
                },
                kind: 'google-sheets',
                ok: false,
                structure: null,
              },
            },
            type: 'explorer/resolve-file',
          });
        }

        if (
          message.type === 'explorer/resolve-file' &&
          message.payload.fileId === 'slide-1'
        ) {
          return Promise.resolve({
            requestId: message.requestId,
            ok: true,
            payload: {
              drive: {
                error: {
                  code: 'invalid-response',
                  message:
                    'This Slides link points to an Office-format file. Office files opened in Google editors are not supported in this task.',
                },
                metadata: null,
                ok: false,
                reference: {
                  fileId: 'slide-1',
                  source: 'browser-tab',
                },
              },
              resolution: {
                message:
                  'This Slides link points to an Office-format file. Office files opened in Google editors are not supported in this task.',
                mode: 'authenticated',
                status: 'unsupported-file-type',
              },
              structure: null,
            },
            type: 'explorer/resolve-file',
          });
        }

        return Promise.resolve({
          requestId: message.requestId,
          ok: false,
          error: {
            code: 'NOT_FOUND',
            message: 'No mock response.',
          },
        });
      }),
    },
    storage: {
      local: storageLocal,
    },
  };

  return { storageLocal, writeText, getCopiedText: () => copiedText };
}

function installOfficeBrowserRuntime(storageLocal = createMemoryStorageArea()) {
  let copiedText = '';
  const writeText = vi.fn(async () => {
    throw new Error('clipboard unavailable');
  });
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    get: () => ({ writeText }),
  });
  Object.defineProperty(document, 'execCommand', {
    configurable: true,
    value: vi.fn((command: string) => {
      if (command !== 'copy') {
        return false;
      }
      copiedText = document.querySelector('textarea')?.value ?? '';
      return true;
    }),
  });

  (
    globalThis as typeof globalThis & {
      browser?: {
        runtime?: {
          sendMessage?: (message: {
            requestId: string;
            type: string;
            payload: unknown;
          }) => Promise<unknown>;
        };
        storage?: {
          local?: typeof storageLocal;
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
            payload: {
              status: 'ok',
              version: '0.0.0',
            },
            type: 'core/ping',
          });
        }

        if (message.type === 'collector/scan-tabs') {
          return Promise.resolve({
            requestId: message.requestId,
            ok: true,
            payload: {
              metadata: {
                activeTabId: null,
                currentGroupId: null,
                currentWindowId: null,
                unsupportedWindowIds: [],
                windowCount: 1,
              },
              scannedAt: '2026-06-25T00:00:00.000Z',
              scope: {
                scope: 'current-window',
              },
              tabs: [
                {
                  active: true,
                  browserOrder: 1,
                  favIconUrl: undefined,
                  groupId: null,
                  highlighted: true,
                  isChromeInternal: false,
                  isExtensionPage: false,
                  pinned: false,
                  status: 'complete',
                  tabId: 10,
                  tabIndex: 0,
                  title: 'Workbook.xlsx',
                  url: 'https://docs.google.com/spreadsheets/d/office-1/edit',
                  windowId: 1,
                  windowIndex: 0,
                },
              ],
            },
            type: 'collector/scan-tabs',
          });
        }

        if (
          message.type === 'explorer/resolve-file' &&
          message.payload.fileId === 'office-1'
        ) {
          return Promise.resolve({
            requestId: message.requestId,
            ok: true,
            payload: {
              drive: {
                error: null,
                metadata: {
                  fileId: 'office-1',
                  isReadOnly: true,
                  isSharedDriveItem: false,
                  kind: 'office-xlsx',
                  shortcut: null,
                },
                ok: true,
                reference: {
                  fileId: 'office-1',
                  source: 'browser-tab',
                },
              },
              resolution: {
                message: null,
                mode: 'public',
                status: 'office-public',
              },
              structure: {
                error: null,
                kind: 'office-xlsx',
                ok: true,
                structure: {
                  kind: 'office-xlsx',
                  title: 'Workbook.xlsx',
                  webViewLink: 'https://drive.google.com/file/d/office-1/view',
                  worksheets: [
                    {
                      id: 'office-worksheet:1',
                      isHidden: false,
                      linkCapability: 'file-link-only',
                      order: 0,
                      title: 'Summary',
                      webViewLink:
                        'https://drive.google.com/file/d/office-1/view',
                    },
                    {
                      id: 'office-worksheet:2',
                      isHidden: false,
                      linkCapability: 'file-link-only',
                      order: 1,
                      title: 'Details',
                      webViewLink:
                        'https://drive.google.com/file/d/office-1/view',
                    },
                  ],
                },
              },
            },
            type: 'explorer/resolve-file',
          });
        }

        if (
          message.type === 'explorer/resolve-file' &&
          message.payload.fileId === 'office-deep'
        ) {
          return Promise.resolve({
            requestId: message.requestId,
            ok: true,
            payload: {
              drive: {
                error: null,
                metadata: {
                  fileId: 'office-deep',
                  isReadOnly: false,
                  isSharedDriveItem: false,
                  kind: 'office-xlsx',
                  shortcut: null,
                },
                ok: true,
                reference: {
                  fileId: 'office-deep',
                  source: 'browser-tab',
                },
              },
              resolution: {
                message: null,
                mode: 'public',
                status: 'office-public',
              },
              structure: {
                error: null,
                kind: 'office-xlsx',
                ok: true,
                structure: {
                  kind: 'office-xlsx',
                  title: 'Workbook deep.xlsx',
                  webViewLink:
                    'https://drive.google.com/file/d/office-deep/view',
                  worksheets: [
                    {
                      id: 'office-worksheet:1',
                      isHidden: false,
                      linkCapability: 'deep-link',
                      order: 0,
                      title: 'Summary',
                      webViewLink:
                        'https://docs.google.com/spreadsheets/d/office-deep/edit#gid=101',
                    },
                    {
                      id: 'office-worksheet:2',
                      isHidden: true,
                      linkCapability: 'deep-link',
                      order: 1,
                      title: 'Details',
                      webViewLink:
                        'https://docs.google.com/spreadsheets/d/office-deep/edit#gid=202',
                    },
                  ],
                },
              },
            },
            type: 'explorer/resolve-file',
          });
        }

        return Promise.resolve({
          requestId: message.requestId,
          ok: false,
          error: {
            code: 'NOT_FOUND',
            message: 'No mock response.',
          },
        });
      }),
    },
    storage: {
      local: storageLocal,
    },
  };

  return { storageLocal, writeText, getCopiedText: () => copiedText };
}

function installDeepOfficeBrowserRuntime(
  storageLocal = createMemoryStorageArea(),
) {
  let copiedText = '';
  const writeText = vi.fn(async () => {
    throw new Error('clipboard unavailable');
  });
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    get: () => ({ writeText }),
  });
  Object.defineProperty(document, 'execCommand', {
    configurable: true,
    value: vi.fn((command: string) => {
      if (command !== 'copy') {
        return false;
      }
      copiedText = document.querySelector('textarea')?.value ?? '';
      return true;
    }),
  });

  (
    globalThis as typeof globalThis & {
      browser?: {
        runtime?: {
          sendMessage?: (message: {
            requestId: string;
            type: string;
            payload: unknown;
          }) => Promise<unknown>;
        };
        storage?: {
          local?: typeof storageLocal;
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
            payload: {
              status: 'ok',
              version: '0.0.0',
            },
            type: 'core/ping',
          });
        }

        if (message.type === 'collector/scan-tabs') {
          return Promise.resolve({
            requestId: message.requestId,
            ok: true,
            payload: {
              metadata: {
                activeTabId: null,
                currentGroupId: null,
                currentWindowId: null,
                unsupportedWindowIds: [],
                windowCount: 1,
              },
              scannedAt: '2026-06-25T00:00:00.000Z',
              scope: {
                scope: 'current-window',
              },
              tabs: [
                {
                  active: true,
                  browserOrder: 1,
                  favIconUrl: undefined,
                  groupId: null,
                  highlighted: true,
                  isChromeInternal: false,
                  isExtensionPage: false,
                  pinned: false,
                  status: 'complete',
                  tabId: 20,
                  tabIndex: 0,
                  title: 'Workbook deep.xlsx',
                  url: 'https://docs.google.com/spreadsheets/d/office-deep/edit',
                  windowId: 1,
                  windowIndex: 0,
                },
              ],
            },
            type: 'collector/scan-tabs',
          });
        }

        if (
          message.type === 'explorer/resolve-file' &&
          message.payload.fileId === 'office-deep'
        ) {
          return Promise.resolve({
            requestId: message.requestId,
            ok: true,
            payload: {
              drive: {
                error: null,
                metadata: {
                  fileId: 'office-deep',
                  isReadOnly: false,
                  isSharedDriveItem: false,
                  kind: 'office-xlsx',
                  shortcut: null,
                },
                ok: true,
                reference: {
                  fileId: 'office-deep',
                  source: 'browser-tab',
                },
              },
              resolution: {
                message: null,
                mode: 'public',
                status: 'office-public',
              },
              structure: {
                error: null,
                kind: 'office-xlsx',
                ok: true,
                structure: {
                  kind: 'office-xlsx',
                  title: 'Workbook deep.xlsx',
                  webViewLink:
                    'https://drive.google.com/file/d/office-deep/view',
                  worksheets: [
                    {
                      id: 'office-worksheet:1',
                      isHidden: false,
                      linkCapability: 'deep-link',
                      order: 0,
                      title: 'Summary',
                      webViewLink:
                        'https://docs.google.com/spreadsheets/d/office-deep/edit#gid=101',
                    },
                    {
                      id: 'office-worksheet:2',
                      isHidden: true,
                      linkCapability: 'deep-link',
                      order: 1,
                      title: 'Details',
                      webViewLink:
                        'https://docs.google.com/spreadsheets/d/office-deep/edit#gid=202',
                    },
                  ],
                },
              },
            },
            type: 'explorer/resolve-file',
          });
        }

        return Promise.resolve({
          requestId: message.requestId,
          ok: false,
          error: {
            code: 'NOT_FOUND',
            message: 'No mock response.',
          },
        });
      }),
    },
    storage: {
      local: storageLocal,
    },
  };

  return { storageLocal, writeText, getCopiedText: () => copiedText };
}

describe('ExplorerWorkspaceView', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    delete (
      globalThis as typeof globalThis & {
        browser?: unknown;
      }
    ).browser;
  });

  it('shows picker unavailable, resolves files, and renders nested Docs tabs', async () => {
    installBrowserRuntime();
    const user = userEvent.setup();

    render(<ExplorerWorkspaceView />);

    expect(
      screen.getByRole('button', { name: 'Picker not configured' }),
    ).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Scan browser tabs' }));

    expect(await screen.findByText('Doc tab')).toBeInTheDocument();
    expect(screen.getByText('Sheet tab')).toBeInTheDocument();
    expect(screen.getByText('Slide tab')).toBeInTheDocument();

    const docCard = screen.getByText('Doc tab').closest('.explorer-file-card');
    expect(docCard).not.toBeNull();
    await user.click(
      within(docCard as HTMLElement).getByRole('button', {
        name: 'Resolve file',
      }),
    );

    expect(await screen.findByText('Child Tab')).toBeInTheDocument();
    expect(screen.getByLabelText('Select Child Tab')).toBeInTheDocument();
    expect(screen.getByText('Ready - authenticated')).toBeInTheDocument();

    expect(
      screen.getByRole('button', { name: 'Copy selected links' }),
    ).toBeDisabled();

    const summarySection = screen.getByRole('region', {
      name: 'Explorer summary',
    });
    await user.click(
      within(summarySection).getAllByRole('button', {
        name: 'Select visible',
      })[0],
    );
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: 'Copy selected links' }),
      ).toBeEnabled();
    });
    await user.click(
      screen.getByRole('button', { name: 'Copy selected links' }),
    );
    await waitFor(
      () => {
        expect(screen.getByText('Copied 2 links.')).toBeInTheDocument();
      },
      { timeout: 3000 },
    );
  }, 10000);

  it('keeps file errors isolated from successful files', async () => {
    installBrowserRuntime();
    const user = userEvent.setup();

    render(<ExplorerWorkspaceView />);
    await user.click(screen.getByRole('button', { name: 'Scan browser tabs' }));

    const docCard = screen.getByText('Doc tab').closest('.explorer-file-card');
    const sheetCard = screen
      .getByText('Sheet tab')
      .closest('.explorer-file-card');
    expect(docCard).not.toBeNull();
    expect(sheetCard).not.toBeNull();

    await user.click(
      within(docCard as HTMLElement).getByRole('button', {
        name: 'Resolve file',
      }),
    );
    await user.click(
      within(sheetCard as HTMLElement).getByRole('button', {
        name: 'Resolve file',
      }),
    );

    expect(await screen.findByText('File not found')).toBeInTheDocument();
    expect(screen.getByText('Sheet metadata unavailable.')).toBeInTheDocument();
    expect(screen.getByText('Child Tab')).toBeInTheDocument();

    const slideCard = screen
      .getByText('Slide tab')
      .closest('.explorer-file-card');
    expect(slideCard).not.toBeNull();
    await user.click(
      within(slideCard as HTMLElement).getByRole('button', {
        name: 'Resolve file',
      }),
    );

    expect(
      await screen.findByText('Office file unsupported'),
    ).toBeInTheDocument();
  });

  it('restores draft file selection after a reload', async () => {
    const storageLocal = createMemoryStorageArea();
    installBrowserRuntime(storageLocal);
    const user = userEvent.setup();
    const { unmount } = render(<ExplorerWorkspaceView />);

    await user.click(screen.getByRole('button', { name: 'Scan browser tabs' }));

    const docCard = screen.getByText('Doc tab').closest('.explorer-file-card');
    expect(docCard).not.toBeNull();
    await user.click(
      within(docCard as HTMLElement).getByRole('button', {
        name: 'Resolve file',
      }),
    );

    expect(await screen.findByText('Child Tab')).toBeInTheDocument();
    const summarySection = screen.getByRole('region', {
      name: 'Explorer summary',
    });
    await user.click(
      within(summarySection).getAllByRole('button', {
        name: 'Select visible',
      })[0],
    );
    await waitFor(() => {
      expect(screen.getByLabelText('Select Child Tab')).toBeChecked();
    });

    unmount();
    installBrowserRuntime(storageLocal);
    render(<ExplorerWorkspaceView />);

    expect(
      await screen.findByText('Restored Explorer draft state.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Doc tab')).toBeInTheDocument();
    expect(screen.getByLabelText('Select Child Tab')).toBeChecked();
  }, 10000);

  it('deduplicates Office file links and hides per-item copy actions', async () => {
    installOfficeBrowserRuntime();
    const user = userEvent.setup();

    render(<ExplorerWorkspaceView />);
    await user.click(screen.getByRole('button', { name: 'Scan browser tabs' }));

    const officeCard = screen
      .getByText('Workbook.xlsx')
      .closest('.explorer-file-card');
    expect(officeCard).not.toBeNull();
    await user.click(
      within(officeCard as HTMLElement).getByRole('button', {
        name: 'Resolve file',
      }),
    );

    expect(await screen.findByText('Summary')).toBeInTheDocument();
    expect(screen.getByText('Ready - Office public')).toBeInTheDocument();
    expect(
      within(officeCard as HTMLElement).queryByRole('button', {
        name: 'Copy link',
      }),
    ).toBeNull();

    await user.click(
      within(officeCard as HTMLElement).getByRole('button', {
        name: 'Copy file link',
      }),
    );
    expect(await screen.findByText('Copied link.')).toBeInTheDocument();

    const summarySection = screen.getByRole('region', {
      name: 'Explorer summary',
    });
    await user.click(
      within(summarySection).getAllByRole('button', {
        name: 'Select visible',
      })[0],
    );
    await user.click(
      screen.getByRole('button', { name: 'Copy selected links' }),
    );

    expect(
      screen.getByText('Select internal items with links before copying.'),
    ).toBeInTheDocument();
  });

  it('copies exact deep links for Office worksheets without labels', async () => {
    installDeepOfficeBrowserRuntime();
    const user = userEvent.setup();

    render(<ExplorerWorkspaceView />);
    await user.click(screen.getByRole('button', { name: 'Scan browser tabs' }));

    const officeCard = screen
      .getByText('Workbook deep.xlsx')
      .closest('.explorer-file-card');
    expect(officeCard).not.toBeNull();
    await user.click(
      within(officeCard as HTMLElement).getByRole('button', {
        name: 'Resolve file',
      }),
    );

    expect(await screen.findByText('Summary')).toBeInTheDocument();
    expect(
      within(officeCard as HTMLElement).getAllByRole('button', {
        name: 'Copy link',
      }),
    ).toHaveLength(2);

    await user.click(
      within(officeCard as HTMLElement).getByRole('checkbox', {
        name: 'Select Summary',
      }),
    );
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: 'Copy selected links' }),
      ).toBeEnabled();
    });
    await user.click(
      screen.getByRole('button', { name: 'Copy selected links' }),
    );
    await waitFor(() => {
      expect(screen.getByText('Copied 1 links.')).toBeInTheDocument();
    });

    await user.click(
      within(officeCard as HTMLElement).getByRole('checkbox', {
        name: 'Select Details',
      }),
    );
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: 'Copy selected links' }),
      ).toBeEnabled();
    });
    await user.click(
      screen.getByRole('button', { name: 'Copy selected links' }),
    );
    await waitFor(() => {
      expect(screen.getByText('Copied 2 links.')).toBeInTheDocument();
    });
  });
});
