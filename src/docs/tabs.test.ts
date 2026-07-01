import { describe, expect, it, vi } from 'vitest';

import { createLogger } from '../background/logger';
import { createGoogleApiClient } from '../google/client';
import { DOCS_TABS_FIELDS, createDocsTabsResolver } from './tabs';

type FetchImpl = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>;
type FetchStub = ReturnType<typeof vi.fn<FetchImpl>>;

function createDocsResolver(fetchImpl: FetchStub) {
  const auth = {
    getAccessToken: vi.fn().mockResolvedValue({
      grantedScopes: ['https://www.googleapis.com/auth/drive.file'],
      token: 'test-token',
    }),
    invalidateToken: vi.fn().mockResolvedValue(undefined),
  };
  const sink = {
    debug: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
  };
  const logger = createLogger({
    mode: 'development',
    sink,
  });
  const apiClient = createGoogleApiClient({
    auth,
    fetchImpl,
    logger,
    wait: () => Promise.resolve(),
  });

  return {
    resolver: createDocsTabsResolver({
      apiClient,
      logger,
    }),
    sink,
  };
}

function createJsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    headers: {
      'content-type': 'application/json',
    },
    status,
  });
}

function createDocumentPayload(overrides: Record<string, unknown> = {}) {
  return {
    documentId: 'doc-1',
    tabs: [
      {
        childTabs: [
          {
            tabId: 'tab-child-1',
            title: 'Child Tab',
          },
        ],
        tabId: 'tab-root-1',
        title: 'Overview',
      },
      {
        tabId: 'tab-root-2',
        title: 'Appendix',
      },
      {
        tabId: 'tab-root-3',
        title: undefined,
      },
    ],
    title: 'Representative document',
    ...overrides,
  };
}

