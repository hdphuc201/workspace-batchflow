import { afterEach, describe, expect, it, vi } from 'vitest';

import { MessageRequestError } from '../messaging/contracts';

import { createBackgroundMessageRouter } from './message-router';
import type { Logger, RuntimeApi } from './types';

function createLoggerSpy(): Logger {
  return {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  };
}

function createRuntime(
  overrides: Partial<Pick<RuntimeApi, 'getManifest' | 'id' | 'lastError'>> = {},
): Pick<RuntimeApi, 'getManifest' | 'id' | 'lastError'> {
  return {
    getManifest: () => ({ version: '0.0.0' }),
    id: 'ext-123',
    lastError: null,
    ...overrides,
  };
}

function createAuthService(
  overrides: Partial<
    NonNullable<
      Parameters<typeof createBackgroundMessageRouter>[0]['authService']
    >
  > = {},
): NonNullable<
  Parameters<typeof createBackgroundMessageRouter>[0]['authService']
> {
  const snapshot = {
    configured: true,
    status: 'connected' as const,
    scopes: ['https://www.googleapis.com/auth/drive.file'],
    grantedScopes: ['https://www.googleapis.com/auth/drive.file'],
    canConnect: false,
    canDisconnect: true,
    canRetry: false,
    error: null,
  };

  return {
    getStatus: vi.fn(async () => snapshot),
    connect: vi.fn(async () => snapshot),
    disconnect: vi.fn(async () => ({
      ...snapshot,
      canConnect: true,
      canDisconnect: false,
      grantedScopes: [],
      status: 'disconnected' as const,
    })),
    retry: vi.fn(async () => snapshot),
    getAccessToken: vi.fn(async () => ({ token: 'access-token-123' })),
    invalidateToken: vi.fn(async () => undefined),
    ...overrides,
  };
}

