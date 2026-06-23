import { describe, expect, it, vi } from 'vitest';

import { createLogger } from '../background/logger';
import { createGoogleApiClient } from '../google/client';
import {
  SLIDES_STRUCTURE_FIELDS,
  createSlidesStructureResolver,
} from './structure';

type FetchImpl = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>;
type FetchStub = ReturnType<typeof vi.fn<FetchImpl>>;

function createSlidesResolver(fetchImpl: FetchStub) {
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
    resolver: createSlidesStructureResolver({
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

function createPresentationPayload(overrides: Record<string, unknown> = {}) {
  return {
    presentationId: 'slide-1',
    slides: [
      {
        objectId: 'slide-a',
        pageElements: [],
        slideProperties: {
          notesPageId: 'notes-a',
        },
      },
      {
        notesPage: {
          objectId: 'notes-b',
        },
        objectId: 'slide-b',
        pageElements: [],
      },
      {
        objectId: 'slide-c',
        pageElements: [],
      },
    ],
    title: 'Representative deck',
    ...overrides,
  };
}

describe('slides structure resolver', () => {
  it('resolves slides in order, stable ids, active slide, and notes presence', async () => {
    const fetchImpl = vi
      .fn<FetchImpl>()
      .mockResolvedValue(createJsonResponse(createPresentationPayload()));
    const { resolver } = createSlidesResolver(fetchImpl);

    const result = await resolver.resolveStructure({
      file: {
        fileId: 'slide-1',
        isReadOnly: false,
      },
      sourceUrl:
        'https://docs.google.com/presentation/d/slide-1/edit#slide=id.slide-b',
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.structure.presentationId).toBe('slide-1');
      expect(result.structure.activeSlideId).toBe('slide-b');
      expect(result.structure.slides).toHaveLength(3);
      expect(result.structure.slides[0]).toMatchObject({
        id: 'slide:slide-a',
        index: 0,
        isActive: false,
        number: 1,
        objectId: 'slide-a',
        thumbnailStatus: 'lazy',
        title: 'Slide 1',
        webViewLink:
          'https://docs.google.com/presentation/d/slide-1/edit#slide=id.slide-a',
      });
      expect(result.structure.slides[0].hasNotes).toBe(true);
      expect(result.structure.slides[1].hasNotes).toBe(true);
      expect(result.structure.slides[2].hasNotes).toBe(false);
    }
  });

  it('handles empty presentations and missing active slide values', async () => {
    const fetchImpl = vi.fn<FetchImpl>().mockResolvedValue(
      createJsonResponse(
        createPresentationPayload({
          slides: [],
          title: 'Empty presentation',
        }),
      ),
    );
    const { resolver } = createSlidesResolver(fetchImpl);

    const result = await resolver.resolveStructure({
      file: {
        fileId: 'slide-empty',
        isReadOnly: true,
      },
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.structure.activeSlideId).toBeNull();
      expect(result.structure.slides).toEqual([]);
      expect(result.structure.isReadOnly).toBe(true);
    }
  });

  it('maps permission failure, malformed response, and batch isolation', async () => {
    const permissionFetch = vi.fn<FetchImpl>().mockResolvedValue(
      createJsonResponse(
        {
          error: {
            errors: [{ reason: 'forbidden' }],
            message: 'The caller does not have permission',
          },
        },
        403,
      ),
    );
    const permissionResolver = createSlidesResolver(permissionFetch).resolver;
    const permissionResult = await permissionResolver.resolveStructure({
      file: {
        fileId: 'slide-1',
        isReadOnly: false,
      },
    });

    expect(permissionResult.ok).toBe(false);
    if (!permissionResult.ok) {
      expect(permissionResult.error.code).toBe('permission-denied');
    }

    const malformedFetch = vi
      .fn<FetchImpl>()
      .mockResolvedValue(createJsonResponse({ presentationId: 1 }));
    const malformedResolver = createSlidesResolver(malformedFetch).resolver;
    const malformedResult = await malformedResolver.resolveStructure({
      file: {
        fileId: 'slide-1',
        isReadOnly: false,
      },
    });

    expect(malformedResult.ok).toBe(false);
    if (!malformedResult.ok) {
      expect(malformedResult.error.code).toBe('invalid-response');
    }

    const batchFetch = vi.fn<FetchImpl>((input: string | URL | Request) => {
      const url = new URL(String(input));
      const presentationId = url.pathname.split('/').pop();

      if (presentationId === 'slide-1') {
        return Promise.resolve(
          createJsonResponse(
            createPresentationPayload({
              presentationId: 'slide-1',
            }),
          ),
        );
      }

      return Promise.resolve(
        createJsonResponse(
          {
            error: {
              errors: [{ reason: 'notFound' }],
              message: 'Presentation not found',
            },
          },
          404,
        ),
      );
    });
    const batchResolver = createSlidesResolver(batchFetch).resolver;

    const batchResults = await batchResolver.resolveStructures([
      {
        file: {
          fileId: 'slide-1',
          isReadOnly: false,
        },
      },
      {
        file: {
          fileId: 'slide-2',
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

  it('keeps thumbnail loading lazy and uses metadata-only fields', async () => {
    const fetchImpl = vi
      .fn<FetchImpl>()
      .mockResolvedValue(createJsonResponse(createPresentationPayload()));
    const { resolver } = createSlidesResolver(fetchImpl);

    await resolver.resolveStructure({
      file: {
        fileId: 'slide-1',
        isReadOnly: false,
      },
      sourceUrl:
        'https://docs.google.com/presentation/d/slide-1/edit#slide=id.slide-a',
    });

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const requestUrl = new URL(String(fetchImpl.mock.calls[0]?.[0]));
    expect(requestUrl.searchParams.get('fields')).toBe(SLIDES_STRUCTURE_FIELDS);
    expect(requestUrl.searchParams.has('pageElements')).toBe(false);
    expect(requestUrl.searchParams.has('thumbnail')).toBe(false);
  });
});