describe('docs tabs resolver', () => {
  it('resolves nested tabs, stable ids, ordering, and active tab selection', async () => {
    const fetchImpl = vi
      .fn<FetchImpl>()
      .mockResolvedValue(createJsonResponse(createDocumentPayload()));
    const { resolver } = createDocsResolver(fetchImpl);

    const result = await resolver.resolveStructure({
      file: {
        fileId: 'doc-1',
        isReadOnly: false,
      },
      sourceUrl: 'https://docs.google.com/document/d/doc-1/edit?tab=tab-child-1',
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.structure.documentId).toBe('doc-1');
      expect(result.structure.activeTabId).toBe('tab-child-1');
      expect(result.structure.tabs).toHaveLength(3);
      expect(result.structure.tabs[0]).toMatchObject({
        id: 'tab:tab-root-1',
        index: 0,
        isActive: false,
        isLegacyFallback: false,
        parentId: null,
        tabId: 'tab-root-1',
        title: 'Overview',
        webViewLink: 'https://docs.google.com/document/d/doc-1/edit?tab=tab-root-1',
      });
      expect(result.structure.tabs[0].children[0]).toMatchObject({
        id: 'tab:tab-child-1',
        index: 0,
        isActive: true,
        parentId: 'tab:tab-root-1',
        tabId: 'tab-child-1',
        title: 'Child Tab',
      });
      expect(result.structure.tabs[2]).toMatchObject({
        id: 'tab:tab-root-3',
        title: 'Untitled tab',
      });
      expect(result.structure.tabs.map((tab) => tab.index)).toEqual([0, 1, 2]);
    }
  });

  it('supports single-tab documents and missing active tab values', async () => {
    const fetchImpl = vi.fn<FetchImpl>().mockResolvedValue(
      createJsonResponse(
        createDocumentPayload({
          tabs: [
            {
              tabId: 'tab-root-1',
              title: 'Only Tab',
            },
          ],
        }),
      ),
    );
    const { resolver } = createDocsResolver(fetchImpl);

    const result = await resolver.resolveStructure({
      file: {
        fileId: 'doc-1',
        isReadOnly: false,
      },
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.structure.activeTabId).toBeNull();
      expect(result.structure.tabs[0]).toMatchObject({
        isActive: false,
        tabId: 'tab-root-1',
      });
    }
  });

  it('falls back gracefully when the document has no tabs or legacy content', async () => {
    const fetchImpl = vi.fn<FetchImpl>().mockResolvedValue(
      createJsonResponse(
        createDocumentPayload({
          documentId: 'doc-legacy',
          tabs: [],
          title: 'Legacy document',
        }),
      ),
    );
    const { resolver } = createDocsResolver(fetchImpl);

    const result = await resolver.resolveStructure({
      file: {
        fileId: 'doc-legacy',
        isReadOnly: true,
      },
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.structure.isLegacyFallback).toBe(true);
      expect(result.structure.tabs).toHaveLength(1);
      expect(result.structure.tabs[0]).toMatchObject({
        id: 'document:doc-legacy',
        isLegacyFallback: true,
        tabId: 'doc-legacy',
        title: 'Legacy document',
        webViewLink: 'https://docs.google.com/document/d/doc-legacy/edit',
      });
    }
  });

  it('maps permission failure, malformed response, and batch isolation', async () => {
    const permissionFetch = vi.fn<FetchImpl>().mockResolvedValue(
      createJsonResponse(
        {
          error: {
            errors: [{ reason: 'insufficientPermissions' }],
            message: 'Insufficient Permission',
          },
        },
        403,
      ),
    );
    const permissionResolver = createDocsResolver(permissionFetch).resolver;
    const permissionResult = await permissionResolver.resolveStructure({
      file: {
        fileId: 'doc-1',
        isReadOnly: false,
      },
    });

    expect(permissionResult.ok).toBe(false);
    if (!permissionResult.ok) {
      expect(permissionResult.error.code).toBe('insufficient-scope');
    }

    const malformedFetch = vi
      .fn<FetchImpl>()
      .mockResolvedValue(createJsonResponse({ documentId: 1 }));
    const malformedResolver = createDocsResolver(malformedFetch).resolver;
    const malformedResult = await malformedResolver.resolveStructure({
      file: {
        fileId: 'doc-1',
        isReadOnly: false,
      },
    });

    expect(malformedResult.ok).toBe(false);
    if (!malformedResult.ok) {
      expect(malformedResult.error.code).toBe('invalid-response');
    }

    const batchFetch = vi.fn<FetchImpl>((input: string | URL | Request) => {
      const url = new URL(String(input));
      const documentId = url.pathname.split('/').pop();

      if (documentId === 'doc-1') {
        return Promise.resolve(
          createJsonResponse(
            createDocumentPayload({
              documentId: 'doc-1',
            }),
          ),
        );
      }

      return Promise.resolve(
        createJsonResponse(
          {
            error: {
              errors: [{ reason: 'notFound' }],
              message: 'Document not found',
            },
          },
          404,
        ),
      );
    });
    const batchResolver = createDocsResolver(batchFetch).resolver;

    const batchResults = await batchResolver.resolveStructures([
      {
        file: {
          fileId: 'doc-1',
          isReadOnly: false,
        },
      },
      {
        file: {
          fileId: 'doc-2',
          isReadOnly: false,
        },
      },
    ]);

    expect(batchResults[0]?.ok).toBe(true);
    expect(batchResults[1]?.ok).toBe(false);
    if (batchResults[1] && !batchResults[1].ok) {
      expect(batchResults[1].error.code).toBe('not-found');
    }
  });

  it('uses metadata-only tabs loading and keeps response links normalized', async () => {
    const fetchImpl = vi
      .fn<FetchImpl>()
      .mockResolvedValue(createJsonResponse(createDocumentPayload()));
    const { resolver } = createDocsResolver(fetchImpl);

    await resolver.resolveStructure({
      file: {
        fileId: 'doc-1',
        isReadOnly: false,
      },
      sourceUrl: 'https://docs.google.com/document/d/doc-1/edit?tab=tab-root-1',
    });

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const requestUrl = new URL(String(fetchImpl.mock.calls[0]?.[0]));
    expect(requestUrl.searchParams.get('fields')).toBe(DOCS_TABS_FIELDS);
    expect(requestUrl.searchParams.get('includeTabsContent')).toBe('true');
    expect(requestUrl.searchParams.has('body')).toBe(false);
  });
});
