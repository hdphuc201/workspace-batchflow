import { afterEach, describe, expect, it, vi } from 'vitest';
import JSZip from 'jszip';

import { resolvePublicWorkspaceFile } from './public';

async function createOfficeArchive(files: Record<string, string>) {
  const zip = new JSZip();
  for (const [path, content] of Object.entries(files)) {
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

  it('resolves public Office-format links through Drive download fallback', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('sheets.googleapis.com')) {
          return new Response(
            JSON.stringify({
              error: {
                message:
                  'This operation is not supported for this spreadsheet because it is an Excel .xlsx file.',
              },
            }),
            { status: 403, headers: { 'content-type': 'application/json' } },
          );
        }
        if (url.includes('alt=media')) {
          return new Response(
            await createOfficeArchive({
              '[Content_Types].xml':
                '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"></Types>',
              'xl/workbook.xml':
                '<?xml version="1.0"?><workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Public Sheet" sheetId="1" r:id="rId1"/></sheets></workbook>',
              'xl/_rels/workbook.xml.rels':
                '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="worksheets/sheet1.xml" Type="worksheet"/></Relationships>',
              'custom/ignored.txt': 'ignore me',
            }),
            { status: 200 },
          );
        }

        return new Response(
          JSON.stringify({
            capabilities: { canDownload: true },
            id: 'sheet-office',
            mimeType:
              'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            name: 'Workbook.xlsx',
            size: '1024',
            webViewLink: 'https://drive.google.com/file/d/sheet-office/view',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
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
      ok: true,
      file: {
        kind: 'office-xlsx',
      },
      resolution: {
        status: 'office-public',
      },
      structure: {
        kind: 'office-xlsx',
      },
    });
  });
});
