import { z } from 'zod';

export const TAB_SCAN_SCOPES = [
  'all-windows',
  'current-group',
  'current-window',
  'tab-ids',
] as const;

export const tabScanScopeSchema = z.discriminatedUnion('scope', [
  z.object({ scope: z.literal('current-window') }).strict(),
  z.object({ scope: z.literal('all-windows') }).strict(),
  z.object({ scope: z.literal('current-group') }).strict(),
  z
    .object({
      scope: z.literal('tab-ids'),
      tabIds: z.array(z.number().int().nonnegative()).min(1),
    })
    .strict(),
]);

export const scannedBrowserTabSchema = z
  .object({
    tabId: z.number().int().nonnegative(),
    windowId: z.number().int().nonnegative(),
    windowIndex: z.number().int().nonnegative(),
    tabIndex: z.number().int().nonnegative(),
    browserOrder: z.number().int().positive(),
    title: z.string(),
    url: z.string().optional(),
    pendingUrl: z.string().optional(),
    favIconUrl: z.string().optional(),
    groupId: z.number().int().nonnegative().nullable(),
    pinned: z.boolean(),
    active: z.boolean(),
    highlighted: z.boolean(),
    status: z.enum(['complete', 'loading', 'unloaded', 'unknown']),
    isChromeInternal: z.boolean(),
    isExtensionPage: z.boolean(),
  })
  .strict();

export const tabScanMetadataSchema = z
  .object({
    currentWindowId: z.number().int().nonnegative().nullable(),
    activeTabId: z.number().int().nonnegative().nullable(),
    currentGroupId: z.number().int().nonnegative().nullable(),
    windowCount: z.number().int().nonnegative(),
    unsupportedWindowIds: z.array(z.number().int().nonnegative()),
  })
  .strict();

export const tabScanResultSchema = z
  .object({
    scope: tabScanScopeSchema,
    scannedAt: z.string().min(1),
    tabs: z.array(scannedBrowserTabSchema),
    metadata: tabScanMetadataSchema,
  })
  .strict();

export type TabScanScope = z.infer<typeof tabScanScopeSchema>;
export type ScannedBrowserTab = z.infer<typeof scannedBrowserTabSchema>;
export type TabScanResult = z.infer<typeof tabScanResultSchema>;

export type RawBrowserTab = {
  id?: number;
  windowId?: number;
  index?: number;
  groupId?: number;
  title?: string;
  url?: string;
  pendingUrl?: string;
  favIconUrl?: string;
  pinned?: boolean;
  active?: boolean;
  highlighted?: boolean;
  status?: string;
};

export type RawBrowserWindow = {
  id?: number;
  type?: string;
  tabs?: RawBrowserTab[];
};

export type BrowserTabsApi = {
  query: (queryInfo: Record<string, unknown>) => Promise<RawBrowserTab[]>;
  get?: (tabId: number) => Promise<RawBrowserTab>;
};

export type BrowserWindowsApi = {
  getAll: (options: { populate?: boolean }) => Promise<RawBrowserWindow[]>;
};

export type RuntimeErrorState = {
  lastError?: { message?: string } | null;
};

type TabScannerDependencies = {
  runtime?: RuntimeErrorState;
  tabs: BrowserTabsApi;
  windows: BrowserWindowsApi;
  now?: () => string;
};

type TabSortRecord = {
  tab: RawBrowserTab;
  windowId: number;
  windowIndex: number;
};

export class TabScanError extends Error {
  code:
    | 'INVALID_TAB_DATA'
    | 'TAB_QUERY_FAILED'
    | 'TAB_UNAVAILABLE'
    | 'WINDOW_QUERY_FAILED';

  constructor(
    code:
      | 'INVALID_TAB_DATA'
      | 'TAB_QUERY_FAILED'
      | 'TAB_UNAVAILABLE'
      | 'WINDOW_QUERY_FAILED',
    message: string,
  ) {
    super(message);
    this.name = 'TabScanError';
    this.code = code;
  }
}

function getApiErrorMessage(
  runtime: RuntimeErrorState | undefined,
  fallbackMessage: string,
  error: unknown,
) {
  if (runtime?.lastError?.message) {
    return runtime.lastError.message;
  }

  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }

  return fallbackMessage;
}

async function safeCall<T>(
  runtime: RuntimeErrorState | undefined,
  errorCode: TabScanError['code'],
  fallbackMessage: string,
  operation: () => Promise<T>,
) {
  try {
    const result = await operation();

    if (runtime?.lastError?.message) {
      throw new TabScanError(errorCode, runtime.lastError.message);
    }

    return result;
  } catch (error) {
    throw new TabScanError(
      errorCode,
      getApiErrorMessage(runtime, fallbackMessage, error),
    );
  }
}

function normalizeTab(
  record: TabSortRecord,
  browserOrder: number,
): ScannedBrowserTab {
  if (
    typeof record.tab.id !== 'number' ||
    typeof record.tab.windowId !== 'number' ||
    typeof record.tab.index !== 'number'
  ) {
    throw new TabScanError(
      'INVALID_TAB_DATA',
      'Browser tab data is missing required identifiers.',
    );
  }

  const url = record.tab.url?.trim() || undefined;
  const pendingUrl = record.tab.pendingUrl?.trim() || undefined;

  return {
    tabId: record.tab.id,
    windowId: record.tab.windowId,
    windowIndex: record.windowIndex,
    tabIndex: record.tab.index,
    browserOrder,
    title: record.tab.title ?? '',
    url,
    pendingUrl,
    favIconUrl: record.tab.favIconUrl?.trim() || undefined,
    groupId:
      typeof record.tab.groupId === 'number' && record.tab.groupId >= 0
        ? record.tab.groupId
        : null,
    pinned: record.tab.pinned ?? false,
    active: record.tab.active ?? false,
    highlighted: record.tab.highlighted ?? false,
    status:
      record.tab.status === 'complete' ||
      record.tab.status === 'loading' ||
      record.tab.status === 'unloaded'
        ? record.tab.status
        : 'unknown',
    isChromeInternal:
      (url ?? pendingUrl)?.startsWith('chrome://') ||
      (url ?? pendingUrl)?.startsWith('edge://') ||
      false,
    isExtensionPage:
      (url ?? pendingUrl)?.startsWith('chrome-extension://') || false,
  };
}

