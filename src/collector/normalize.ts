import {
  parseWorkspaceUrl,
  type ParsedWorkspaceUrl,
  type WorkspaceFileType,
  type WorkspaceInternalItemKind,
  type WorkspaceUnsupportedReason,
  type WorkspaceUrlKind,
} from './url-parser';
import type { ScannedBrowserTab } from './tab-scan';

export const COLLECTOR_DEDUPE_MODES = [
  'none',
  'exact-url',
  'workspace-file',
  'workspace-file-and-internal-item',
] as const;

export const COLLECTOR_FILTER_FILE_TYPES = [
  'google-docs',
  'google-sheets',
  'google-slides',
  'google-forms',
  'google-drive',
  'other-url',
] as const;

export type CollectorDedupeMode = (typeof COLLECTOR_DEDUPE_MODES)[number];
export type CollectorFilterFileType =
  (typeof COLLECTOR_FILTER_FILE_TYPES)[number];
export type CollectorUnsupportedReason =
  | WorkspaceUnsupportedReason
  | 'missing-url';
export type CollectorUrlKind = WorkspaceUrlKind | 'missing-url';

export type CollectorTabRecord = ScannedBrowserTab & {
  recordId: string;
  sourceUrl?: string;
  normalizedUrl: string;
  domain: string;
  fileType: WorkspaceFileType;
  urlKind: CollectorUrlKind;
  fileId?: string;
  resourceKey?: string;
  publishedFormId?: string;
  internalItemId?: string;
  internalItemKind?: WorkspaceInternalItemKind;
  isWorkspaceUrl: boolean;
  isSupported: boolean;
  unsupportedReason?: CollectorUnsupportedReason;
  parsedUrl?: ParsedWorkspaceUrl;
};

export type CollectorFilter = {
  searchTerm?: string;
  fileTypes?: CollectorFilterFileType[];
  windowIds?: number[];
  groupIds?: number[];
  includePinned?: boolean;
  includeUnpinned?: boolean;
  includeUnsupported?: boolean;
};

export type CollectorDedupeResult = {
  tabs: CollectorTabRecord[];
  duplicatesRemoved: number;
};

export type CollectorStats = {
  total: number;
  selected: number;
  duplicatesRemoved: number;
  unsupported: number;
};

function createMissingUrlRecord(tab: ScannedBrowserTab): CollectorTabRecord {
  return {
    ...tab,
    recordId: `tab:${tab.tabId}`,
    normalizedUrl: '',
    domain: '',
    fileType: 'unsupported',
    urlKind: 'missing-url',
    isWorkspaceUrl: false,
    isSupported: false,
    unsupportedReason: 'missing-url',
  };
}

function getWorkspaceEntityKey(tab: CollectorTabRecord) {
  if (
    !tab.isWorkspaceUrl ||
    tab.fileType === 'unsupported' ||
    tab.fileType === 'other-url'
  ) {
    return undefined;
  }

  if (tab.fileId) {
    return `${tab.fileType}:${tab.fileId}`;
  }

  if (tab.publishedFormId) {
    return `${tab.fileType}:published:${tab.publishedFormId}`;
  }

  return undefined;
}

function getDedupeKey(
  tab: CollectorTabRecord,
  mode: CollectorDedupeMode,
): string | undefined {
  if (mode === 'none') {
    return undefined;
  }

  if (mode === 'exact-url') {
    return tab.normalizedUrl || undefined;
  }

  const workspaceEntityKey = getWorkspaceEntityKey(tab);

  if (workspaceEntityKey) {
    if (mode === 'workspace-file') {
      return workspaceEntityKey;
    }

    return `${workspaceEntityKey}|${
      tab.internalItemKind && tab.internalItemId
        ? `${tab.internalItemKind}:${tab.internalItemId}`
        : 'none'
    }`;
  }

  return tab.normalizedUrl || undefined;
}

function normalizeSearchText(value: string | undefined) {
  return value?.trim().toLocaleLowerCase() ?? '';
}

