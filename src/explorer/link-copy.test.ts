import { describe, expect, it } from 'vitest';

import { collectExplorerSelectedLinks } from './link-copy';

describe('collectExplorerSelectedLinks', () => {
  it('returns exact native Workspace deep links', () => {
    const links = collectExplorerSelectedLinks({
      browserFiles: [
        { recordId: 'doc' },
        { recordId: 'sheet' },
        { recordId: 'slide' },
      ],
      resolvedFiles: {
        doc: {
          structure: {
            kind: 'google-docs',
            ok: true,
            structure: {
              tabs: [
                {
                  children: [],
                  id: 'tab-root',
                  webViewLink:
                    'https://docs.google.com/document/d/doc-1/edit?tab=tab-root',
                },
              ],
            },
          },
        },
        sheet: {
          structure: {
            kind: 'google-sheets',
            ok: true,
            structure: {
              namedRanges: [],
              sheets: [
                {
                  id: 'sheet:100',
                  webViewLink:
                    'https://docs.google.com/spreadsheets/d/sheet-1/edit#gid=100',
                },
              ],
            },
          },
        },
        slide: {
          structure: {
            kind: 'google-slides',
            ok: true,
            structure: {
              slides: [
                {
                  id: 'slide:abc',
                  webViewLink:
                    'https://docs.google.com/presentation/d/slide-1/edit#slide=id.slide-abc',
                },
              ],
            },
          },
        },
      },
      selectedInternalIds: {
        doc: new Set(['tab-root']),
        sheet: new Set(['sheet:100']),
        slide: new Set(['slide:abc']),
      },
    });

    expect(links).toEqual([
      'https://docs.google.com/document/d/doc-1/edit?tab=tab-root',
      'https://docs.google.com/spreadsheets/d/sheet-1/edit#gid=100',
      'https://docs.google.com/presentation/d/slide-1/edit#slide=id.slide-abc',
    ]);
  });

  it('returns exact Office deep links without labels', () => {
    const links = collectExplorerSelectedLinks({
      browserFiles: [{ recordId: 'office' }],
      resolvedFiles: {
        office: {
          structure: {
            kind: 'office-xlsx',
            ok: true,
            structure: {
              worksheets: [
                {
                  id: 'office-worksheet:1',
                  linkCapability: 'deep-link',
                  webViewLink:
                    'https://docs.google.com/spreadsheets/d/office-1/edit#gid=101',
                },
                {
                  id: 'office-worksheet:2',
                  linkCapability: 'deep-link',
                  webViewLink:
                    'https://docs.google.com/spreadsheets/d/office-1/edit#gid=202',
                },
              ],
            },
          },
        },
      },
      selectedInternalIds: {
        office: new Set(['office-worksheet:1', 'office-worksheet:2']),
      },
    });

    expect(links.join('\n')).toBe(
      [
        'https://docs.google.com/spreadsheets/d/office-1/edit#gid=101',
        'https://docs.google.com/spreadsheets/d/office-1/edit#gid=202',
      ].join('\n'),
    );
  });

  it('skips file-link-only Office items instead of falling back to the parent file link', () => {
    const links = collectExplorerSelectedLinks({
      browserFiles: [{ recordId: 'office' }],
      resolvedFiles: {
        office: {
          structure: {
            kind: 'office-xlsx',
            ok: true,
            structure: {
              worksheets: [
                {
                  id: 'office-worksheet:1',
                  linkCapability: 'file-link-only',
                  webViewLink: 'https://drive.google.com/file/d/office-1/view',
                },
              ],
            },
          },
        },
      },
      selectedInternalIds: {
        office: new Set(['office-worksheet:1']),
      },
    });

    expect(links).toEqual([]);
  });
});
