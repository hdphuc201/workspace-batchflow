import { describe, expect, it, vi } from 'vitest';

import { createLogger } from '../background/logger';
import { createGoogleApiClient } from '../google/client';
import type { DriveFileReference } from './metadata';
import {
  DRIVE_FILE_SOURCE_FIELDS,
  createDriveMetadataResolver,
} from './metadata';

type FetchImpl = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>;
type FetchStub = ReturnType<typeof vi.fn<FetchImpl>>;

function createAuthStub() {
  return {
    getAccessToken: vi.fn().mockResolvedValue({
      grantedScopes: ['https://www.googleapis.com/auth/drive.file'],
      token: 'test-token',
    }),
    invalidateToken: vi.fn().mockResolvedValue(undefined),
  };
}

function createResolverWithFetch(fetchImpl: FetchStub) {
  const auth = createAuthStub();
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
    auth,
    fetchImpl,
    logger,
    resolver: createDriveMetadataResolver({
      apiClient,
      logger,
      maxShortcutDepth: 2,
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

function createDriveFile(overrides: Record<string, unknown> = {}) {
  return {
    capabilities: {
      canCopy: true,
      canDownload: true,
      canEdit: true,
      canModifyContent: true,
      canShare: true,
    },
    id: 'file-1',
    mimeType: 'application/vnd.google-apps.spreadsheet',
    modifiedTime: '2026-06-23T05:00:00.000Z',
    name: 'Representative file',
    version: '7',
    webViewLink: 'https://docs.google.com/spreadsheets/d/file-1/edit',
    ...overrides,
  };
}

function createReference(
  overrides: Partial<DriveFileReference> = {},
): DriveFileReference {
  return {
    fileId: 'file-1',
    source: 'unknown',
    ...overrides,
  };
}

describe('drive metadata resolver', () => {
  it('maps Sheets, Docs, Slides, and unsupported mime types', async () => {
    const mimeTypes = [
      ['application/vnd.google-apps.spreadsheet', 'google-sheets'],
      ['application/vnd.google-apps.document', 'google-docs'],
      ['application/vnd.google-apps.presentation', 'google-slides'],
      [
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'office-xlsx',
      ],
      [
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'office-docx',
      ],
      [
        'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        'office-pptx',
      ],
      ['application/pdf', 'unsupported'],
    ] as const;

    for (const [mimeType, kind] of mimeTypes) {
      const fetchImpl = vi
        .fn()
        .mockResolvedValue(createJsonResponse(createDriveFile({ mimeType })));
      const { resolver } = createResolverWithFetch(fetchImpl);

      const result = await resolver.resolveFile(createReference());

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.metadata.kind).toBe(kind);
      }
    }
  });

  it('requests minimal drive fields and shared drive support', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(createJsonResponse(createDriveFile()));
    const { resolver } = createResolverWithFetch(fetchImpl);

    await resolver.resolveFile(
      createReference({
        fileId: 'shared-drive-file',
        resourceKey: 'resource-key-1',
      }),
    );

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const requestUrl = new URL(String(fetchImpl.mock.calls[0]?.[0]));
    expect(requestUrl.searchParams.get('fields')).toBe(
      DRIVE_FILE_SOURCE_FIELDS,
    );
    expect(requestUrl.searchParams.get('supportsAllDrives')).toBe('true');
    expect(requestUrl.searchParams.get('resourceKey')).toBe('resource-key-1');
  });

  it('resolves shortcut targets successfully', async () => {
    const fetchImpl = vi.fn((input: RequestInfo | URL) => {
      const url = new URL(String(input));
      const fileId = url.pathname.split('/').pop();

      if (fileId === 'shortcut-1') {
        return Promise.resolve(
          createJsonResponse(
            createDriveFile({
              id: 'shortcut-1',
              mimeType: 'application/vnd.google-apps.shortcut',
              name: 'Shortcut entry',
              shortcutDetails: {
                targetId: 'target-1',
                targetMimeType: 'application/vnd.google-apps.document',
              },
              webViewLink: 'https://drive.google.com/file/d/shortcut-1/view',
            }),
          ),
        );
      }

      return Promise.resolve(
        createJsonResponse(
          createDriveFile({
            id: 'target-1',
            mimeType: 'application/vnd.google-apps.document',
            name: 'Resolved document',
            webViewLink: 'https://docs.google.com/document/d/target-1/edit',
          }),
        ),
      );
    });
    const { resolver } = createResolverWithFetch(fetchImpl);

    const result = await resolver.resolveFile(
      createReference({
        fileId: 'shortcut-1',
      }),
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.metadata.kind).toBe('google-docs');
      expect(result.metadata.fileId).toBe('target-1');
      expect(result.metadata.shortcut).toEqual({
        depth: 1,
        sourceFileId: 'shortcut-1',
        sourceMimeType: 'application/vnd.google-apps.shortcut',
        sourceName: 'Shortcut entry',
        targetFileId: 'target-1',
        targetMimeType: 'application/vnd.google-apps.document',
      });
      expect(result.metadata.sourceFileId).toBe('shortcut-1');
      expect(result.metadata.sourceName).toBe('Shortcut entry');
    }
  });

  it('maps a missing shortcut target to not-found', async () => {
    const fetchImpl = vi.fn((input: RequestInfo | URL) => {
      const url = new URL(String(input));
      const fileId = url.pathname.split('/').pop();

      if (fileId === 'shortcut-1') {
        return Promise.resolve(
          createJsonResponse(
            createDriveFile({
              id: 'shortcut-1',
              mimeType: 'application/vnd.google-apps.shortcut',
              name: 'Shortcut entry',
              shortcutDetails: {
                targetId: 'target-1',
                targetMimeType: 'application/vnd.google-apps.spreadsheet',
              },
            }),
          ),
        );
      }

      return Promise.resolve(
        createJsonResponse(
          {
            error: {
              errors: [{ reason: 'notFound' }],
              message: 'File not found',
            },
          },
          404,
        ),
      );
    });
    const { resolver } = createResolverWithFetch(fetchImpl);

    const result = await resolver.resolveFile(
      createReference({
        fileId: 'shortcut-1',
        source: 'browser-tab',
      }),
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('not-found');
    }
  });

  it('detects shortcut cycles and depth overflow', async () => {
    const fetchImpl = vi.fn((input: RequestInfo | URL) => {
      const url = new URL(String(input));
      const fileId = url.pathname.split('/').pop();

      return Promise.resolve(
        createJsonResponse(
          createDriveFile({
            id: fileId,
            mimeType: 'application/vnd.google-apps.shortcut',
            name: `Shortcut ${fileId}`,
            shortcutDetails: {
              targetId: fileId === 'shortcut-1' ? 'shortcut-2' : 'shortcut-1',
              targetMimeType: 'application/vnd.google-apps.shortcut',
            },
          }),
        ),
      );
    });
    const { resolver } = createResolverWithFetch(fetchImpl);

    const cycleResult = await resolver.resolveFile(
      createReference({
        fileId: 'shortcut-1',
      }),
    );

    expect(cycleResult.ok).toBe(false);
    if (!cycleResult.ok) {
      expect(cycleResult.error.code).toBe('invalid-response');
    }

    const overflowFetch = vi.fn((input: RequestInfo | URL) => {
      const url = new URL(String(input));
      const fileId = url.pathname.split('/').pop();
      const nextId =
        fileId === 'shortcut-1'
          ? 'shortcut-2'
          : fileId === 'shortcut-2'
            ? 'shortcut-3'
            : 'shortcut-4';

      return Promise.resolve(
        createJsonResponse(
          createDriveFile({
            id: fileId,
            mimeType: 'application/vnd.google-apps.shortcut',
            name: `Shortcut ${fileId}`,
            shortcutDetails: {
              targetId: nextId,
              targetMimeType: 'application/vnd.google-apps.shortcut',
            },
          }),
        ),
      );
    });
    const overflowResolver = createResolverWithFetch(overflowFetch).resolver;

    const overflowResult = await overflowResolver.resolveFile(
      createReference({
        fileId: 'shortcut-1',
      }),
    );

    expect(overflowResult.ok).toBe(false);
    if (!overflowResult.ok) {
      expect(overflowResult.error.code).toBe('invalid-response');
    }
  });

  it('marks shared drive and read-only files', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      createJsonResponse(
        createDriveFile({
          capabilities: {
            canCopy: true,
            canDownload: true,
            canEdit: false,
            canModifyContent: false,
            canShare: false,
          },
          driveId: 'shared-drive-1',
        }),
      ),
    );
    const { resolver } = createResolverWithFetch(fetchImpl);

    const result = await resolver.resolveFile(createReference());

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.metadata.isSharedDriveItem).toBe(true);
      expect(result.metadata.isReadOnly).toBe(true);
      expect(result.metadata.capabilities.canEdit).toBe(false);
    }
  });

  it('maps permission denied, not found, and authorization required errors', async () => {
    const permissionFetch = vi.fn().mockResolvedValue(
      createJsonResponse(
        {
          error: {
            errors: [{ reason: 'forbidden' }],
            message:
              'The user does not have sufficient permissions for this file.',
          },
        },
        403,
      ),
    );
    const { resolver: permissionResolver } =
      createResolverWithFetch(permissionFetch);

    const permissionResult =
      await permissionResolver.resolveFile(createReference());
    expect(permissionResult.ok).toBe(false);
    if (!permissionResult.ok) {
      expect(permissionResult.error.code).toBe('permission-denied');
    }

    const notFoundFetch = vi.fn().mockResolvedValue(
      createJsonResponse(
        {
          error: {
            errors: [{ reason: 'notFound' }],
            message: 'File not found',
          },
        },
        404,
      ),
    );
    const { resolver: notFoundResolver } =
      createResolverWithFetch(notFoundFetch);

    const notFoundResult = await notFoundResolver.resolveFile(
      createReference({
        source: 'picker',
      }),
    );
    expect(notFoundResult.ok).toBe(false);
    if (!notFoundResult.ok) {
      expect(notFoundResult.error.code).toBe('not-found');
    }

    const { resolver: authorizationResolver } =
      createResolverWithFetch(notFoundFetch);
    const authorizationResult = await authorizationResolver.resolveFile(
      createReference({
        source: 'browser-tab',
      }),
    );
    expect(authorizationResult.ok).toBe(false);
    if (!authorizationResult.ok) {
      expect(authorizationResult.error.code).toBe('authorization-required');
    }
  });

  it('maps insufficient scope, malformed response, and network errors', async () => {
    const insufficientScopeFetch = vi.fn().mockResolvedValue(
      createJsonResponse(
        {
          error: {
            errors: [{ reason: 'insufficientFilePermissions' }],
            message: 'Insufficient Permission',
          },
        },
        403,
      ),
    );
    const { resolver: insufficientScopeResolver } = createResolverWithFetch(
      insufficientScopeFetch,
    );

    const insufficientScopeResult =
      await insufficientScopeResolver.resolveFile(createReference());
    expect(insufficientScopeResult.ok).toBe(false);
    if (!insufficientScopeResult.ok) {
      expect(insufficientScopeResult.error.code).toBe('insufficient-scope');
    }

    const malformedFetch = vi
      .fn()
      .mockResolvedValue(createJsonResponse({ id: 123, name: 'bad-payload' }));
    const { resolver: malformedResolver } =
      createResolverWithFetch(malformedFetch);

    const malformedResult =
      await malformedResolver.resolveFile(createReference());
    expect(malformedResult.ok).toBe(false);
    if (!malformedResult.ok) {
      expect(malformedResult.error.code).toBe('invalid-response');
    }

    const networkFetch = vi
      .fn()
      .mockRejectedValue(new TypeError('fetch failed'));
    const { resolver: networkResolver } = createResolverWithFetch(networkFetch);

    const networkResult = await networkResolver.resolveFile(createReference());
    expect(networkResult.ok).toBe(false);
    if (!networkResult.ok) {
      expect(networkResult.error.code).toBe('network-error');
    }
  });

  it('maps read-only, rate-limited, and quota-exceeded errors', async () => {
    const readOnlyFetch = vi.fn().mockResolvedValue(
      createJsonResponse(
        {
          error: {
            errors: [{ reason: 'cannotModifyFile' }],
            message: 'File is read only',
          },
        },
        403,
      ),
    );
    const { resolver: readOnlyResolver } =
      createResolverWithFetch(readOnlyFetch);

    const readOnlyResult =
      await readOnlyResolver.resolveFile(createReference());
    expect(readOnlyResult.ok).toBe(false);
    if (!readOnlyResult.ok) {
      expect(readOnlyResult.error.code).toBe('read-only');
    }

    const rateLimitedFetch = vi.fn().mockResolvedValue(
      createJsonResponse(
        {
          error: {
            errors: [{ reason: 'rateLimitExceeded' }],
            message: 'Rate limit exceeded',
          },
        },
        429,
      ),
    );
    const { resolver: rateLimitedResolver } =
      createResolverWithFetch(rateLimitedFetch);

    const rateLimitedResult =
      await rateLimitedResolver.resolveFile(createReference());
    expect(rateLimitedResult.ok).toBe(false);
    if (!rateLimitedResult.ok) {
      expect(rateLimitedResult.error.code).toBe('rate-limited');
      expect(rateLimitedResult.error.retryable).toBe(true);
    }

    const quotaFetch = vi.fn().mockResolvedValue(
      createJsonResponse(
        {
          error: {
            errors: [{ reason: 'quotaExceeded' }],
            message: 'Quota exceeded',
          },
        },
        429,
      ),
    );
    const { resolver: quotaResolver } = createResolverWithFetch(quotaFetch);

    const quotaResult = await quotaResolver.resolveFile(createReference());
    expect(quotaResult.ok).toBe(false);
    if (!quotaResult.ok) {
      expect(quotaResult.error.code).toBe('quota-exceeded');
      expect(quotaResult.error.retryable).toBe(true);
    }
  });

  it('returns partial batch failures without blocking successful files', async () => {
    const fetchImpl = vi.fn((input: RequestInfo | URL) => {
      const url = new URL(String(input));
      const fileId = url.pathname.split('/').pop();

      if (fileId === 'file-1') {
        return Promise.resolve(
          createJsonResponse(
            createDriveFile({
              id: 'file-1',
              mimeType: 'application/vnd.google-apps.spreadsheet',
            }),
          ),
        );
      }

      return Promise.resolve(
        createJsonResponse(
          {
            error: {
              errors: [{ reason: 'notFound' }],
              message: 'File not found',
            },
          },
          404,
        ),
      );
    });
    const { resolver } = createResolverWithFetch(fetchImpl);

    const results = await resolver.resolveFiles([
      createReference({
        fileId: 'file-1',
      }),
      createReference({
        fileId: 'file-2',
        source: 'picker',
      }),
    ]);

    expect(results).toHaveLength(2);
    expect(results[0]?.ok).toBe(true);
    expect(results[1]?.ok).toBe(false);
    if (results[1] && !results[1].ok) {
      expect(results[1].error.code).toBe('not-found');
    }
  });

  it('keeps adapter logs redacted', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      createJsonResponse(
        {
          error: {
            errors: [{ reason: 'notFound' }],
            message: 'File not found',
          },
        },
        404,
      ),
    );
    const { resolver, sink } = createResolverWithFetch(fetchImpl);

    await resolver.resolveFile(
      createReference({
        fileId: 'sensitive-file-id',
        source: 'browser-tab',
      }),
    );

    expect(sink.warn).toHaveBeenCalled();
    const logMetadata = sink.warn.mock.calls.at(-1)?.[1];
    expect(logMetadata).toMatchObject({
      code: 'authorization-required',
      source: 'browser-tab',
    });
    expect(JSON.stringify(logMetadata)).not.toContain('sensitive-file-id');
    expect(JSON.stringify(logMetadata)).not.toContain('Representative file');
  });
});
