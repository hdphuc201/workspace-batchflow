import { describe, expect, it } from 'vitest';

import {
  deduplicateCollectorTabs,
  filterCollectorTabs,
  normalizeScannedTabs,
  summarizeCollectorTabs,
} from './normalize';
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

describe('normalizeScannedTabs', () => {
  it('parses scanned tabs into collector records without mutating input', () => {
    const input = [
      createTab({
        tabId: 10,
        title: 'Doc tab',
        url: 'https://docs.google.com/document/d/doc-1/edit?tab=tab-1',
      }),
      createTab({
        tabId: 11,
        tabIndex: 1,
        title: 'No URL tab',
      }),
    ];
    const snapshot = structuredClone(input);

    const normalized = normalizeScannedTabs(input);

    expect(normalized).toHaveLength(2);
    expect(normalized[0]).toMatchObject({
      recordId: 'tab:10',
      fileType: 'google-docs',
      fileId: 'doc-1',
      internalItemKind: 'document-tab',
      internalItemId: 'tab-1',
      isWorkspaceUrl: true,
      isSupported: true,
    });
    expect(normalized[1]).toMatchObject({
      recordId: 'tab:11',
      fileType: 'unsupported',
      urlKind: 'missing-url',
      unsupportedReason: 'missing-url',
      isSupported: false,
    });
    expect(input).toEqual(snapshot);
  });
});

describe('deduplicateCollectorTabs', () => {
  const normalized = normalizeScannedTabs([
    createTab({
      tabId: 1,
      browserOrder: 1,
      url: 'https://docs.google.com/document/d/doc-1/edit?tab=tab-a',
    }),
    createTab({
      tabId: 2,
      browserOrder: 2,
      tabIndex: 1,
      url: 'https://docs.google.com/document/d/doc-1/view?tab=tab-b',
    }),
    createTab({
      tabId: 3,
      browserOrder: 3,
      tabIndex: 2,
      url: 'https://docs.google.com/spreadsheets/d/sheet-1/edit#gid=100',
    }),
    createTab({
      tabId: 4,
      browserOrder: 4,
      tabIndex: 3,
      url: 'https://docs.google.com/spreadsheets/d/sheet-1/edit#gid=100',
    }),
    createTab({
      tabId: 5,
      browserOrder: 5,
      tabIndex: 4,
      url: 'https://example.com/a',
    }),
    createTab({
      tabId: 6,
      browserOrder: 6,
      tabIndex: 5,
      url: 'https://example.com/a',
    }),
  ]);

  it('keeps order unchanged when dedupe mode is none', () => {
    const result = deduplicateCollectorTabs(normalized, 'none');

    expect(result.tabs.map((tab) => tab.tabId)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(result.duplicatesRemoved).toBe(0);
  });

  it('deduplicates exact normalized URLs while keeping the first occurrence', () => {
    const result = deduplicateCollectorTabs(normalized, 'exact-url');

    expect(result.tabs.map((tab) => tab.tabId)).toEqual([1, 2, 3, 5]);
    expect(result.duplicatesRemoved).toBe(2);
  });

  it('deduplicates by Workspace file ID and normalized URLs for non-workspace URLs', () => {
    const result = deduplicateCollectorTabs(normalized, 'workspace-file');

    expect(result.tabs.map((tab) => tab.tabId)).toEqual([1, 3, 5]);
    expect(result.duplicatesRemoved).toBe(3);
  });

  it('deduplicates by Workspace file plus internal item', () => {
    const result = deduplicateCollectorTabs(
      normalized,
      'workspace-file-and-internal-item',
    );

    expect(result.tabs.map((tab) => tab.tabId)).toEqual([1, 2, 3, 5]);
    expect(result.duplicatesRemoved).toBe(2);
  });
});

describe('filterCollectorTabs', () => {
  const normalized = normalizeScannedTabs([
    createTab({
      tabId: 10,
      windowId: 1,
      windowIndex: 0,
      tabIndex: 0,
      browserOrder: 1,
      title: 'Important Doc',
      url: 'https://docs.google.com/document/d/doc-1/edit',
      pinned: true,
      groupId: 7,
    }),
    createTab({
      tabId: 11,
      windowId: 2,
      windowIndex: 1,
      tabIndex: 0,
      browserOrder: 2,
      title: 'Quarterly Sheet',
      url: 'https://docs.google.com/spreadsheets/d/sheet-1/edit#gid=1',
      groupId: 8,
    }),
    createTab({
      tabId: 12,
      windowId: 2,
      windowIndex: 1,
      tabIndex: 1,
      browserOrder: 3,
      title: 'Blog',
      url: 'https://example.com/blog',
    }),
    createTab({
      tabId: 13,
      windowId: 3,
      windowIndex: 2,
      tabIndex: 0,
      browserOrder: 4,
      title: 'No URL',
    }),
  ]);

  it('filters by file type, window, group, search term, pinned state, and unsupported inclusion', () => {
    expect(
      filterCollectorTabs(normalized, {
        fileTypes: ['google-docs'],
        includePinned: true,
        includeUnpinned: false,
      }).map((tab) => tab.tabId),
    ).toEqual([10]);

    expect(
      filterCollectorTabs(normalized, {
        windowIds: [2],
      }).map((tab) => tab.tabId),
    ).toEqual([11, 12]);

    expect(
      filterCollectorTabs(normalized, {
        groupIds: [8],
      }).map((tab) => tab.tabId),
    ).toEqual([11]);

    expect(
      filterCollectorTabs(normalized, {
        searchTerm: 'quarterly',
      }).map((tab) => tab.tabId),
    ).toEqual([11]);

    expect(
      filterCollectorTabs(normalized, {
        includePinned: false,
        includeUnpinned: true,
      }).map((tab) => tab.tabId),
    ).toEqual([11, 12, 13]);

    expect(
      filterCollectorTabs(normalized, {
        includeUnsupported: false,
      }).map((tab) => tab.tabId),
    ).toEqual([10, 11, 12]);
  });
});

describe('summarizeCollectorTabs', () => {
  it('reports totals, selected count, duplicates removed, and unsupported count', () => {
    const normalized = normalizeScannedTabs([
      createTab({
        tabId: 1,
        url: 'https://docs.google.com/presentation/d/slide-1/edit#slide=id.p1',
      }),
      createTab({
        tabId: 2,
        tabIndex: 1,
        url: 'https://example.com',
      }),
      createTab({
        tabId: 3,
        tabIndex: 2,
      }),
    ]);

    const stats = summarizeCollectorTabs(normalized, {
      duplicatesRemoved: 2,
      selectedRecordIds: ['tab:1', 'tab:3'],
    });

    expect(stats).toEqual({
      total: 3,
      selected: 2,
      duplicatesRemoved: 2,
      unsupported: 1,
    });
  });
});
