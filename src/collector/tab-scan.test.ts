import { describe, expect, it } from 'vitest';

import { createTabScanner } from './tab-scan';

function createRuntimeState(message?: string) {
  return {
    lastError: message ? { message } : null,
  };
}

describe('createTabScanner', () => {
  it('scans the current window in deterministic tab order', async () => {
    const scanner = createTabScanner({
      runtime: createRuntimeState(),
      tabs: {
        query: async () => [
          {
            id: 2,
            windowId: 10,
            index: 2,
            title: 'Third',
            url: 'https://example.com/third',
          },
          {
            id: 1,
            windowId: 10,
            index: 0,
            title: 'First',
            url: 'https://example.com/first',
            active: true,
          },
          {
            id: 3,
            windowId: 10,
            index: 1,
            title: 'Second',
            url: 'https://example.com/second',
          },
        ],
      },
      windows: {
        getAll: async () => [],
      },
      now: () => '2026-06-22T21:00:00.000Z',
    });

    const result = await scanner.scanTabs({ scope: 'current-window' });

    expect(result.tabs.map((tab) => tab.tabId)).toEqual([1, 3, 2]);
    expect(result.tabs.map((tab) => tab.browserOrder)).toEqual([1, 2, 3]);
    expect(result.metadata).toEqual({
      currentWindowId: 10,
      activeTabId: 1,
      currentGroupId: null,
      windowCount: 1,
      unsupportedWindowIds: [],
    });
  });

  it('scans all normal windows and excludes unsupported window types', async () => {
    const scanner = createTabScanner({
      runtime: createRuntimeState(),
      tabs: {
        query: async () => [],
      },
      windows: {
        getAll: async () => [
          {
            id: 30,
            type: 'popup',
            tabs: [
              {
                id: 99,
                windowId: 30,
                index: 0,
                title: 'Popup tab',
              },
            ],
          },
          {
            id: 20,
            type: 'normal',
            tabs: [
              {
                id: 2,
                windowId: 20,
                index: 1,
                title: 'Window 20 second',
              },
              {
                id: 1,
                windowId: 20,
                index: 0,
                title: 'Window 20 first',
              },
            ],
          },
          {
            id: 10,
            type: 'normal',
            tabs: [
              {
                id: 3,
                windowId: 10,
                index: 0,
                title: 'Window 10 first',
              },
            ],
          },
        ],
      },
      now: () => '2026-06-22T21:00:00.000Z',
    });

    const result = await scanner.scanTabs({ scope: 'all-windows' });

    expect(result.tabs.map((tab) => [tab.windowId, tab.tabId])).toEqual([
      [10, 3],
      [20, 1],
      [20, 2],
    ]);
    expect(result.tabs.map((tab) => tab.windowIndex)).toEqual([0, 1, 1]);
    expect(result.metadata).toEqual({
      currentWindowId: null,
      activeTabId: null,
      currentGroupId: null,
      windowCount: 2,
      unsupportedWindowIds: [30],
    });
  });

  it('returns grouped tabs for the current active tab group', async () => {
    const scanner = createTabScanner({
      runtime: createRuntimeState(),
      tabs: {
        query: async () => [
          {
            id: 10,
            windowId: 4,
            index: 0,
            title: 'Ungrouped',
            groupId: -1,
          },
          {
            id: 11,
            windowId: 4,
            index: 1,
            title: 'Grouped first',
            groupId: 8,
            active: true,
          },
          {
            id: 12,
            windowId: 4,
            index: 2,
            title: 'Grouped second',
            groupId: 8,
          },
        ],
      },
      windows: {
        getAll: async () => [],
      },
      now: () => '2026-06-22T21:00:00.000Z',
    });

    const result = await scanner.scanTabs({ scope: 'current-group' });

    expect(result.tabs.map((tab) => tab.tabId)).toEqual([11, 12]);
    expect(result.metadata.currentGroupId).toBe(8);
  });

  it('returns an empty current-group result when the active tab is ungrouped', async () => {
    const scanner = createTabScanner({
      runtime: createRuntimeState(),
      tabs: {
        query: async () => [
          {
            id: 11,
            windowId: 4,
            index: 0,
            title: 'Ungrouped active tab',
            groupId: -1,
            active: true,
          },
        ],
      },
      windows: {
        getAll: async () => [],
      },
      now: () => '2026-06-22T21:00:00.000Z',
    });

    const result = await scanner.scanTabs({ scope: 'current-group' });

    expect(result.tabs).toEqual([]);
    expect(result.metadata.currentGroupId).toBeNull();
  });

  it('preserves tabs without URLs and reports pinned and extension/internal flags', async () => {
    const scanner = createTabScanner({
      runtime: createRuntimeState(),
      tabs: {
        query: async () => [
          {
            id: 1,
            windowId: 5,
            index: 0,
            title: 'Pinned internal',
            pendingUrl: 'chrome://settings',
            pinned: true,
          },
          {
            id: 2,
            windowId: 5,
            index: 1,
            title: 'Extension page',
            url: 'chrome-extension://abc123/sidepanel.html',
          },
          {
            id: 3,
            windowId: 5,
            index: 2,
            title: 'No URL yet',
          },
        ],
      },
      windows: {
        getAll: async () => [],
      },
      now: () => '2026-06-22T21:00:00.000Z',
    });

    const result = await scanner.scanTabs({ scope: 'current-window' });

    expect(result.tabs[0]).toMatchObject({
      tabId: 1,
      pinned: true,
      url: undefined,
      pendingUrl: 'chrome://settings',
      isChromeInternal: true,
      isExtensionPage: false,
    });
    expect(result.tabs[1]).toMatchObject({
      tabId: 2,
      isChromeInternal: false,
      isExtensionPage: true,
    });
    expect(result.tabs[2]).toMatchObject({
      tabId: 3,
      url: undefined,
      pendingUrl: undefined,
    });
  });

  it('supports explicit tab ID scans and normalizes the result order by browser position', async () => {
    const scanner = createTabScanner({
      runtime: createRuntimeState(),
      tabs: {
        query: async () => [],
        get: async (tabId) =>
          ({
            91: {
              id: 91,
              windowId: 8,
              index: 4,
              title: 'Window 8 fourth',
            },
            90: {
              id: 90,
              windowId: 7,
              index: 2,
              title: 'Window 7 second',
            },
          })[tabId]!,
      },
      windows: {
        getAll: async () => [],
      },
      now: () => '2026-06-22T21:00:00.000Z',
    });

    const result = await scanner.scanTabs({
      scope: 'tab-ids',
      tabIds: [91, 90],
    });

    expect(result.tabs.map((tab) => tab.tabId)).toEqual([90, 91]);
    expect(result.metadata.windowCount).toBe(2);
  });

  it('maps tabs.query failures to a stable scanner error', async () => {
    const scanner = createTabScanner({
      runtime: createRuntimeState(),
      tabs: {
        query: async () => {
          throw new Error('query failed');
        },
      },
      windows: {
        getAll: async () => [],
      },
    });

    await expect(scanner.scanTabs({ scope: 'current-window' })).rejects.toEqual(
      expect.objectContaining({
        name: 'TabScanError',
        code: 'TAB_QUERY_FAILED',
        message: 'query failed',
      }),
    );
  });

  it('prefers runtime.lastError when the browser API reports one', async () => {
    const scanner = createTabScanner({
      runtime: createRuntimeState('Tabs permission denied'),
      tabs: {
        query: async () => [],
      },
      windows: {
        getAll: async () => [],
      },
    });

    await expect(scanner.scanTabs({ scope: 'current-window' })).rejects.toEqual(
      expect.objectContaining({
        code: 'TAB_QUERY_FAILED',
        message: 'Tabs permission denied',
      }),
    );
  });

  it('returns empty results without crashing when there are no tabs', async () => {
    const scanner = createTabScanner({
      runtime: createRuntimeState(),
      tabs: {
        query: async () => [],
      },
      windows: {
        getAll: async () => [],
      },
      now: () => '2026-06-22T21:00:00.000Z',
    });

    const result = await scanner.scanTabs({ scope: 'current-window' });

    expect(result.tabs).toEqual([]);
    expect(result.metadata.windowCount).toBe(0);
  });

  it('rejects malformed tab data instead of returning an invalid response', async () => {
    const scanner = createTabScanner({
      runtime: createRuntimeState(),
      tabs: {
        query: async () => [
          {
            id: 1,
            windowId: 2,
            title: 'Missing index',
          },
        ],
      },
      windows: {
        getAll: async () => [],
      },
    });

    await expect(scanner.scanTabs({ scope: 'current-window' })).rejects.toEqual(
      expect.objectContaining({
        code: 'INVALID_TAB_DATA',
      }),
    );
  });
});
