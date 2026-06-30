import JSZip from 'jszip';
import { describe, expect, it, vi } from 'vitest';

import { createLogger } from '../background/logger';
import { createGoogleApiClient } from '../google/client';

import {
  OFFICE_DOCX_MIME_TYPE,
  OFFICE_PPTX_MIME_TYPE,
  OFFICE_XLSX_MIME_TYPE,
  createOfficeStructureResolver,
  enrichOfficeWorksheetLinks,
} from './resolve';

function createResolver(binary: Uint8Array) {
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
    auth: {
      getAccessToken: vi.fn(async () => ({ token: 'access-token-123' })),
      invalidateToken: vi.fn(async () => undefined),
    },
    fetchImpl: vi.fn(
      async () =>
        new Response(binary as unknown as BodyInit, {
          status: 200,
        }),
    ) as typeof fetch,
    logger,
  });

  return {
    resolver: createOfficeStructureResolver({ apiClient, logger }),
    sink,
  };
}

function createOfficeFile(overrides: Record<string, unknown>) {
  return {
    capabilities: {
      canCopy: true,
      canDownload: true,
      canEdit: false,
      canModifyContent: false,
      canShare: false,
    },
    fileId: 'office-1',
    kind: 'office-xlsx' as const,
    mimeType: OFFICE_XLSX_MIME_TYPE,
    name: 'Office file',
    sizeBytes: 1024,
    webViewLink: 'https://drive.google.com/file/d/office-1/view',
    ...overrides,
  };
}

async function createArchive(
  files: Record<string, string>,
  options?: {
    compression?: 'DEFLATE' | 'STORE';
    directories?: string[];
  },
) {
  const zip = new JSZip();
  for (const directory of options?.directories ?? []) {
    zip.folder(directory);
  }
  for (const [path, content] of Object.entries(files)) {
    zip.file(path, content);
  }
  return new Uint8Array(
    await zip.generateAsync({
      compression: options?.compression ?? 'DEFLATE',
      type: 'uint8array',
    }),
  );
}

function createXlsxFiles() {
  return {
    '[Content_Types].xml':
      '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"></Types>',
    'xl/workbook.xml':
      '<?xml version="1.0"?><workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Summary" sheetId="1" r:id="rId1"/><sheet name="Hidden Data" sheetId="2" state="hidden" r:id="rId2"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels':
      '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="worksheets/sheet1.xml" Type="worksheet"/><Relationship Id="rId2" Target="worksheets/sheet2.xml" Type="worksheet"/></Relationships>',
  };
}

function createDocxFiles() {
  return {
    '[Content_Types].xml':
      '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"></Types>',
    'word/document.xml':
      '<?xml version="1.0"?><w:document xmlns:w="w"><w:body><w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Intro</w:t></w:r></w:p><w:p><w:bookmarkStart w:name="Appendix"/></w:p></w:body></w:document>',
    'word/styles.xml':
      '<?xml version="1.0"?><w:styles xmlns:w="w"><w:style w:styleId="Heading1"><w:name w:val="heading 1"/></w:style></w:styles>',
  };
}

function createPptxFiles() {
  return {
    '[Content_Types].xml':
      '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"></Types>',
    'ppt/presentation.xml':
      '<?xml version="1.0"?><p:presentation xmlns:p="p" xmlns:r="r"><p:sldIdLst><p:sldId id="256" r:id="rId1"/><p:sldId id="257" r:id="rId2"/></p:sldIdLst></p:presentation>',
    'ppt/_rels/presentation.xml.rels':
      '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="slides/slide1.xml" Type="slide"/><Relationship Id="rId2" Target="slides/slide2.xml" Type="slide"/></Relationships>',
    'ppt/slides/slide1.xml':
      '<?xml version="1.0"?><p:sld xmlns:p="p" xmlns:a="a"><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>Overview</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>',
    'ppt/slides/slide2.xml':
      '<?xml version="1.0"?><p:sld xmlns:p="p" xmlns:a="a"><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>Details</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>',
  };
}

