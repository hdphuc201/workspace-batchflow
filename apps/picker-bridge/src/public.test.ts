import { afterEach, describe, expect, it, vi } from 'vitest';
import JSZip from 'jszip';

import { resolvePublicWorkspaceFile } from './public';

async function createOfficeArchive(files: Record<string, string | undefined>) {
  const zip = new JSZip();
  for (const [path, content] of Object.entries(files)) {
    if (typeof content !== 'string') {
      continue;
    }
    zip.file(path, content);
  }
  return new Uint8Array(
    await zip.generateAsync({
      compression: 'DEFLATE',
      type: 'uint8array',
    }),
  );
}

describe('resolvePublicWorkspaceFile', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function createJsonResponse(payload: unknown, status = 200) {
    return new Response(JSON.stringify(payload), {
      status,
      headers: { 'content-type': 'application/json' },
    });
  }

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
        return createJsonResponse(
          {
            error: {
              message: 'The caller does not have permission.',
            },
          },
          403,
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
        code: 'not_public',
      },
    });
  });

  const officeFallbackCases = [
    {
      editorKind: 'google-sheets' as const,
      officeKind: 'office-xlsx' as const,
      fileId: 'sheet-office',
      fileName: 'Workbook.xlsx',
      metadataUrlFragment: 'sheets.googleapis.com',
      mimeType:
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      archive: {
        '[Content_Types].xml':
          '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"></Types>',
        'xl/workbook.xml':
          '<?xml version="1.0"?><workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Public Sheet" sheetId="1" r:id="rId1"/></sheets></workbook>',
        'xl/_rels/workbook.xml.rels':
          '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="worksheets/sheet1.xml" Type="worksheet"/></Relationships>',
      } satisfies Record<string, string>,
    },
    {
      editorKind: 'google-docs' as const,
      officeKind: 'office-docx' as const,
      fileId: 'doc-office',
      fileName: 'Document.docx',
      metadataUrlFragment: 'docs.googleapis.com',
      mimeType:
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      archive: {
        '[Content_Types].xml':
          '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"></Types>',
        'word/document.xml':
          '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Heading</w:t></w:r></w:p></w:body></w:document>',
      } satisfies Record<string, string>,
    },
    {
      editorKind: 'google-slides' as const,
      officeKind: 'office-pptx' as const,
      fileId: 'slide-office',
      fileName: 'Deck.pptx',
      metadataUrlFragment: 'slides.googleapis.com',
      mimeType:
        'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      archive: {
        '[Content_Types].xml':
          '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"></Types>',
        'ppt/presentation.xml':
          '<?xml version="1.0"?><p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><p:sldIdLst><p:sldId id="256" r:id="rId1"/></p:sldIdLst></p:presentation>',
        'ppt/_rels/presentation.xml.rels':
          '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="slides/slide1.xml" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide"/></Relationships>',
        'ppt/slides/slide1.xml':
          '<?xml version="1.0"?><p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>Title slide</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>',
      } satisfies Record<string, string>,
    },
  ] satisfies Array<{
    archive: Record<string, string>;
    editorKind: 'google-docs' | 'google-sheets' | 'google-slides';
    fileId: string;
    fileName: string;
    metadataUrlFragment: string;
    mimeType: string;
    officeKind: 'office-docx' | 'office-pptx' | 'office-xlsx';
  }>;

  it.each(officeFallbackCases)(
    'resolves public $officeKind links through Drive download fallback',
    async ({
      archive,
      editorKind,
      fileId,
      fileName,
      metadataUrlFragment,
      mimeType,
      officeKind,
    }) => {
      const fetchMock = vi.fn(
        async (input: RequestInfo | URL, init?: RequestInit) => {
          const url = String(input);
          if (url.includes(metadataUrlFragment)) {
            return createJsonResponse(
              {
                error: {
                  message: `This operation is not supported because it is a Microsoft Office file.`,
                },
              },
              403,
            );
          }
          if (url.includes('alt=media')) {
            expect(
              new Headers(init?.headers).get('X-Goog-Drive-Resource-Keys'),
            ).toBe(`${fileId}/rk-office-1`);
            return new Response(await createOfficeArchive({ ...archive }), {
              status: 200,
            });
          }

          expect(
            new Headers(init?.headers).get('X-Goog-Drive-Resource-Keys'),
          ).toBe(`${fileId}/rk-office-1`);
          return createJsonResponse({
            capabilities: { canDownload: true },
            id: fileId,
            mimeType,
            name: fileName,
            resourceKey: 'rk-office-1',
            size: '1024',
            webViewLink: `https://drive.google.com/file/d/${fileId}/view`,
          });
        },
      );
      vi.stubGlobal('fetch', fetchMock);

      await expect(
        resolvePublicWorkspaceFile({
          apiKey: 'public-api-key-123',
          fileId,
          kind: editorKind,
          resourceKey: 'rk-office-1',
        }),
      ).resolves.toMatchObject({
        ok: true,
        file: {
          kind: officeKind,
        },
        resolution: {
          status: 'office_public_ready',
        },
        structure: {
          kind: officeKind,
        },
      });
    },
  );

  it('returns office authorization required for private Office files', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('sheets.googleapis.com')) {
          return createJsonResponse(
            {
              error: {
                message:
                  'This operation is not supported for this spreadsheet because it is an Excel .xlsx file.',
              },
            },
            403,
          );
        }

        return createJsonResponse(
          {
            error: {
              message: 'File is not public.',
            },
          },
          404,
        );
      }),
    );

    await expect(
      resolvePublicWorkspaceFile({
        apiKey: 'public-api-key-123',
        fileId: 'sheet-private-office',
        kind: 'google-sheets',
      }),
    ).resolves.toMatchObject({
      ok: false,
      error: {
        code: 'office_authorization_required',
      },
    });
  });

  it('returns resource key required when anonymous Office access needs it', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('sheets.googleapis.com')) {
          return createJsonResponse(
            {
              error: {
                message:
                  'This operation is not supported for this spreadsheet because it is an Excel .xlsx file.',
              },
            },
            403,
          );
        }

        return createJsonResponse(
          {
            error: {
              message: 'The file requires a resource key for access.',
            },
          },
          404,
        );
      }),
    );

    await expect(
      resolvePublicWorkspaceFile({
        apiKey: 'public-api-key-123',
        fileId: 'sheet-keyed-office',
        kind: 'google-sheets',
      }),
    ).resolves.toMatchObject({
      ok: false,
      error: {
        code: 'resource_key_required',
      },
    });
  });

  it('returns api key misconfigured for restricted public resolver failures', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        createJsonResponse(
          {
            error: {
              message: 'API key not valid. Please pass a valid API key.',
            },
          },
          403,
        ),
      ),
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
        code: 'api_key_misconfigured',
      },
    });
  });

  it('returns download disabled when Office blobs cannot be downloaded', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('sheets.googleapis.com')) {
          return createJsonResponse(
            {
              error: {
                message:
                  'This operation is not supported for this spreadsheet because it is an Excel .xlsx file.',
              },
            },
            403,
          );
        }

        return createJsonResponse({
          capabilities: { canDownload: false },
          id: 'sheet-no-download',
          mimeType:
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          name: 'Locked.xlsx',
          size: '1024',
        });
      }),
    );

    await expect(
      resolvePublicWorkspaceFile({
        apiKey: 'public-api-key-123',
        fileId: 'sheet-no-download',
        kind: 'google-sheets',
      }),
    ).resolves.toMatchObject({
      ok: false,
      error: {
        code: 'download_disabled',
      },
    });
  });
});
