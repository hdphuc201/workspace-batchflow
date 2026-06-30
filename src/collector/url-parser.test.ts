import { describe, expect, it } from 'vitest';

import { parseWorkspaceUrl, type ParsedWorkspaceUrl } from './url-parser';

type ParserCase = {
  name: string;
  input: string;
  expected: Partial<ParsedWorkspaceUrl>;
};

describe('parseWorkspaceUrl', () => {
  const cases: ParserCase[] = [
    {
      name: 'parses a Google Docs edit URL',
      input: 'https://docs.google.com/document/d/doc-123/edit',
      expected: {
        normalizedUrl: 'https://docs.google.com/document/d/doc-123/edit',
        fileType: 'google-docs',
        urlKind: 'google-docs',
        fileId: 'doc-123',
        domain: 'docs.google.com',
        isWorkspaceUrl: true,
        isSupported: true,
      },
    },
    {
      name: 'preserves document tab identifiers',
      input:
        'https://docs.google.com/document/d/doc-123/edit?usp=sharing&resourcekey=doc-key-1&tab=tab-a%2Fb&tab=ignored',
      expected: {
        normalizedUrl:
          'https://docs.google.com/document/d/doc-123/edit?resourcekey=doc-key-1&tab=tab-a%2Fb',
        fileType: 'google-docs',
        fileId: 'doc-123',
        resourceKey: 'doc-key-1',
        internalItemId: 'tab-a/b',
        internalItemKind: 'document-tab',
        isWorkspaceUrl: true,
        isSupported: true,
      },
    },
    {
      name: 'supports optional Google account prefixes and trailing slashes',
      input: 'https://docs.google.com/u/0/document/d/doc-123/preview/',
      expected: {
        normalizedUrl: 'https://docs.google.com/document/d/doc-123/preview',
        fileType: 'google-docs',
        fileId: 'doc-123',
        isWorkspaceUrl: true,
        isSupported: true,
      },
    },
    {
      name: 'parses a Sheets URL with gid from the hash',
      input:
        'https://docs.google.com/spreadsheets/d/sheet-123/edit?resourcekey=sheet-key-1#gid=456&range=A1',
      expected: {
        normalizedUrl:
          'https://docs.google.com/spreadsheets/d/sheet-123/edit?resourcekey=sheet-key-1#gid=456',
        fileType: 'google-sheets',
        urlKind: 'google-sheets',
        fileId: 'sheet-123',
        resourceKey: 'sheet-key-1',
        internalItemId: '456',
        internalItemKind: 'sheet',
        isWorkspaceUrl: true,
        isSupported: true,
      },
    },
    {
      name: 'falls back to search gid when the hash is absent',
      input:
        'https://docs.google.com/spreadsheets/d/sheet-123/view?gid=789&utm_source=test',
      expected: {
        normalizedUrl:
          'https://docs.google.com/spreadsheets/d/sheet-123/view#gid=789',
        fileType: 'google-sheets',
        fileId: 'sheet-123',
        internalItemId: '789',
        internalItemKind: 'sheet',
        isWorkspaceUrl: true,
        isSupported: true,
      },
    },
    {
      name: 'parses a Slides page object identifier',
      input:
        'https://docs.google.com/presentation/d/slide-123/edit?resourcekey=slide-key-1#slide=id.p987',
      expected: {
        normalizedUrl:
          'https://docs.google.com/presentation/d/slide-123/edit?resourcekey=slide-key-1#slide=id.p987',
        fileType: 'google-slides',
        urlKind: 'google-slides',
        fileId: 'slide-123',
        resourceKey: 'slide-key-1',
        internalItemId: 'p987',
        internalItemKind: 'slide',
        isWorkspaceUrl: true,
        isSupported: true,
      },
    },
    {
      name: 'parses Google Slides preview URLs without a slide hash',
      input: 'https://docs.google.com/presentation/d/slide-123/preview',
      expected: {
        normalizedUrl:
          'https://docs.google.com/presentation/d/slide-123/preview',
        fileType: 'google-slides',
        fileId: 'slide-123',
        isWorkspaceUrl: true,
        isSupported: true,
      },
    },
    {
      name: 'parses editable Google Forms URLs',
      input: 'https://docs.google.com/forms/d/form-123/edit',
      expected: {
        normalizedUrl: 'https://docs.google.com/forms/d/form-123/edit',
        fileType: 'google-forms',
        urlKind: 'google-forms',
        fileId: 'form-123',
        isWorkspaceUrl: true,
        isSupported: true,
      },
    },
    {
      name: 'parses published Google Forms URLs separately',
      input:
        'https://docs.google.com/forms/d/e/pub-123/viewform?usp=pp_url&entry.1=a',
      expected: {
        normalizedUrl: 'https://docs.google.com/forms/d/e/pub-123/viewform',
        fileType: 'google-forms',
        urlKind: 'google-form-published',
        publishedFormId: 'pub-123',
        fileId: undefined,
        isWorkspaceUrl: true,
        isSupported: true,
      },
    },
    {
      name: 'parses Drive file URLs',
      input: 'https://drive.google.com/file/d/drive-file-123/view?usp=sharing',
      expected: {
        normalizedUrl: 'https://drive.google.com/file/d/drive-file-123/view',
        fileType: 'google-drive',
        urlKind: 'google-drive-file',
        fileId: 'drive-file-123',
        domain: 'drive.google.com',
        isWorkspaceUrl: true,
        isSupported: true,
      },
    },
    {
      name: 'parses Drive folder URLs',
      input: 'https://drive.google.com/drive/folders/folder-123/',
      expected: {
        normalizedUrl: 'https://drive.google.com/drive/folders/folder-123',
        fileType: 'google-drive',
        urlKind: 'google-drive-folder',
        fileId: 'folder-123',
        isWorkspaceUrl: true,
        isSupported: true,
      },
    },
    {
      name: 'parses Drive open URLs with duplicated id parameters',
      input:
        'https://drive.google.com/open?id=open-123&id=ignored&resourcekey=key-1&usp=drive_link',
      expected: {
        normalizedUrl:
          'https://drive.google.com/open?id=open-123&resourcekey=key-1',
        fileType: 'google-drive',
        urlKind: 'google-drive-open',
        fileId: 'open-123',
        resourceKey: 'key-1',
        isWorkspaceUrl: true,
        isSupported: true,
      },
    },
    {
      name: 'marks missing IDs as unsupported without throwing',
      input: 'https://docs.google.com/document/d//edit',
      expected: {
        fileType: 'unsupported',
        urlKind: 'unsupported-workspace-url',
        isWorkspaceUrl: true,
        isSupported: false,
        unsupportedReason: 'missing-file-id',
      },
    },
    {
      name: 'handles invalid URLs safely',
      input: 'not a valid url',
      expected: {
        normalizedUrl: 'not a valid url',
        fileType: 'unsupported',
        urlKind: 'invalid-url',
        domain: '',
        isWorkspaceUrl: false,
        isSupported: false,
        unsupportedReason: 'invalid-url',
      },
    },
    {
      name: 'classifies unsupported browser-internal URLs clearly',
      input: 'chrome://extensions/?id=test',
      expected: {
        normalizedUrl: 'chrome://extensions/?id=test',
        fileType: 'unsupported',
        urlKind: 'browser-internal',
        domain: 'extensions',
        isWorkspaceUrl: false,
        isSupported: false,
        unsupportedReason: 'browser-internal',
      },
    },
    {
      name: 'classifies unsupported workspace domains safely',
      input: 'https://mail.google.com/mail/u/0/#inbox',
      expected: {
        normalizedUrl: 'https://mail.google.com/mail/u/0/#inbox',
        fileType: 'other-url',
        urlKind: 'other-url',
        domain: 'mail.google.com',
        isWorkspaceUrl: false,
        isSupported: true,
      },
    },
    {
      name: 'preserves Unicode for non-workspace URLs',
      input:
        'https://example.com/%C4%91%C6%B0%E1%BB%9Dng-d%E1%BA%ABn?q=xin%20ch%C3%A0o',
      expected: {
        normalizedUrl:
          'https://example.com/%C4%91%C6%B0%E1%BB%9Dng-d%E1%BA%ABn?q=xin%20ch%C3%A0o',
        fileType: 'other-url',
        urlKind: 'other-url',
        domain: 'example.com',
        isWorkspaceUrl: false,
        isSupported: true,
      },
    },
    {
      name: 'treats non-http protocols as unsupported instead of workspace URLs',
      input: 'file:///C:/example/report.csv',
      expected: {
        normalizedUrl: 'file:///C:/example/report.csv',
        fileType: 'unsupported',
        urlKind: 'other-url',
        domain: '',
        isWorkspaceUrl: false,
        isSupported: false,
        unsupportedReason: 'unsupported-protocol',
      },
    },
  ];

  it.each(cases)('$name', ({ input, expected }) => {
    const parsed = parseWorkspaceUrl(input);

    expect(parsed.originalUrl).toBe(input);
    expect(parsed).toMatchObject(expected);
  });
});