describe('office structure resolver', () => {
  it('resolves worksheet names, order, and hidden state for picker-authorized xlsx files', async () => {
    const { resolver } = createResolver(
      await createArchive(
        {
          ...createXlsxFiles(),
          'custom/readme.txt': 'ignore me',
        },
        {
          compression: 'STORE',
          directories: ['custom/', 'xl/worksheets/'],
        },
      ),
    );

    const result = await resolver.resolveStructure({
      file: createOfficeFile({}),
    });

    expect(result).toMatchObject({
      ok: true,
      structure: {
        kind: 'office-xlsx',
        worksheets: [
          {
            linkCapability: 'file-link-only',
            order: 0,
            title: 'Summary',
            isHidden: false,
            webViewLink: 'https://drive.google.com/file/d/office-1/view',
          },
          {
            linkCapability: 'file-link-only',
            order: 1,
            title: 'Hidden Data',
            isHidden: true,
            webViewLink: 'https://drive.google.com/file/d/office-1/view',
          },
        ],
      },
    });
    if (result.ok && result.structure.kind === 'office-xlsx') {
      expect(
        result.structure.worksheets.every(
          (worksheet) => !worksheet.webViewLink?.includes('#gid='),
        ),
      ).toBe(true);
    }
    expect(JSON.stringify(result)).not.toContain('access-token-123');
  });

  it('resolves a normalized outline for picker-authorized docx files', async () => {
    const { resolver } = createResolver(
      await createArchive(createDocxFiles(), { compression: 'DEFLATE' }),
    );

    const result = await resolver.resolveStructure({
      file: createOfficeFile({
        kind: 'office-docx',
        mimeType: OFFICE_DOCX_MIME_TYPE,
        name: 'Proposal.docx',
      }),
    });

    expect(result).toMatchObject({
      ok: true,
      structure: {
        kind: 'office-docx',
        outline: [
          {
            kind: 'heading',
            linkCapability: 'file-link-only',
            title: 'Intro',
          },
          {
            kind: 'bookmark',
            linkCapability: 'file-link-only',
            title: 'Appendix',
          },
        ],
      },
    });
  });

  it('resolves slide order and titles for picker-authorized pptx files', async () => {
    const { resolver } = createResolver(
      await createArchive(
        {
          ...createPptxFiles(),
          'ppt/theme/theme1.xml': '<theme/>',
        },
        {
          compression: 'DEFLATE',
          directories: ['ppt/notesSlides/'],
        },
      ),
    );

    const result = await resolver.resolveStructure({
      file: createOfficeFile({
        kind: 'office-pptx',
        mimeType: OFFICE_PPTX_MIME_TYPE,
        name: 'Deck.pptx',
      }),
    });

    expect(result).toMatchObject({
      ok: true,
      structure: {
        kind: 'office-pptx',
        slides: [
          { linkCapability: 'file-link-only', order: 0, title: 'Overview' },
          { linkCapability: 'file-link-only', order: 1, title: 'Details' },
        ],
      },
    });
  });

  it('rejects downloads when canDownload is false', async () => {
    const { resolver } = createResolver(await createArchive(createXlsxFiles()));

    await expect(
      resolver.resolveStructure({
        file: createOfficeFile({
          capabilities: {
            canCopy: true,
            canDownload: false,
            canEdit: false,
            canModifyContent: false,
            canShare: false,
          },
        }),
      }),
    ).resolves.toMatchObject({
      ok: false,
      error: { code: 'download-disabled' },
    });
  });

  it('rejects oversized office files before download parsing', async () => {
    const { resolver } = createResolver(await createArchive(createXlsxFiles()));

    await expect(
      resolver.resolveStructure({
        file: createOfficeFile({
          sizeBytes: 20 * 1024 * 1024,
        }),
      }),
    ).resolves.toMatchObject({
      ok: false,
      error: { code: 'office-file-too-large' },
    });
  });

  it('rejects invalid office mime types', async () => {
    const { resolver } = createResolver(await createArchive(createXlsxFiles()));

    await expect(
      resolver.resolveStructure({
        file: createOfficeFile({
          mimeType: 'application/pdf',
        }),
      }),
    ).resolves.toMatchObject({
      ok: false,
      error: { code: 'unsupported-file-type' },
    });
  });

  it('rejects corrupted office archives without leaking credentials', async () => {
    const { resolver } = createResolver(new TextEncoder().encode('not-a-zip'));

    const result = await resolver.resolveStructure({
      file: createOfficeFile({}),
    });

    expect(result).toMatchObject({
      ok: false,
      error: { code: 'unsupported-or-corrupted-office-file' },
    });
    expect(JSON.stringify(result)).not.toContain('access-token-123');
  });

  it('enriches captured office worksheet links by worksheet title', async () => {
    const { resolver } = createResolver(await createArchive(createXlsxFiles()));

    const result = await resolver.resolveStructure({
      file: createOfficeFile({}),
    });

    expect(result.ok).toBe(true);
    if (!result.ok || result.structure.kind !== 'office-xlsx') {
      throw new Error('expected office xlsx structure');
    }

    const enriched = enrichOfficeWorksheetLinks(result.structure, [
      {
        gid: 101,
        isHidden: false,
        title: 'Summary',
        webViewLink:
          'https://docs.google.com/spreadsheets/d/office-1/edit#gid=101',
      },
      {
        gid: 202,
        isHidden: true,
        title: 'Hidden Data',
        webViewLink:
          'https://docs.google.com/spreadsheets/d/office-1/edit#gid=202',
      },
    ]);

    expect(enriched).toMatchObject({
      kind: 'office-xlsx',
      worksheets: [
        {
          id: 'office-worksheet:1',
          isHidden: false,
          linkCapability: 'deep-link',
          title: 'Summary',
          webViewLink:
            'https://docs.google.com/spreadsheets/d/office-1/edit#gid=101',
        },
        {
          id: 'office-worksheet:2',
          isHidden: true,
          linkCapability: 'deep-link',
          title: 'Hidden Data',
          webViewLink:
            'https://docs.google.com/spreadsheets/d/office-1/edit#gid=202',
        },
      ],
    });
  });

  it('rejects archives missing required OOXML entries', async () => {
    const { resolver } = createResolver(
      await createArchive(
        {
          '[Content_Types].xml':
            '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"></Types>',
        },
        { compression: 'STORE' },
      ),
    );

    await expect(
      resolver.resolveStructure({
        file: createOfficeFile({}),
      }),
    ).resolves.toMatchObject({
      ok: false,
      error: { code: 'unsupported-or-corrupted-office-file' },
    });
  });
});