export function normalizeScannedTabs(
  tabs: readonly ScannedBrowserTab[],
): CollectorTabRecord[] {
  return tabs.map((tab) => {
    const sourceUrl = tab.url ?? tab.pendingUrl;

    if (!sourceUrl) {
      return createMissingUrlRecord(tab);
    }

    const parsedUrl = parseWorkspaceUrl(sourceUrl);

    return {
      ...tab,
      recordId: `tab:${tab.tabId}`,
      sourceUrl,
      normalizedUrl: parsedUrl.normalizedUrl,
      domain: parsedUrl.domain,
      fileType: parsedUrl.fileType,
      urlKind: parsedUrl.urlKind,
      fileId: parsedUrl.fileId,
      resourceKey: parsedUrl.resourceKey,
      publishedFormId: parsedUrl.publishedFormId,
      internalItemId: parsedUrl.internalItemId,
      internalItemKind: parsedUrl.internalItemKind,
      isWorkspaceUrl: parsedUrl.isWorkspaceUrl,
      isSupported: parsedUrl.isSupported,
      unsupportedReason: parsedUrl.unsupportedReason,
      parsedUrl,
    };
  });
}

export function deduplicateCollectorTabs(
  tabs: readonly CollectorTabRecord[],
  mode: CollectorDedupeMode,
): CollectorDedupeResult {
  if (mode === 'none') {
    return {
      tabs: [...tabs],
      duplicatesRemoved: 0,
    };
  }

  const seenKeys = new Set<string>();
  const uniqueTabs: CollectorTabRecord[] = [];
  const uniqueTabIndexes = new Map<string, number>();
  let duplicatesRemoved = 0;

  for (const tab of tabs) {
    const key = getDedupeKey(tab, mode);

    if (!key) {
      uniqueTabs.push(tab);
      continue;
    }

    if (seenKeys.has(key)) {
      const existingIndex = uniqueTabIndexes.get(key);
      if (existingIndex != null) {
        const existing = uniqueTabs[existingIndex];
        if (!existing.resourceKey && tab.resourceKey) {
          uniqueTabs[existingIndex] = {
            ...existing,
            normalizedUrl: tab.normalizedUrl,
            resourceKey: tab.resourceKey,
            parsedUrl: tab.parsedUrl ?? existing.parsedUrl,
            sourceUrl: tab.sourceUrl ?? existing.sourceUrl,
          };
        }
      }
      duplicatesRemoved += 1;
      continue;
    }

    seenKeys.add(key);
    uniqueTabIndexes.set(key, uniqueTabs.length);
    uniqueTabs.push(tab);
  }

  return {
    tabs: uniqueTabs,
    duplicatesRemoved,
  };
}

export function filterCollectorTabs(
  tabs: readonly CollectorTabRecord[],
  filter: CollectorFilter = {},
): CollectorTabRecord[] {
  const searchTerm = normalizeSearchText(filter.searchTerm);
  const allowedFileTypes = filter.fileTypes ? new Set(filter.fileTypes) : null;
  const allowedWindowIds = filter.windowIds ? new Set(filter.windowIds) : null;
  const allowedGroupIds = filter.groupIds ? new Set(filter.groupIds) : null;
  const includePinned = filter.includePinned ?? true;
  const includeUnpinned = filter.includeUnpinned ?? true;
  const includeUnsupported = filter.includeUnsupported ?? true;

  return tabs.filter((tab) => {
    if ((tab.pinned && !includePinned) || (!tab.pinned && !includeUnpinned)) {
      return false;
    }

    if (!includeUnsupported && !tab.isSupported) {
      return false;
    }

    if (
      allowedFileTypes &&
      !allowedFileTypes.has(tab.fileType as CollectorFilterFileType)
    ) {
      return false;
    }

    if (allowedWindowIds && !allowedWindowIds.has(tab.windowId)) {
      return false;
    }

    if (allowedGroupIds) {
      if (tab.groupId === null || !allowedGroupIds.has(tab.groupId)) {
        return false;
      }
    }

    if (!searchTerm) {
      return true;
    }

    const searchHaystack = [tab.title, tab.sourceUrl, tab.normalizedUrl]
      .map((value) => normalizeSearchText(value))
      .join(' ');

    return searchHaystack.includes(searchTerm);
  });
}

export function summarizeCollectorTabs(
  tabs: readonly CollectorTabRecord[],
  options: {
    duplicatesRemoved?: number;
    selectedRecordIds?: Iterable<string>;
  } = {},
): CollectorStats {
  const selectedRecordIds = options.selectedRecordIds
    ? new Set(options.selectedRecordIds)
    : null;

  return {
    total: tabs.length,
    selected: selectedRecordIds
      ? tabs.filter((tab) => selectedRecordIds.has(tab.recordId)).length
      : 0,
    duplicatesRemoved: options.duplicatesRemoved ?? 0,
    unsupported: tabs.filter((tab) => !tab.isSupported).length,
  };
}
