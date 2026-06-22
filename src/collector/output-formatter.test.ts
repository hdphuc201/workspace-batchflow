import { describe, expect, it } from 'vitest';

import { normalizeScannedTabs } from './normalize';
import { formatCollectorOutput } from './output-formatter';
import type { ScannedBrowserTab } from './tab-scan';

function createTab(overrides: Partial<ScannedBrowserTab>): ScannedBrowserTab {
  return {
    tabId: 1,
    windowId: 1,
    windowIndex: 0,
    tabIndex: 0,
    browserOrder: 1,
    title: 'Tab title',
    groupId: null,
    pinned: false,
    active: false,
    highlighted: false,
    status: 'complete',
    isChromeInternal: false,
    isExtensionPage: false,
    ...overrides,
  };
}

const records = normalizeScannedTabs([
  createTab({
    tabId: 1,
    title: 'Budget | Q2',
    url: 'https://docs.google.com/spreadsheets/d/sheet-1/edit#gid=99',
  }),
  createTab({
    tabId: 2,
    tabIndex: 1,
    browserOrder: 2,
    title: '=Injected title',
    url: 'https://example.com/page?x=1,2',
    groupId: 5,
  }),
  createTab({
    tabId: 3,
    tabIndex: 2,
    browserOrder: 3,
    title: '',
    url: 'https://example.com/<unsafe>',
  }),
]);

describe('formatCollectorOutput', () => {
  it('formats url-only output deterministically', () => {
    const result = formatCollectorOutput(records, { format: 'url-only' });

    expect(result.output).toBe(
      [
        'https://docs.google.com/spreadsheets/d/sheet-1/edit#gid=99',
        'https://example.com/page?x=1,2',
        'https://example.com/<unsafe>',
      ].join('\n'),
    );
  });

  it('formats title-only output with an untitled fallback', () => {
    const result = formatCollectorOutput(records, { format: 'title-only' });

    expect(result.output).toBe(
      ['Budget | Q2', '=Injected title', '(Untitled tab)'].join('\n'),
    );
  });

  it('formats title and url blocks', () => {
    const result = formatCollectorOutput(records, { format: 'title-url' });

    expect(result.output).toContain('Budget | Q2\nhttps://docs.google.com/');
    expect(result.output).toContain(
      '(Untitled tab)\nhttps://example.com/<unsafe>',
    );
  });

  it('escapes markdown list and table output safely', () => {
    const listResult = formatCollectorOutput(records, {
      format: 'markdown-list',
    });
    const tableResult = formatCollectorOutput(records, {
      format: 'markdown-table',
    });

    expect(listResult.output).toContain(
      '- [Budget \\| Q2](https://docs\\.google\\.com/spreadsheets/d/sheet\\-1/edit\\#gid=99)',
    );
    expect(tableResult.output).toContain('| # | Title | URL | File type |');
    expect(tableResult.output).toContain('Budget \\| Q2');
  });

  it('formats csv output with quoting and injection protection', () => {
    const result = formatCollectorOutput(records, { format: 'csv' });

    expect(result.output).toContain('"Budget | Q2"');
    expect(result.output).toContain('"\'=Injected title"');
    expect(result.output).toContain('"https://example.com/page?x=1,2"');
  });

  it('formats valid json output', () => {
    const result = formatCollectorOutput(records, { format: 'json' });
    const parsed = JSON.parse(result.output) as Array<Record<string, unknown>>;

    expect(parsed).toHaveLength(3);
    expect(parsed[0]).toMatchObject({
      title: 'Budget | Q2',
      fileType: 'google-sheets',
    });
  });

  it('escapes dynamic html content', () => {
    const result = formatCollectorOutput(records, { format: 'html-anchors' });

    expect(result.output).toContain('&lt;unsafe&gt;');
    expect(result.output).toContain('<ul>');
  });

  it('formats custom templates and warns about unknown tokens', () => {
    const result = formatCollectorOutput(records, {
      format: 'custom-template',
      customTemplate: '{index}. {title} | {fileType} | {unknown}',
      newline: 'crlf',
    });

    expect(result.output).toContain(
      '1. Budget | Q2 | google-sheets | {unknown}',
    );
    expect(result.output).toContain('\r\n2. =Injected title');
    expect(result.warnings).toEqual(['Unknown template token: {unknown}']);
  });

  it('returns an empty result for empty selections', () => {
    const result = formatCollectorOutput([], { format: 'url-only' });

    expect(result).toEqual({
      output: '',
      warnings: [],
      characterCount: 0,
      itemCount: 0,
    });
  });
});