describe('background message router', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns a health response for valid ping messages', async () => {
    const logger = createLoggerSpy();
    const router = createBackgroundMessageRouter({
      logger,
      runtime: createRuntime(),
    });

    await expect(
      router({
        requestId: 'request-1',
        type: 'core/ping',
        payload: {},
      }),
    ).resolves.toEqual({
      requestId: 'request-1',
      ok: true,
      type: 'core/ping',
      payload: {
        status: 'ok',
        version: '0.0.0',
      },
    });
  });

  it('returns invalid payload errors for malformed messages', async () => {
    const router = createBackgroundMessageRouter({
      logger: createLoggerSpy(),
      runtime: createRuntime(),
    });

    await expect(
      router({
        requestId: 'request-2',
        type: 'core/ping',
        payload: {
          unexpected: true,
        },
      }),
    ).resolves.toEqual({
      requestId: 'request-2',
      ok: false,
      error: {
        code: 'INVALID_PAYLOAD',
        message: 'Invalid runtime message payload.',
      },
    });
  });

  it('returns unsupported message errors for unknown message types', async () => {
    const router = createBackgroundMessageRouter({
      logger: createLoggerSpy(),
      runtime: createRuntime(),
    });

    await expect(
      router({
        requestId: 'request-3',
        type: 'core/unknown',
        payload: {},
      }),
    ).resolves.toEqual({
      requestId: 'request-3',
      ok: false,
      error: {
        code: 'UNSUPPORTED_MESSAGE',
        message: 'Unsupported runtime message.',
      },
    });
  });

  it('routes collector tab scan messages through the scan handler', async () => {
    const logger = createLoggerSpy();
    const router = createBackgroundMessageRouter({
      logger,
      runtime: createRuntime(),
      handlers: {
        'collector/scan-tabs': async (request) => ({
          scope: request.payload,
          scannedAt: '2026-06-22T21:00:00.000Z',
          tabs: [
            {
              tabId: 1,
              windowId: 10,
              windowIndex: 0,
              tabIndex: 0,
              browserOrder: 1,
              title: 'Workspace doc',
              url: 'https://docs.google.com/document/d/doc-1/edit',
              groupId: null,
              pinned: false,
              active: true,
              highlighted: true,
              status: 'complete',
              isChromeInternal: false,
              isExtensionPage: false,
            },
          ],
          metadata: {
            currentWindowId: 10,
            activeTabId: 1,
            currentGroupId: null,
            windowCount: 1,
            unsupportedWindowIds: [],
          },
        }),
      },
    });

    await expect(
      router({
        requestId: 'request-6',
        type: 'collector/scan-tabs',
        payload: {
          scope: 'current-window',
        },
      }),
    ).resolves.toEqual({
      requestId: 'request-6',
      ok: true,
      type: 'collector/scan-tabs',
      payload: {
        scope: {
          scope: 'current-window',
        },
        scannedAt: '2026-06-22T21:00:00.000Z',
        tabs: [
          {
            tabId: 1,
            windowId: 10,
            windowIndex: 0,
            tabIndex: 0,
            browserOrder: 1,
            title: 'Workspace doc',
            url: 'https://docs.google.com/document/d/doc-1/edit',
            groupId: null,
            pinned: false,
            active: true,
            highlighted: true,
            status: 'complete',
            isChromeInternal: false,
            isExtensionPage: false,
          },
        ],
        metadata: {
          currentWindowId: 10,
          activeTabId: 1,
          currentGroupId: null,
          windowCount: 1,
          unsupportedWindowIds: [],
        },
      },
    });
  });

  it('routes auth status messages through the auth handler without returning tokens', async () => {
    const router = createBackgroundMessageRouter({
      logger: createLoggerSpy(),
      runtime: createRuntime(),
      handlers: {
        'auth/status': async () => ({
          configured: true,
          status: 'connected',
          scopes: ['https://www.googleapis.com/auth/drive.file'],
          grantedScopes: ['https://www.googleapis.com/auth/drive.file'],
          canConnect: false,
          canDisconnect: true,
          canRetry: false,
          error: null,
        }),
      },
    });

    const response = await router({
      requestId: 'request-8',
      type: 'auth/status',
      payload: {},
    });

    expect(response).toEqual({
      requestId: 'request-8',
      ok: true,
      type: 'auth/status',
      payload: {
        configured: true,
        status: 'connected',
        scopes: ['https://www.googleapis.com/auth/drive.file'],
        grantedScopes: ['https://www.googleapis.com/auth/drive.file'],
        canConnect: false,
        canDisconnect: true,
        canRetry: false,
        error: null,
      },
    });
    expect(JSON.stringify(response)).not.toContain('token');
  });

  it.each([
    {
      description: 'private Docs links through the authenticated resolver',
      expectedScope: 'https://www.googleapis.com/auth/documents.readonly',
      fileId: 'doc-private',
      payload: {
        documentId: 'doc-private',
        tabs: [{ childTabs: [], tabId: 'tab-1', title: 'Overview' }],
        title: 'Private Doc',
      },
      sourceUrl:
        'https://docs.google.com/document/d/doc-private/edit?tab=tab-1',
    },
    {
      description:
        'directly shared Docs links through the authenticated resolver',
      expectedScope: 'https://www.googleapis.com/auth/documents.readonly',
      fileId: 'doc-shared',
      payload: {
        documentId: 'doc-shared',
        tabs: [{ childTabs: [], tabId: 'tab-1', title: 'Shared tab' }],
        title: 'Shared Doc',
      },
      sourceUrl: 'https://docs.google.com/document/d/doc-shared/edit?tab=tab-1',
    },
    {
      description: 'private Sheets links through the authenticated resolver',
      expectedScope: 'https://www.googleapis.com/auth/spreadsheets.readonly',
      fileId: 'sheet-private',
      payload: {
        namedRanges: [],
        properties: { title: 'Private Sheet' },
        sheets: [
          {
            properties: {
              gridProperties: { columnCount: 8, rowCount: 20 },
              hidden: false,
              index: 0,
              sheetId: 100,
              sheetType: 'GRID',
              title: 'Sheet One',
            },
          },
        ],
        spreadsheetId: 'sheet-private',
      },
      sourceUrl:
        'https://docs.google.com/spreadsheets/d/sheet-private/edit#gid=100',
    },
    {
      description: 'private Slides links through the authenticated resolver',
      expectedScope: 'https://www.googleapis.com/auth/presentations.readonly',
      fileId: 'slide-private',
      payload: {
        presentationId: 'slide-private',
        slides: [{ notesPage: {}, objectId: 'slide-a', slideProperties: {} }],
        title: 'Private Slides',
      },
      sourceUrl:
        'https://docs.google.com/presentation/d/slide-private/edit#slide=id.slide-a',
    },
  ])(
    'resolves $description',
    async ({ expectedScope, fileId, payload, sourceUrl }) => {
      const fetchMock = vi.fn(
        async (input: RequestInfo | URL, init?: RequestInit) => {
          expect(init?.headers).toMatchObject({
            Authorization: 'Bearer access-token-123',
          });

          return new Response(JSON.stringify(payload), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        },
      );
      const getAccessToken = vi.fn(async () => ({ token: 'access-token-123' }));
      vi.stubGlobal('fetch', fetchMock);

      const router = createBackgroundMessageRouter({
        authService: createAuthService({
          getAccessToken,
          invalidateToken: vi.fn(async () => undefined),
        }),
        logger: createLoggerSpy(),
        runtime: createRuntime(),
      });

      const response = await router({
        requestId: `request-${fileId}`,
        type: 'explorer/resolve-file',
        payload: {
          fileId,
          source: 'browser-tab',
          sourceUrl,
        },
      });

      expect(response).toMatchObject({
        ok: true,
        payload: {
          drive: {
            metadata: {
              fileId,
              isReadOnly: true,
            },
            ok: true,
          },
          resolution: {
            mode: 'authenticated',
            status: 'authenticated-accessible',
          },
        },
        type: 'explorer/resolve-file',
      });
      expect(getAccessToken).toHaveBeenCalledWith({
        interactive: false,
        invalidateCachedToken: false,
        scopes: [expectedScope],
      });
      expect(JSON.stringify(response)).not.toContain('access-token-123');
    },
  );

  it('resolves browser-tab Workspace files through the public bridge when OAuth is unavailable', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      expect(String(input)).toBe(
        'https://bridge.example/api/public/workspace/resolve',
      );

      return new Response(
        JSON.stringify({
          ok: true,
          file: {
            fileId: 'doc-1',
            isReadOnly: true,
            kind: 'google-docs',
            title: 'Public Doc',
            webViewLink: 'https://docs.google.com/document/d/doc-1/edit',
          },
          resolution: {
            mode: 'public',
            status: 'public-file',
            message: null,
          },
          structure: {
            activeTabId: 'tab-root-1',
            documentId: 'doc-1',
            isLegacyFallback: false,
            isReadOnly: true,
            tabs: [],
            title: 'Public Doc',
            webViewLink: 'https://docs.google.com/document/d/doc-1/edit',
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const router = createBackgroundMessageRouter({
      logger: createLoggerSpy(),
      pickerBridgeConfig: {
        publicUrl: 'https://bridge.example',
      },
      runtime: {
        getManifest: () => ({ version: '0.0.0' }),
        id: 'ext-123',
        lastError: null,
      },
    });

    const response = await router({
      requestId: 'request-public-1',
      type: 'explorer/resolve-file',
      payload: {
        fileId: 'doc-1',
        source: 'browser-tab',
        sourceUrl: 'https://docs.google.com/document/d/doc-1/edit',
      },
    });

    expect(response).toMatchObject({
      requestId: 'request-public-1',
      ok: true,
      type: 'explorer/resolve-file',
      payload: {
        drive: {
          ok: true,
          metadata: {
            fileId: 'doc-1',
            kind: 'google-docs',
            isReadOnly: true,
          },
        },
        resolution: {
          mode: 'public',
          status: 'public-file',
          message: null,
        },
        structure: {
          ok: true,
          kind: 'google-docs',
        },
      },
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('falls back from authenticated failure to public success for browser links', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === 'https://bridge.example/api/public/workspace/resolve') {
        return new Response(
          JSON.stringify({
            ok: true,
            file: {
              fileId: 'sheet-public',
              isReadOnly: true,
              kind: 'google-sheets',
              title: 'Public Sheet',
              webViewLink:
                'https://docs.google.com/spreadsheets/d/sheet-public/edit',
            },
            resolution: {
              mode: 'public',
              status: 'public-file',
              message: null,
            },
            structure: {
              activeSheetId: 100,
              isReadOnly: true,
              namedRanges: [],
              sheets: [],
              spreadsheetId: 'sheet-public',
              title: 'Public Sheet',
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }

      return new Response(
        JSON.stringify({
          error: { errors: [{ reason: 'notFound' }], message: 'Not found.' },
        }),
        { status: 404, headers: { 'content-type': 'application/json' } },
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const router = createBackgroundMessageRouter({
      authService: createAuthService({
        getAccessToken: vi.fn(async () => ({ token: 'access-token-123' })),
        invalidateToken: vi.fn(async () => undefined),
      }),
      logger: createLoggerSpy(),
      pickerBridgeConfig: { publicUrl: 'https://bridge.example' },
      runtime: createRuntime(),
    });

    const response = await router({
      requestId: 'request-fallback-1',
      type: 'explorer/resolve-file',
      payload: {
        fileId: 'sheet-public',
        source: 'browser-tab',
        sourceUrl:
          'https://docs.google.com/spreadsheets/d/sheet-public/edit#gid=100',
      },
    });

    expect(response).toMatchObject({
      ok: true,
      payload: {
        resolution: {
          mode: 'public',
          status: 'public-file',
        },
      },
    });
  });

  it('returns permission denied when the connected account cannot access a private file', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === 'https://bridge.example/api/public/workspace/resolve') {
        return new Response(
          JSON.stringify({
            ok: false,
            error: {
              code: 'not_public',
              message: 'File is not public.',
            },
            resolution: {
              mode: 'public',
              status: 'not_public',
              message: 'File is not public.',
            },
          }),
          { status: 404, headers: { 'content-type': 'application/json' } },
        );
      }

      return new Response(
        JSON.stringify({
          error: {
            errors: [{ reason: 'forbidden' }],
            message: 'The caller does not have permission.',
          },
        }),
        { status: 403, headers: { 'content-type': 'application/json' } },
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const router = createBackgroundMessageRouter({
      authService: createAuthService({
        getAccessToken: vi.fn(async () => ({ token: 'access-token-123' })),
        invalidateToken: vi.fn(async () => undefined),
      }),
      logger: createLoggerSpy(),
      pickerBridgeConfig: { publicUrl: 'https://bridge.example' },
      runtime: createRuntime(),
    });

    const response = await router({
      requestId: 'request-private-1',
      type: 'explorer/resolve-file',
      payload: {
        fileId: 'doc-private',
        source: 'browser-tab',
        sourceUrl: 'https://docs.google.com/document/d/doc-private/edit',
      },
    });

    expect(response).toMatchObject({
      ok: true,
      payload: {
        resolution: {
          status: 'permission-denied',
        },
      },
    });
  });

  it('returns sign-in required when a browser link is private and only public resolution is available', async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          ok: false,
          error: {
            code: 'not_public',
            message: 'File is not public.',
          },
          resolution: {
            mode: 'public',
            status: 'not_public',
            message: 'File is not public.',
          },
        }),
        { status: 404, headers: { 'content-type': 'application/json' } },
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const router = createBackgroundMessageRouter({
      logger: createLoggerSpy(),
      pickerBridgeConfig: { publicUrl: 'https://bridge.example' },
      runtime: createRuntime(),
    });

    const response = await router({
      requestId: 'request-private-unauth-1',
      type: 'explorer/resolve-file',
      payload: {
        fileId: 'doc-private',
        source: 'browser-tab',
        sourceUrl: 'https://docs.google.com/document/d/doc-private/edit',
      },
    });

    expect(response).toMatchObject({
      ok: true,
      payload: {
        resolution: {
          status: 'sign-in-required',
        },
      },
    });
  });

  it('resolves public Office browser links before requiring Picker authorization', async () => {
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url === 'https://bridge.example/api/public/workspace/resolve') {
          expect(JSON.parse(String(init?.body))).toMatchObject({
            fileId: 'sheet-office',
            kind: 'google-sheets',
            resourceKey: 'rk-public-1',
          });
          return new Response(
            JSON.stringify({
              ok: true,
              file: {
                fileId: 'sheet-office',
                isReadOnly: true,
                kind: 'office-xlsx',
                title: 'Workbook.xlsx',
                webViewLink:
                  'https://drive.google.com/file/d/sheet-office/view',
              },
              resolution: {
                mode: 'public',
                status: 'office_public_ready',
                message: null,
              },
              structure: {
                kind: 'office-xlsx',
                worksheets: [],
              },
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          );
        }
        if (url.includes('sheets.googleapis.com')) {
          return new Response(
            JSON.stringify({
              error: {
                errors: [{ reason: 'forbidden' }],
                message:
                  'This operation is not supported for this spreadsheet because it is an Excel .xlsx file.',
              },
            }),
            { status: 403, headers: { 'content-type': 'application/json' } },
          );
        }

        return new Response(
          JSON.stringify({
            error: {
              errors: [{ reason: 'notFound' }],
              message: 'File not found.',
            },
          }),
          { status: 404, headers: { 'content-type': 'application/json' } },
        );
      },
    );
    vi.stubGlobal('fetch', fetchMock);

    const router = createBackgroundMessageRouter({
      authService: createAuthService({
        getAccessToken: vi.fn(async () => ({ token: 'access-token-123' })),
        invalidateToken: vi.fn(async () => undefined),
      }),
      logger: createLoggerSpy(),
      pickerBridgeConfig: { publicUrl: 'https://bridge.example' },
      runtime: createRuntime(),
    });

    const response = await router({
      requestId: 'request-office-public-1',
      type: 'explorer/resolve-file',
      payload: {
        fileId: 'sheet-office',
        source: 'browser-tab',
        sourceUrl:
          'https://docs.google.com/spreadsheets/d/sheet-office/edit?resourcekey=rk-public-1',
      },
    });

    expect(response).toMatchObject({
      ok: true,
      payload: {
        resolution: {
          status: 'office-public',
        },
      },
    });
  });

  it('enriches office worksheet links from the captured Sheets editor tab', async () => {
    const tabsQuery = vi.fn(async () => [
      {
        id: 42,
        url: 'https://docs.google.com/spreadsheets/d/sheet-office/edit?resourcekey=rk-public-1',
      },
    ]);
    const scripting = {
      executeScript: vi.fn(async () => [
        {
          result: {
            error: null,
            ok: true,
            originalActiveSheetId: 101,
            worksheets: [
              {
                gid: 101,
                isHidden: false,
                title: 'Summary',
                webViewLink:
                  'https://docs.google.com/spreadsheets/d/sheet-office/edit#gid=101',
              },
              {
                gid: 202,
                isHidden: true,
                title: 'Hidden Data',
                webViewLink:
                  'https://docs.google.com/spreadsheets/d/sheet-office/edit#gid=202',
              },
            ],
          },
        },
      ]),
    } as const;

    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          ok: true,
          file: {
            fileId: 'sheet-office',
            isReadOnly: true,
            kind: 'office-xlsx',
            title: 'Workbook.xlsx',
            webViewLink: 'https://drive.google.com/file/d/sheet-office/view',
          },
          resolution: {
            mode: 'public',
            status: 'office_public_ready',
            message: null,
          },
          structure: {
            kind: 'office-xlsx',
            title: 'Workbook.xlsx',
            webViewLink: 'https://drive.google.com/file/d/sheet-office/view',
            worksheets: [
              {
                id: 'office-worksheet:1',
                isHidden: false,
                linkCapability: 'file-link-only',
                order: 0,
                title: 'Summary',
                webViewLink:
                  'https://drive.google.com/file/d/sheet-office/view',
              },
              {
                id: 'office-worksheet:2',
                isHidden: true,
                linkCapability: 'file-link-only',
                order: 1,
                title: 'Hidden Data',
                webViewLink:
                  'https://drive.google.com/file/d/sheet-office/view',
              },
            ],
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const router = createBackgroundMessageRouter({
      logger: createLoggerSpy(),
      pickerBridgeConfig: { publicUrl: 'https://bridge.example' },
      runtime: createRuntime(),
      scripting: scripting as unknown as typeof browser.scripting,
      tabs: { query: tabsQuery } as unknown as typeof browser.tabs,
    });

    const response = await router({
      requestId: 'request-office-capture-1',
      type: 'explorer/resolve-file',
      payload: {
        fileId: 'sheet-office',
        source: 'browser-tab',
        sourceUrl:
          'https://docs.google.com/spreadsheets/d/sheet-office/edit?resourcekey=rk-public-1',
      },
    });

    expect(response).toMatchObject({
      ok: true,
      payload: {
        structure: {
          ok: true,
          structure: {
            kind: 'office-xlsx',
            worksheets: [
              {
                linkCapability: 'deep-link',
                webViewLink:
                  'https://docs.google.com/spreadsheets/d/sheet-office/edit#gid=101',
              },
              {
                linkCapability: 'deep-link',
                webViewLink:
                  'https://docs.google.com/spreadsheets/d/sheet-office/edit#gid=202',
              },
            ],
          },
        },
      },
    });
    expect(tabsQuery).toHaveBeenCalledWith({
      url: 'https://docs.google.com/spreadsheets/d/sheet-office/edit?resourcekey=rk-public-1',
    });
    expect(scripting.executeScript).toHaveBeenCalled();
  });

  it('returns office authorization required for private Office browser links without app authorization', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === 'https://bridge.example/api/public/workspace/resolve') {
        return new Response(
          JSON.stringify({
            ok: false,
            error: {
              code: 'office_authorization_required',
              message: 'File is not public.',
            },
            resolution: {
              mode: 'public',
              status: 'office_authorization_required',
              message: 'File is not public.',
            },
          }),
          { status: 404, headers: { 'content-type': 'application/json' } },
        );
      }
      if (url.includes('sheets.googleapis.com')) {
        return new Response(
          JSON.stringify({
            error: {
              errors: [{ reason: 'forbidden' }],
              message:
                'This operation is not supported for this spreadsheet because it is an Excel .xlsx file.',
            },
          }),
          { status: 403, headers: { 'content-type': 'application/json' } },
        );
      }

      return new Response(
        JSON.stringify({
          error: {
            errors: [{ reason: 'notFound' }],
            message: 'File not found.',
          },
        }),
        { status: 404, headers: { 'content-type': 'application/json' } },
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const router = createBackgroundMessageRouter({
      authService: createAuthService({
        getAccessToken: vi.fn(async () => ({ token: 'access-token-123' })),
        invalidateToken: vi.fn(async () => undefined),
      }),
      logger: createLoggerSpy(),
      pickerBridgeConfig: { publicUrl: 'https://bridge.example' },
      runtime: createRuntime(),
    });

    const response = await router({
      requestId: 'request-office-1',
      type: 'explorer/resolve-file',
      payload: {
        fileId: 'sheet-office',
        source: 'browser-tab',
        sourceUrl:
          'https://docs.google.com/spreadsheets/d/sheet-office/edit?resourcekey=rk-private-1',
      },
    });

    expect(response).toMatchObject({
      ok: true,
      payload: {
        resolution: {
          status: 'office-authorization-required',
        },
      },
    });
  });

  it('keeps public Office configuration failures distinct from Picker authorization', async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          ok: false,
          error: {
            code: 'api_key_misconfigured',
            message: 'Public Workspace resolver is not configured.',
          },
          resolution: {
            mode: 'public',
            status: 'api_key_misconfigured',
            message: 'Public Workspace resolver is not configured.',
          },
        }),
        { status: 500, headers: { 'content-type': 'application/json' } },
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const router = createBackgroundMessageRouter({
      logger: createLoggerSpy(),
      pickerBridgeConfig: { publicUrl: 'https://bridge.example' },
      runtime: createRuntime(),
    });

    const response = await router({
      requestId: 'request-office-config-1',
      type: 'explorer/resolve-file',
      payload: {
        fileId: 'sheet-office',
        source: 'browser-tab',
        sourceUrl: 'https://docs.google.com/spreadsheets/d/sheet-office/edit',
      },
    });

    expect(response).toMatchObject({
      ok: true,
      payload: {
        resolution: {
          status: 'configuration-error',
        },
      },
    });
  });

  it('serializes auth connect failures with stable error codes', async () => {
    const router = createBackgroundMessageRouter({
      logger: createLoggerSpy(),
      runtime: createRuntime(),
      handlers: {
        'auth/connect': () => {
          throw new MessageRequestError(
            'OAUTH_NOT_CONFIGURED',
            'Google OAuth is not configured for this build.',
          );
        },
      },
    });

    await expect(
      router({
        requestId: 'request-9',
        type: 'auth/connect',
        payload: {},
      }),
    ).resolves.toEqual({
      requestId: 'request-9',
      ok: false,
      error: {
        code: 'OAUTH_NOT_CONFIGURED',
        message: 'Google OAuth is not configured for this build.',
      },
    });
  });

  it('serializes collector scan failures without leaking raw API errors', async () => {
    const logger = createLoggerSpy();
    const router = createBackgroundMessageRouter({
      logger,
      runtime: createRuntime(),
      handlers: {
        'collector/scan-tabs': () => {
          throw new MessageRequestError(
            'INTERNAL_ERROR',
            'tabs permission denied',
          );
        },
      },
    });

    await expect(
      router({
        requestId: 'request-7',
        type: 'collector/scan-tabs',
        payload: {
          scope: 'current-window',
        },
      }),
    ).resolves.toEqual({
      requestId: 'request-7',
      ok: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'tabs permission denied',
      },
    });

    expect(logger.error).toHaveBeenCalledWith(
      'Background message handler failed.',
      expect.objectContaining({
        message: 'tabs permission denied',
      }),
    );
  });

  it('serializes thrown handler errors without exposing secrets or stacks', async () => {
    const logger = createLoggerSpy();
    const router = createBackgroundMessageRouter({
      logger,
      runtime: createRuntime(),
      handlers: {
        'core/ping': () => {
          throw new Error('authorization token leaked');
        },
      },
    });

    await expect(
      router({
        requestId: 'request-4',
        type: 'core/ping',
        payload: {},
      }),
    ).resolves.toEqual({
      requestId: 'request-4',
      ok: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Request failed.',
      },
    });

    expect(logger.error).toHaveBeenCalledWith(
      'Background message handler failed.',
      expect.objectContaining({
        message: 'authorization token leaked',
      }),
    );
  });

  it('serializes rejected handlers without exposing raw stack traces', async () => {
    const router = createBackgroundMessageRouter({
      logger: createLoggerSpy(),
      runtime: createRuntime(),
      handlers: {
        'core/ping': () =>
          Promise.reject(
            new MessageRequestError(
              'INTERNAL_ERROR',
              'apiKey should never leave the worker',
            ),
          ),
      },
    });

    const response = await router({
      requestId: 'request-5',
      type: 'core/ping',
      payload: {},
    });

    expect(response).toEqual({
      requestId: 'request-5',
      ok: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Request failed.',
      },
    });
    expect(JSON.stringify(response)).not.toContain('stack');
    expect(JSON.stringify(response)).not.toContain('apiKey');
  });
});