function sortTabs(records: TabSortRecord[]) {
  return [...records].sort((left, right) => {
    if (left.windowIndex !== right.windowIndex) {
      return left.windowIndex - right.windowIndex;
    }

    return (left.tab.index ?? 0) - (right.tab.index ?? 0);
  });
}

function assignWindowIndexes(windowIds: number[]) {
  return new Map(
    [...new Set(windowIds)]
      .sort((left, right) => left - right)
      .map((windowId, index) => [windowId, index]),
  );
}

function recordsFromTabs(tabs: RawBrowserTab[]) {
  const windowIds = tabs
    .map((tab) => tab.windowId)
    .filter((windowId): windowId is number => typeof windowId === 'number');
  const windowIndexes = assignWindowIndexes(windowIds);

  return tabs.map((tab) => {
    if (typeof tab.windowId !== 'number') {
      throw new TabScanError(
        'INVALID_TAB_DATA',
        'Browser tab data is missing a window ID.',
      );
    }

    return {
      tab,
      windowId: tab.windowId,
      windowIndex: windowIndexes.get(tab.windowId) ?? 0,
    };
  });
}

function createResult(
  scope: TabScanScope,
  tabs: ScannedBrowserTab[],
  metadata: TabScanResult['metadata'],
  now: () => string,
): TabScanResult {
  return tabScanResultSchema.parse({
    scope,
    scannedAt: now(),
    tabs,
    metadata,
  });
}

export function createTabScanner(dependencies: TabScannerDependencies) {
  const now = dependencies.now ?? (() => new Date().toISOString());

  return {
    async scanTabs(scope: TabScanScope): Promise<TabScanResult> {
      if (scope.scope === 'all-windows') {
        const rawWindows = await safeCall(
          dependencies.runtime,
          'WINDOW_QUERY_FAILED',
          'Failed to read browser windows.',
          () => dependencies.windows.getAll({ populate: true }),
        );

        const unsupportedWindowIds = rawWindows
          .filter((window) => window.type && window.type !== 'normal')
          .map((window) => window.id)
          .filter(
            (windowId): windowId is number => typeof windowId === 'number',
          )
          .sort((left, right) => left - right);

        const normalWindows = rawWindows
          .filter((window) => window.type === 'normal' || !window.type)
          .sort((left, right) => (left.id ?? 0) - (right.id ?? 0));
        const records = sortTabs(
          normalWindows.flatMap((window, windowIndex) =>
            (window.tabs ?? []).map((tab) => ({
              tab,
              windowId: window.id ?? 0,
              windowIndex,
            })),
          ),
        );

        return createResult(
          scope,
          records.map((record, index) => normalizeTab(record, index + 1)),
          {
            currentWindowId: null,
            activeTabId: null,
            currentGroupId: null,
            windowCount: normalWindows.length,
            unsupportedWindowIds,
          },
          now,
        );
      }

      if (scope.scope === 'current-window' || scope.scope === 'current-group') {
        const rawTabs = await safeCall(
          dependencies.runtime,
          'TAB_QUERY_FAILED',
          'Failed to query browser tabs.',
          () => dependencies.tabs.query({ currentWindow: true }),
        );
        const records = sortTabs(recordsFromTabs(rawTabs));
        const activeTab =
          records.find((record) => record.tab.active) ?? records[0] ?? null;
        const activeGroupId =
          typeof activeTab?.tab.groupId === 'number' &&
          activeTab.tab.groupId >= 0
            ? activeTab.tab.groupId
            : null;
        const filteredRecords =
          scope.scope === 'current-group' && activeGroupId !== null
            ? records.filter((record) => record.tab.groupId === activeGroupId)
            : scope.scope === 'current-group'
              ? []
              : records;

        return createResult(
          scope,
          filteredRecords.map((record, index) =>
            normalizeTab(record, index + 1),
          ),
          {
            currentWindowId: activeTab?.windowId ?? null,
            activeTabId:
              typeof activeTab?.tab.id === 'number' ? activeTab.tab.id : null,
            currentGroupId:
              scope.scope === 'current-group' ? activeGroupId : null,
            windowCount: records.length > 0 ? 1 : 0,
            unsupportedWindowIds: [],
          },
          now,
        );
      }

      const rawTabs = await Promise.all(
        scope.tabIds.map(async (tabId) => {
          if (!dependencies.tabs.get) {
            throw new TabScanError(
              'TAB_UNAVAILABLE',
              'The browser tabs API does not support direct tab lookup.',
            );
          }

          return safeCall(
            dependencies.runtime,
            'TAB_UNAVAILABLE',
            `Failed to read browser tab ${tabId}.`,
            () => dependencies.tabs.get!(tabId),
          );
        }),
      );
      const records = sortTabs(recordsFromTabs(rawTabs));

      return createResult(
        scope,
        records.map((record, index) => normalizeTab(record, index + 1)),
        {
          currentWindowId: null,
          activeTabId: null,
          currentGroupId: null,
          windowCount: new Set(records.map((record) => record.windowId)).size,
          unsupportedWindowIds: [],
        },
        now,
      );
    },
  };
}
