import { afterEach, describe, expect, it, vi } from 'vitest';

import { resolvePublicWorkspaceFile } from './public';

describe('resolvePublicWorkspaceFile', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([
    {
      kind: 'google-docs' as const,
      payload: {
        documentId: 'doc-public',
        tabs: [{ childTabs: [], tabId: 'tab-1', title: 'Overview' }],
        title: 'Public Doc',
      },
      sourceUrl: 'https://docs.google.com/document/d/doc-public/edit?tab=tab-1',
    },
    {
      kind: 'google-sheets' as const,
      payload: {
        namedRanges: [],
        properties: { title: 'Public Sheet' },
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
        spreadsheetId: 'sheet-public',
      },
      sourceUrl:
        'https://docs.google.com/spreadsheets/d/sheet-public/edit#gid=100',
    },
    {
      kind: 'google-slides' as const,
      payload: {
        presentationId: 'slide-public',
        slides: [{ notesPage: {}, objectId: 'slide-a', slideProperties: {} }],
        title: 'Public Slides',
      },
      sourceUrl:
        'https://docs.google.com/presentation/d/slide-public/edit#slide=id.slide-a',
    },
  ])('resolves public $kind links', async ({ kind, payload, sourceUrl }) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        return new Response(JSON.stringify(payload), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }),
    );

    const result = await resolvePublicWorkspaceFile({
      apiKey: 'public-api-key-123',
      fileId:
        kind === 'google-docs'
          ? 'doc-public'
          : kind === 'google-sheets'
            ? 'sheet-public'
            : 'slide-public',
      kind,
      sourceUrl,
    });

    expect(result).toMatchObject({
      ok: true,
      resolution: {
        mode: 'public',
        status: 'public-file',
      },
    });
    expect(JSON.stringify(result)).not.toContain('public-api-key-123');
  });

  it('returns file-not-public for private files', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        return new Response(
          JSON.stringify({
            error: {
              message: 'The caller does not have permission.',
            },
          }),
          { status: 403, headers: { 'content-type': 'application/json' } },
        );
      }),
    );

    await expect(
      resolvePublicWorkspaceFile({
        apiKey: 'public-api-key-123',
        fileId: 'sheet-private',
        kind: 'google-sheets',
      }),
    ).resolves.toMatchObject({
      ok: false,
      error: {
        code: 'file-not-public',
      },
    });
  });

  it('classifies Office-format links as unsupported file types', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        return new Response(
          JSON.stringify({
            error: {
              message:
                'This operation is not supported for this spreadsheet because it is an Excel .xlsx file.',
            },
          }),
          { status: 403, headers: { 'content-type': 'application/json' } },
        );
      }),
    );

    await expect(
      resolvePublicWorkspaceFile({
        apiKey: 'public-api-key-123',
        fileId: 'sheet-office',
        kind: 'google-sheets',
      }),
    ).resolves.toMatchObject({
      ok: false,
      error: {
        code: 'unsupported-file-type',
      },
      resolution: {
        status: 'unsupported-file-type',
      },
    });
  });
});
