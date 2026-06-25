import {
  Component,
  type ChangeEvent,
  type ReactNode,
  useDeferredValue,
  useEffect,
  useRef,
  useState,
} from 'react';

import {
  COLLECTOR_FILTER_FILE_TYPES,
  deduplicateCollectorTabs,
  filterCollectorTabs,
  normalizeScannedTabs,
  summarizeCollectorTabs,
  type CollectorDedupeMode,
  type CollectorFilterFileType,
  type CollectorTabRecord,
} from '../../src/collector/normalize';
import {
  formatCollectorOutput,
  type OutputFormat,
  type OutputNewline,
} from '../../src/collector/output-formatter';
import {
  copyTextToClipboard,
  downloadTextFile,
  getFileKindForOutputFormat,
} from '../../src/collector/export';
import {
  createSavedSessionRepository,
  canOpenSavedSessionInNewWindow,
  getOpenableSessionUrls,
  openSavedSessionUrls,
  parseSavedSessionsArchive,
  restoreSavedSessionSelection,
  serializeSavedSessionsArchive,
  type SavedSession,
} from '../../src/collector/sessions';
import {
  sendCollectorScanTabs,
  sendCorePing,
  type RuntimeMessageClient,
} from '../../src/messaging/client';
import type { TabScanResult, TabScanScope } from '../../src/collector/tab-scan';
import { GoogleAuthSettings } from './GoogleAuthSettings';
import { ExplorerWorkspaceView } from './ExplorerWorkspace';

export type PanelViewId =
  | 'collect'
  | 'process'
  | 'jobs'
  | 'results'
  | 'settings';

type PanelView = {
  id: PanelViewId;
  label: string;
  title: string;
  description: string;
  emptyTitle?: string;
  emptyBody?: string;
};

type EmptyStateProps = {
  title: string;
  body: string;
};

type LoadingSkeletonProps = {
  label?: string;
};

type ErrorBoundaryProps = {
  children: ReactNode;
};

type ErrorBoundaryState = {
  hasError: boolean;
  resetKey: number;
};

type ScanScopeOption = Exclude<TabScanScope['scope'], 'tab-ids'>;
type GroupMode = 'browser-order' | 'tab-group' | 'window';
type PinnedFilter = 'all' | 'pinned' | 'unpinned';
type FileTypeOption = 'all' | CollectorFilterFileType;

const PANEL_VIEWS: PanelView[] = [
  {
    id: 'collect',
    label: 'Collect',
    title: 'Collect browser tabs',
    description:
      'Scan tabs from the current window, all normal windows, or the current tab group, then filter and select what to export next.',
  },
  {
    id: 'process',
    label: 'Process',
    title: 'Choose files and actions',
    description:
      'Browse Workspace files, resolve internal structure, and manage selections.',
  },
  {
    id: 'jobs',
    label: 'Jobs',
    title: 'Jobs',
    description: 'Track current and past batch work here.',
    emptyTitle: 'No jobs yet',
    emptyBody: 'Jobs will appear after batch processing is implemented.',
  },
  {
    id: 'results',
    label: 'Results',
    title: 'Results',
    description: 'Review generated files and output links here.',
    emptyTitle: 'No results yet',
    emptyBody: 'Completed batch output will appear here.',
  },
  {
    id: 'settings',
    label: 'Settings',
    title: 'Google access and settings',
    description:
      'Connect Google safely, review permission scope, and confirm the extension remains usable without auth.',
  },
];

const DEFAULT_VIEW_ID: PanelViewId = 'collect';
const DEFAULT_SCAN_SCOPE: ScanScopeOption = 'current-window';
const DEFAULT_DEDUPE_MODE: CollectorDedupeMode = 'none';
const DEFAULT_GROUP_MODE: GroupMode = 'browser-order';
const DEFAULT_FILE_TYPE: FileTypeOption = 'all';
const DEFAULT_PINNED_FILTER: PinnedFilter = 'all';
const DEFAULT_OUTPUT_FORMAT: OutputFormat = 'markdown-list';
const DEFAULT_OUTPUT_NEWLINE: OutputNewline = 'lf';
const SAVED_SESSION_CONFIRM_THRESHOLD = 20;

const savedSessionRepository = createSavedSessionRepository();

const FILE_TYPE_LABELS: Record<CollectorFilterFileType, string> = {
  'google-docs': 'Google Docs',
  'google-drive': 'Google Drive',
  'google-forms': 'Google Forms',
  'google-sheets': 'Google Sheets',
  'google-slides': 'Google Slides',
  'other-url': 'Other URL',
};

const DEDUPE_MODE_LABELS: Record<CollectorDedupeMode, string> = {
  'exact-url': 'Exact URL',
  none: 'No dedupe',
  'workspace-file': 'Workspace file',
  'workspace-file-and-internal-item': 'Workspace file + item',
};

const SCAN_SCOPE_LABELS: Record<ScanScopeOption, string> = {
  'all-windows': 'All windows',
  'current-group': 'Current tab group',
  'current-window': 'Current window',
};

const OUTPUT_FORMAT_LABELS: Record<OutputFormat, string> = {
  csv: 'CSV',
  'custom-template': 'Custom template',
  'html-anchors': 'HTML anchors',
  json: 'JSON',
  'markdown-list': 'Markdown list',
  'markdown-table': 'Markdown table',
  'title-only': 'Title only',
  'title-url': 'Title + URL',
  'url-only': 'URL only',
};

function getRuntimeMessageClient(): RuntimeMessageClient | undefined {
  const globalBrowser = globalThis as typeof globalThis & {
    browser?: { runtime?: RuntimeMessageClient };
  };

  return globalBrowser.browser?.runtime;
}

function formatTimeLabel(timestamp: string) {
  return new Date(timestamp).toLocaleString();
}

function formatSessionSuggestion(
  scope: ScanScopeOption,
  count: number,
  selected: number,
) {
  const scopeLabel = SCAN_SCOPE_LABELS[scope];
  const countLabel = `${selected}/${count}`;

  return `${scopeLabel} - ${countLabel} tabs`;
}

function formatGroupLabel(groupId: number | null) {
  return groupId === null ? 'Ungrouped tabs' : `Group ${groupId}`;
}

function formatUnsupportedReason(record: CollectorTabRecord) {
  switch (record.unsupportedReason) {
    case 'browser-internal':
      return 'Browser-internal page';
    case 'missing-file-id':
      return 'Missing file ID';
    case 'missing-url':
      return 'No URL available';
    case 'unsupported-protocol':
      return 'Unsupported URL scheme';
    case 'unsupported-workspace-url':
      return 'Unsupported Workspace URL';
    default:
      return 'Unsupported';
  }
}

function createGroupedItems(
  tabs: CollectorTabRecord[],
  mode: GroupMode,
): Array<{ key: string; title: string; tabs: CollectorTabRecord[] }> {
  if (mode === 'browser-order') {
    return [{ key: 'browser-order', title: 'Browser order', tabs }];
  }

  const groups = new Map<
    string,
    { key: string; title: string; tabs: CollectorTabRecord[] }
  >();

  for (const tab of tabs) {
    const key =
      mode === 'window'
        ? `window:${tab.windowId}`
        : `group:${tab.groupId ?? 'none'}`;

    if (!groups.has(key)) {
      groups.set(key, {
        key,
        title:
          mode === 'window'
            ? `Window ${tab.windowId}`
            : formatGroupLabel(tab.groupId),
        tabs: [],
      });
    }

    groups.get(key)?.tabs.push(tab);
  }

  return [...groups.values()];
}

function SelectionToolbar({
  visibleTabs,
  selectedVisibleCount,
  selectedTotalCount,
  onSelectVisibleToggle,
  onSelectAllVisible,
  onClearSelection,
  onInvertVisible,
}: {
  visibleTabs: CollectorTabRecord[];
  selectedVisibleCount: number;
  selectedTotalCount: number;
  onSelectVisibleToggle: (checked: boolean) => void;
  onSelectAllVisible: () => void;
  onClearSelection: () => void;
  onInvertVisible: () => void;
}) {
  const selectVisibleRef = useRef<HTMLInputElement | null>(null);
  const allVisibleSelected =
    visibleTabs.length > 0 && selectedVisibleCount === visibleTabs.length;
  const someVisibleSelected =
    selectedVisibleCount > 0 && selectedVisibleCount < visibleTabs.length;

  useEffect(() => {
    if (selectVisibleRef.current) {
      selectVisibleRef.current.indeterminate = someVisibleSelected;
    }
  }, [someVisibleSelected]);

  return (
    <section className="collector-section" aria-label="Selection controls">
      <div className="collector-section__header">
        <h3>Selection</h3>
        <p>{selectedTotalCount} selected</p>
      </div>

      <div className="collector-selection">
        <label className="collector-checkbox">
          <input
            ref={selectVisibleRef}
            type="checkbox"
            checked={allVisibleSelected}
            onChange={(event) => onSelectVisibleToggle(event.target.checked)}
            aria-label="Toggle all visible tabs"
          />
          <span>
            Select visible ({selectedVisibleCount}/{visibleTabs.length})
          </span>
        </label>

        <div className="collector-button-row">
          <button type="button" onClick={onSelectAllVisible}>
            Select all visible
          </button>
          <button type="button" onClick={onInvertVisible}>
            Invert visible
          </button>
          <button type="button" onClick={onClearSelection}>
            Clear selection
          </button>
        </div>
      </div>
    </section>
  );
}

function CollectorItem({
  item,
  selected,
  onToggle,
}: {
  item: CollectorTabRecord;
  selected: boolean;
  onToggle: (recordId: string, checked: boolean) => void;
}) {
  return (
    <li className="collector-item">
      <label className="collector-item__row">
        <input
          type="checkbox"
          checked={selected}
          onChange={(event) => onToggle(item.recordId, event.target.checked)}
          aria-label={`Select ${item.title || item.normalizedUrl || `tab ${item.tabId}`}`}
        />

        <span className="collector-item__favicon" aria-hidden="true">
          {item.favIconUrl ? (
            <img src={item.favIconUrl} alt="" />
          ) : (
            <span>{item.fileType === 'other-url' ? 'URL' : 'TAB'}</span>
          )}
        </span>

        <span className="collector-item__body">
          <span className="collector-item__title">
            {item.title || '(Untitled tab)'}
          </span>
          <span className="collector-item__meta">
            <span>{item.domain || 'No domain'}</span>
            <span>
              {FILE_TYPE_LABELS[item.fileType as CollectorFilterFileType] ??
                'Unsupported'}
            </span>
            <span>#{item.browserOrder}</span>
            <span>Window {item.windowId}</span>
            <span>{formatGroupLabel(item.groupId)}</span>
            {item.pinned ? <span>Pinned</span> : null}
          </span>
          <span className="collector-item__url">
            {item.sourceUrl ?? 'No URL available'}
          </span>
        </span>
      </label>

      <div className="collector-item__badges">
        {!item.isSupported ? (
          <span className="collector-badge collector-badge--warning">
            {formatUnsupportedReason(item)}
          </span>
        ) : null}
      </div>
    </li>
  );
}

function CollectorWorkspaceTabsView() {
  const [scanScope, setScanScope] =
    useState<ScanScopeOption>(DEFAULT_SCAN_SCOPE);
  const [dedupeMode, setDedupeMode] =
    useState<CollectorDedupeMode>(DEFAULT_DEDUPE_MODE);
  const [groupMode, setGroupMode] = useState<GroupMode>(DEFAULT_GROUP_MODE);
  const [searchTerm, setSearchTerm] = useState('');
  const [fileType, setFileType] = useState<FileTypeOption>(DEFAULT_FILE_TYPE);
  const [windowFilter, setWindowFilter] = useState<'all' | number>('all');
  const [groupFilter, setGroupFilter] = useState<'all' | number>('all');
  const [pinnedFilter, setPinnedFilter] = useState<PinnedFilter>(
    DEFAULT_PINNED_FILTER,
  );
  const [includeUnsupported, setIncludeUnsupported] = useState(true);
  const [outputFormat, setOutputFormat] = useState<OutputFormat>(
    DEFAULT_OUTPUT_FORMAT,
  );
  const [outputNewline, setOutputNewline] = useState<OutputNewline>(
    DEFAULT_OUTPUT_NEWLINE,
  );
  const [customTemplate, setCustomTemplate] = useState(
    '{index}. {title} - {url}',
  );
  const [previewActionMessage, setPreviewActionMessage] = useState<
    string | null
  >(null);
  const [savedSessions, setSavedSessions] = useState<SavedSession[]>([]);
  const [savedSessionName, setSavedSessionName] = useState('');
  const [hasEditedSavedSessionName, setHasEditedSavedSessionName] =
    useState(false);
  const [savedSessionMessage, setSavedSessionMessage] = useState<string | null>(
    null,
  );
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [editingSessionName, setEditingSessionName] = useState('');
  const [isSessionsLoading, setIsSessionsLoading] = useState(false);
  const [isSessionBusy, setIsSessionBusy] = useState(false);
  const [selectedRecordIds, setSelectedRecordIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [lastScan, setLastScan] = useState<TabScanResult | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const importFileInputRef = useRef<HTMLInputElement | null>(null);
  const deferredSearchTerm = useDeferredValue(searchTerm);

  const normalizedTabs = lastScan ? normalizeScannedTabs(lastScan.tabs) : [];
  const dedupeResult = deduplicateCollectorTabs(normalizedTabs, dedupeMode);
  const filteredTabs = filterCollectorTabs(dedupeResult.tabs, {
    searchTerm: deferredSearchTerm,
    fileTypes: fileType === 'all' ? undefined : [fileType],
    windowIds: windowFilter === 'all' ? undefined : [windowFilter],
    groupIds: groupFilter === 'all' ? undefined : [groupFilter],
    includePinned: pinnedFilter !== 'unpinned',
    includeUnpinned: pinnedFilter !== 'pinned',
    includeUnsupported,
  });
  const stats = summarizeCollectorTabs(dedupeResult.tabs, {
    duplicatesRemoved: dedupeResult.duplicatesRemoved,
    selectedRecordIds,
  });
  const selectedTabs = dedupeResult.tabs.filter((tab) =>
    selectedRecordIds.has(tab.recordId),
  );
  const previewResult = formatCollectorOutput(selectedTabs, {
    format: outputFormat,
    customTemplate,
    newline: outputNewline,
  });
  const groupedTabs = createGroupedItems(filteredTabs, groupMode);
  const selectedVisibleCount = filteredTabs.filter((tab) =>
    selectedRecordIds.has(tab.recordId),
  ).length;
  const windowOptions = [
    ...new Set(dedupeResult.tabs.map((tab) => tab.windowId)),
  ];
  const groupOptions = [
    ...new Set(
      dedupeResult.tabs
        .map((tab) => tab.groupId)
        .filter((groupId): groupId is number => groupId !== null),
    ),
  ];

  useEffect(() => {
    let active = true;

    async function loadSavedSessions() {
      setIsSessionsLoading(true);

      try {
        const sessions = await savedSessionRepository.listSessions();
        if (active) {
          setSavedSessions(sessions);
        }
      } catch (error) {
        if (active) {
          setSavedSessionMessage(
            error instanceof Error ? error.message : 'Saved sessions failed.',
          );
        }
      } finally {
        if (active) {
          setIsSessionsLoading(false);
        }
      }
    }

    void loadSavedSessions();

    return () => {
      active = false;
    };
  }, []);

  const suggestedSavedSessionName =
    !hasEditedSavedSessionName && selectedTabs.length > 0
      ? formatSessionSuggestion(
          scanScope,
          dedupeResult.tabs.length,
          selectedTabs.length,
        )
      : '';
  const sessionNameValue = savedSessionName || suggestedSavedSessionName;

  async function handleScan() {
    const runtime = getRuntimeMessageClient();
    if (!runtime?.sendMessage) {
      setErrorMessage('Background unavailable.');
      return;
    }

    const runtimeClient = {
      sendMessage: runtime.sendMessage,
    };

    setIsLoading(true);
    setErrorMessage(null);

    try {
      const response = await sendCollectorScanTabs(runtimeClient, {
        scope: scanScope,
      });

      setLastScan(response.payload);
      setSelectedRecordIds(new Set());
      setWindowFilter('all');
      setGroupFilter('all');
      setPreviewActionMessage(null);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Tab scan failed.',
      );
    } finally {
      setIsLoading(false);
    }
  }

  async function refreshSavedSessions() {
    const sessions = await savedSessionRepository.listSessions();
    setSavedSessions(sessions);
  }

  function updateSelection(recordId: string, checked: boolean) {
    setSelectedRecordIds((current) => {
      const next = new Set(current);

      if (checked) {
        next.add(recordId);
      } else {
        next.delete(recordId);
      }

      return next;
    });
  }

  function selectAllVisible() {
    setSelectedRecordIds((current) => {
      const next = new Set(current);

      for (const tab of filteredTabs) {
        next.add(tab.recordId);
      }

      return next;
    });
  }

  function clearSelection() {
    setSelectedRecordIds(new Set());
  }

  function invertVisibleSelection() {
    setSelectedRecordIds((current) => {
      const next = new Set(current);

      for (const tab of filteredTabs) {
        if (next.has(tab.recordId)) {
          next.delete(tab.recordId);
        } else {
          next.add(tab.recordId);
        }
      }

      return next;
    });
  }

  function toggleVisibleSelection(checked: boolean) {
    if (checked) {
      selectAllVisible();
      return;
    }

    setSelectedRecordIds((current) => {
      const next = new Set(current);

      for (const tab of filteredTabs) {
        next.delete(tab.recordId);
      }

      return next;
    });
  }

  async function handleCopyPreview() {
    try {
      await copyTextToClipboard({
        text: previewResult.output,
        document,
        navigatorClipboard: globalThis.navigator?.clipboard,
      });
      setPreviewActionMessage('Preview copied.');
    } catch (error) {
      setPreviewActionMessage(
        error instanceof Error ? error.message : 'Copy failed.',
      );
    }
  }

  function handleDownloadPreview() {
    try {
      const result = downloadTextFile({
        text: previewResult.output,
        fileKind: getFileKindForOutputFormat(outputFormat),
        scopeLabel: SCAN_SCOPE_LABELS[scanScope],
        filenameStyle: 'scope-date',
        document,
      });
      setPreviewActionMessage(`Downloaded ${result.filename}.`);
    } catch (error) {
      setPreviewActionMessage(
        error instanceof Error ? error.message : 'Download failed.',
      );
    }
  }

  function getCurrentOutputPreferences() {
    return {
      format: outputFormat,
      newline: outputNewline,
      customTemplate:
        outputFormat === 'custom-template' ? customTemplate : undefined,
    };
  }

  async function handleSaveSession() {
    if (selectedTabs.length === 0) {
      setSavedSessionMessage('Select at least one tab before saving.');
      return;
    }

    try {
      setIsSessionBusy(true);
      const sessionName = sessionNameValue.trim();
      const session = await savedSessionRepository.saveSession({
        name: sessionName,
        tabs: selectedTabs,
        outputPreferences: getCurrentOutputPreferences(),
        now: new Date(),
      });

      setSavedSessions((current) => [session, ...current]);
      setSavedSessionName('');
      setHasEditedSavedSessionName(false);
      setSavedSessionMessage(`Saved "${session.name}".`);
    } catch (error) {
      setSavedSessionMessage(
        error instanceof Error ? error.message : 'Save failed.',
      );
    } finally {
      setIsSessionBusy(false);
    }
  }

  async function handleRestoreSession(session: SavedSession) {
    if (dedupeResult.tabs.length === 0) {
      setSavedSessionMessage('Scan tabs before restoring a session.');
      return;
    }

    setSelectedRecordIds(
      restoreSavedSessionSelection(dedupeResult.tabs, session),
    );
    if (session.outputPreferences) {
      setOutputFormat(session.outputPreferences.format);
      setOutputNewline(session.outputPreferences.newline);
      setCustomTemplate(
        session.outputPreferences.customTemplate ?? customTemplate,
      );
    }

    setSavedSessionMessage(`Restored "${session.name}".`);
  }

  async function handleCopySessionArchive(session: SavedSession) {
    try {
      await copyTextToClipboard({
        text: serializeSavedSessionsArchive([session]),
        document,
        navigatorClipboard: globalThis.navigator?.clipboard,
      });
      setSavedSessionMessage(`Copied "${session.name}" JSON.`);
    } catch (error) {
      setSavedSessionMessage(
        error instanceof Error ? error.message : 'Copy failed.',
      );
    }
  }

  function handleDownloadSessionArchive(session: SavedSession) {
    try {
      const result = downloadTextFile({
        text: serializeSavedSessionsArchive([session]),
        fileKind: 'json',
        scopeLabel: session.name,
        filenameStyle: 'scope-date',
        document,
      });
      setSavedSessionMessage(`Downloaded ${result.filename}.`);
    } catch (error) {
      setSavedSessionMessage(
        error instanceof Error ? error.message : 'Download failed.',
      );
    }
  }

  async function handleOpenSession(
    session: SavedSession,
    target: 'current-window' | 'new-window',
  ) {
    const urls = getOpenableSessionUrls(session);
    if (urls.length === 0) {
      setSavedSessionMessage('No safe URLs available for this session.');
      return;
    }

    if (
      urls.length >= SAVED_SESSION_CONFIRM_THRESHOLD &&
      !globalThis.confirm?.(`Open ${urls.length} tabs from "${session.name}"?`)
    ) {
      return;
    }

    try {
      const browserApi = (
        globalThis as typeof globalThis & {
          browser?: typeof browser;
        }
      ).browser;
      const result = await openSavedSessionUrls(urls, {
        target,
        browserApi,
      });

      setSavedSessionMessage(
        `Opened ${result.opened} tabs from "${session.name}".`,
      );
    } catch (error) {
      setSavedSessionMessage(
        error instanceof Error ? error.message : 'Open failed.',
      );
    }
  }

  async function handleDeleteSession(session: SavedSession) {
    if (!globalThis.confirm?.(`Delete saved session "${session.name}"?`)) {
      return;
    }

    try {
      setIsSessionBusy(true);
      await savedSessionRepository.deleteSession(session.id);
      setSavedSessions((current) =>
        current.filter((currentSession) => currentSession.id !== session.id),
      );
      setSavedSessionMessage(`Deleted "${session.name}".`);
    } catch (error) {
      setSavedSessionMessage(
        error instanceof Error ? error.message : 'Delete failed.',
      );
    } finally {
      setIsSessionBusy(false);
    }
  }

  async function handleDuplicateSession(session: SavedSession) {
    try {
      setIsSessionBusy(true);
      const duplicated = await savedSessionRepository.duplicateSession(
        session.id,
      );
      setSavedSessions((current) => [duplicated, ...current]);
      setSavedSessionMessage(`Duplicated "${session.name}".`);
    } catch (error) {
      setSavedSessionMessage(
        error instanceof Error ? error.message : 'Duplicate failed.',
      );
    } finally {
      setIsSessionBusy(false);
    }
  }

  async function handleRenameSession(session: SavedSession) {
    if (!editingSessionName.trim()) {
      setSavedSessionMessage('Session name is required.');
      return;
    }

    try {
      setIsSessionBusy(true);
      const renamed = await savedSessionRepository.renameSession(
        session.id,
        editingSessionName,
      );
      setSavedSessions((current) =>
        current.map((currentSession) =>
          currentSession.id === renamed.id ? renamed : currentSession,
        ),
      );
      setEditingSessionId(null);
      setEditingSessionName('');
      setSavedSessionMessage(`Renamed to "${renamed.name}".`);
    } catch (error) {
      setSavedSessionMessage(
        error instanceof Error ? error.message : 'Rename failed.',
      );
    } finally {
      setIsSessionBusy(false);
    }
  }

  async function handleExportAllSessions() {
    try {
      const result = downloadTextFile({
        text: serializeSavedSessionsArchive(savedSessions),
        fileKind: 'json',
        scopeLabel: 'saved-sessions',
        filenameStyle: 'date-time',
        document,
      });
      setSavedSessionMessage(`Exported ${result.filename}.`);
    } catch (error) {
      setSavedSessionMessage(
        error instanceof Error ? error.message : 'Export failed.',
      );
    }
  }

  async function handleImportSessions(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';

    if (!file) {
      return;
    }

    try {
      setIsSessionBusy(true);
      const archive = parseSavedSessionsArchive(await file.text());
      const imported = await savedSessionRepository.importSessions(archive);
      await refreshSavedSessions();
      setSavedSessionMessage(`Imported ${imported.length} sessions.`);
    } catch (error) {
      setSavedSessionMessage(
        error instanceof Error ? error.message : 'Import failed.',
      );
    } finally {
      setIsSessionBusy(false);
    }
  }

  return (
    <section className="view-panel" aria-labelledby="collect-heading">
      <div className="view-panel__header">
        <p className="eyebrow">Workspace BatchFlow</p>
        <h2 id="collect-heading">Collect browser tabs</h2>
        <p>
          Scan tabs locally, preserve browser order, and curate the list before
          exporting or saving sessions later in Phase 2.
        </p>
      </div>

      <section className="collector-section" aria-label="Scan controls">
        <div className="collector-section__header">
          <h3>Scan controls</h3>
          <p>
            {lastScan
              ? `Last scan: ${formatTimeLabel(lastScan.scannedAt)}`
              : 'No scan has been run yet.'}
          </p>
        </div>

        <div className="collector-grid">
          <label className="collector-field">
            <span>Scope</span>
            <select
              aria-label="Scan scope"
              value={scanScope}
              onChange={(event) =>
                setScanScope(event.target.value as ScanScopeOption)
              }
            >
              {Object.entries(SCAN_SCOPE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            className="collector-primary-button"
            onClick={() => void handleScan()}
            disabled={isLoading}
          >
            {isLoading
              ? 'Scanning tabs...'
              : lastScan
                ? 'Refresh scan'
                : 'Scan tabs'}
          </button>
        </div>

        <div className="collector-stats" aria-label="Last scan metadata">
          <span>{SCAN_SCOPE_LABELS[scanScope]}</span>
          <span>{dedupeResult.tabs.length} scanned tabs</span>
          <span>{stats.duplicatesRemoved} duplicates removed</span>
          <span>{stats.unsupported} unsupported</span>
        </div>
      </section>

      <section className="collector-section" aria-label="Filter controls">
        <div className="collector-section__header">
          <h3>Filters</h3>
          <p>Search, filter, and group the current scan result.</p>
        </div>

        <div className="collector-grid collector-grid--filters">
          <label className="collector-field">
            <span>Search title or URL</span>
            <input
              aria-label="Search title or URL"
              type="search"
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder="Filter by title or URL"
            />
          </label>

          <label className="collector-field">
            <span>File type</span>
            <select
              aria-label="File type filter"
              value={fileType}
              onChange={(event) =>
                setFileType(event.target.value as FileTypeOption)
              }
            >
              <option value="all">All file types</option>
              {COLLECTOR_FILTER_FILE_TYPES.map((value) => (
                <option key={value} value={value}>
                  {FILE_TYPE_LABELS[value]}
                </option>
              ))}
            </select>
          </label>

          <label className="collector-field">
            <span>Dedupe mode</span>
            <select
              aria-label="Dedupe mode"
              value={dedupeMode}
              onChange={(event) =>
                setDedupeMode(event.target.value as CollectorDedupeMode)
              }
            >
              {Object.entries(DEDUPE_MODE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>

          <label className="collector-field">
            <span>Pinned tabs</span>
            <select
              aria-label="Pinned filter"
              value={pinnedFilter}
              onChange={(event) =>
                setPinnedFilter(event.target.value as PinnedFilter)
              }
            >
              <option value="all">Include all</option>
              <option value="pinned">Pinned only</option>
              <option value="unpinned">Unpinned only</option>
            </select>
          </label>

          <label className="collector-field">
            <span>Group list by</span>
            <select
              aria-label="Grouping mode"
              value={groupMode}
              onChange={(event) =>
                setGroupMode(event.target.value as GroupMode)
              }
            >
              <option value="browser-order">Browser order</option>
              <option value="window">Window</option>
              <option value="tab-group">Tab group</option>
            </select>
          </label>

          {lastScan?.scope.scope === 'all-windows' ? (
            <label className="collector-field">
              <span>Window filter</span>
              <select
                aria-label="Window filter"
                value={windowFilter}
                onChange={(event) =>
                  setWindowFilter(
                    event.target.value === 'all'
                      ? 'all'
                      : Number(event.target.value),
                  )
                }
              >
                <option value="all">All windows</option>
                {windowOptions.map((value) => (
                  <option key={value} value={value}>
                    Window {value}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          <label className="collector-field">
            <span>Tab group filter</span>
            <select
              aria-label="Tab group filter"
              value={groupFilter}
              onChange={(event) =>
                setGroupFilter(
                  event.target.value === 'all'
                    ? 'all'
                    : Number(event.target.value),
                )
              }
            >
              <option value="all">All groups</option>
              {groupOptions.map((value) => (
                <option key={value} value={value}>
                  {formatGroupLabel(value)}
                </option>
              ))}
            </select>
          </label>

          <label className="collector-checkbox collector-checkbox--inline">
            <input
              type="checkbox"
              checked={includeUnsupported}
              onChange={(event) => setIncludeUnsupported(event.target.checked)}
              aria-label="Include unsupported items"
            />
            <span>Include unsupported items</span>
          </label>
        </div>
      </section>

      <SelectionToolbar
        visibleTabs={filteredTabs}
        selectedVisibleCount={selectedVisibleCount}
        selectedTotalCount={stats.selected}
        onSelectVisibleToggle={toggleVisibleSelection}
        onSelectAllVisible={selectAllVisible}
        onClearSelection={clearSelection}
        onInvertVisible={invertVisibleSelection}
      />

      <section className="collector-section" aria-label="Output preview">
        <div className="collector-section__header">
          <h3>Output preview</h3>
          <p>
            {previewResult.itemCount} selected items ·{' '}
            {previewResult.characterCount} characters
          </p>
        </div>

        <div className="collector-grid collector-grid--filters">
          <label className="collector-field">
            <span>Output format</span>
            <select
              aria-label="Output format"
              value={outputFormat}
              onChange={(event) =>
                setOutputFormat(event.target.value as OutputFormat)
              }
            >
              {Object.entries(OUTPUT_FORMAT_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>

          <label className="collector-field">
            <span>Line endings</span>
            <select
              aria-label="Output newline"
              value={outputNewline}
              onChange={(event) =>
                setOutputNewline(event.target.value as OutputNewline)
              }
            >
              <option value="lf">LF</option>
              <option value="crlf">CRLF</option>
            </select>
          </label>
        </div>

        {outputFormat === 'custom-template' ? (
          <label className="collector-field">
            <span>Custom template</span>
            <textarea
              aria-label="Custom template"
              className="collector-textarea"
              value={customTemplate}
              onChange={(event) => setCustomTemplate(event.target.value)}
              rows={4}
            />
          </label>
        ) : null}

        {previewResult.warnings.length > 0 ? (
          <div className="collector-warning-list" role="status">
            {previewResult.warnings.map((warning) => (
              <span
                key={warning}
                className="collector-badge collector-badge--warning"
              >
                {warning}
              </span>
            ))}
          </div>
        ) : null}

        <div className="collector-button-row">
          <button
            type="button"
            onClick={() => void handleCopyPreview()}
            disabled={previewResult.output.length === 0}
          >
            Copy preview
          </button>
          <button
            type="button"
            onClick={handleDownloadPreview}
            disabled={previewResult.output.length === 0}
          >
            Download preview
          </button>
        </div>

        {previewActionMessage ? (
          <p className="collector-helper-text" role="status">
            {previewActionMessage}
          </p>
        ) : null}

        <label className="collector-field">
          <span>Preview</span>
          <textarea
            aria-label="Output preview textarea"
            className="collector-textarea"
            readOnly
            value={previewResult.output}
            rows={8}
            placeholder="Select tabs to generate preview output."
          />
        </label>
      </section>

      <section className="collector-section" aria-label="Saved sessions">
        <div className="collector-section__header">
          <h3>Saved sessions</h3>
          <p>{savedSessions.length} stored sessions</p>
        </div>

        <div className="collector-grid collector-grid--filters">
          <label className="collector-field">
            <span>Session name</span>
            <input
              aria-label="Session name"
              type="text"
              value={sessionNameValue}
              onChange={(event) => {
                setHasEditedSavedSessionName(true);
                setSavedSessionName(event.target.value);
              }}
              placeholder="Weekly tabs"
            />
          </label>

          <div className="collector-button-row">
            <button
              type="button"
              onClick={() => void handleSaveSession()}
              disabled={isSessionBusy || selectedTabs.length === 0}
            >
              Save current selection
            </button>
            <button
              type="button"
              onClick={() => void handleExportAllSessions()}
              disabled={savedSessions.length === 0}
            >
              Export JSON
            </button>
            <button
              type="button"
              onClick={() => importFileInputRef.current?.click()}
            >
              Import JSON
            </button>
            <input
              ref={importFileInputRef}
              className="collector-file-input"
              type="file"
              accept="application/json,.json"
              aria-label="Import saved sessions JSON"
              onChange={(event) => void handleImportSessions(event)}
            />
          </div>
        </div>

        {savedSessionMessage ? (
          <p className="collector-helper-text" role="status">
            {savedSessionMessage}
          </p>
        ) : null}

        {isSessionsLoading ? (
          <LoadingSkeleton label="Loading saved sessions" />
        ) : null}

        {savedSessions.length > 0 ? (
          <div className="collector-session-list">
            {savedSessions.map((session) => {
              const isEditing = editingSessionId === session.id;
              const canOpenNewWindow = canOpenSavedSessionInNewWindow();
              const openableUrlCount = getOpenableSessionUrls(session).length;

              return (
                <article key={session.id} className="collector-session-card">
                  <div className="collector-session-card__header">
                    {isEditing ? (
                      <input
                        aria-label={`Rename ${session.name}`}
                        type="text"
                        value={editingSessionName}
                        onChange={(event) =>
                          setEditingSessionName(event.target.value)
                        }
                      />
                    ) : (
                      <div>
                        <h4>{session.name}</h4>
                        <p>
                          {session.tabs.length} tabs · Updated{' '}
                          {formatTimeLabel(session.updatedAt)}
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="collector-button-row">
                    {isEditing ? (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleRenameSession(session)}
                          disabled={isSessionBusy}
                        >
                          Save rename
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingSessionId(null);
                            setEditingSessionName('');
                          }}
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingSessionId(session.id);
                          setEditingSessionName(session.name);
                        }}
                      >
                        Rename
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleDuplicateSession(session)}
                      disabled={isSessionBusy}
                    >
                      Duplicate
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteSession(session)}
                      disabled={isSessionBusy}
                    >
                      Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleRestoreSession(session)}
                    >
                      Restore selection
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopySessionArchive(session)}
                    >
                      Copy JSON
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownloadSessionArchive(session)}
                    >
                      Download JSON
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void handleOpenSession(session, 'current-window')
                      }
                      disabled={openableUrlCount === 0}
                    >
                      Open current window
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void handleOpenSession(session, 'new-window')
                      }
                      disabled={!canOpenNewWindow || openableUrlCount === 0}
                    >
                      Open new window
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <EmptyState
            title="No saved sessions yet"
            body="Save the current selection to keep a reusable tab set here."
          />
        )}
      </section>

      {errorMessage ? (
        <section className="collector-alert" role="alert">
          {errorMessage}
        </section>
      ) : null}

      {isLoading ? (
        <LoadingSkeleton label="Loading collected browser tabs" />
      ) : null}

      {!isLoading && !lastScan ? (
        <EmptyState
          title="No tabs collected yet"
          body="Choose a scan scope, then run the first browser tab scan."
        />
      ) : null}

      {!isLoading && lastScan && filteredTabs.length === 0 ? (
        <EmptyState
          title="No tabs match the current filters"
          body="Adjust the search, file type, window, group, pinned, or unsupported filters to see more tabs."
        />
      ) : null}

      {!isLoading && filteredTabs.length > 0 ? (
        <section
          className="collector-results"
          aria-label="Collected browser tabs"
        >
          {groupedTabs.map((group) => (
            <section key={group.key} className="collector-group">
              <div className="collector-group__header">
                <h3>{group.title}</h3>
                <p>{group.tabs.length} tabs</p>
              </div>

              <ol className="collector-list">
                {group.tabs.map((item) => (
                  <CollectorItem
                    key={item.recordId}
                    item={item}
                    selected={selectedRecordIds.has(item.recordId)}
                    onToggle={updateSelection}
                  />
                ))}
              </ol>
            </section>
          ))}
        </section>
      ) : null}
    </section>
  );
}

export function EmptyState({ title, body }: EmptyStateProps) {
  return (
    <section className="empty-state" aria-live="polite">
      <h3>{title}</h3>
      <p>{body}</p>
    </section>
  );
}

export function LoadingSkeleton({
  label = 'Loading content',
}: LoadingSkeletonProps) {
  return (
    <div className="loading-skeleton" role="status" aria-label={label}>
      <span />
      <span />
      <span />
    </div>
  );
}

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = {
    hasError: false,
    resetKey: 0,
  };

  static getDerivedStateFromError(): Partial<ErrorBoundaryState> {
    return { hasError: true };
  }

  private retry = () => {
    this.setState((state) => ({
      hasError: false,
      resetKey: state.resetKey + 1,
    }));
  };

  private reload = () => {
    globalThis.location?.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <main className="error-fallback" role="alert">
          <p className="eyebrow">Render error</p>
          <h1>Workspace BatchFlow could not render this view.</h1>
          <p>
            Try rendering again. If the problem continues, reload the extension
            panel.
          </p>
          <div className="error-actions">
            <button type="button" onClick={this.retry}>
              Try again
            </button>
            <button type="button" onClick={this.reload}>
              Reload panel
            </button>
          </div>
        </main>
      );
    }

    return <div key={this.state.resetKey}>{this.props.children}</div>;
  }
}

function Navigation({
  activeViewId,
  onViewChange,
}: {
  activeViewId: PanelViewId;
  onViewChange: (viewId: PanelViewId) => void;
}) {
  return (
    <nav className="panel-nav" aria-label="Workspace BatchFlow sections">
      {PANEL_VIEWS.map((view) => (
        <button
          key={view.id}
          type="button"
          className="panel-nav__item"
          aria-current={activeViewId === view.id ? 'page' : undefined}
          onClick={() => onViewChange(view.id)}
        >
          {view.label}
        </button>
      ))}
    </nav>
  );
}

function PlaceholderView({ view }: { view: PanelView }) {
  return (
    <section className="view-panel" aria-labelledby={`${view.id}-heading`}>
      <div className="view-panel__header">
        <p className="eyebrow">Workspace BatchFlow</p>
        <h2 id={`${view.id}-heading`}>{view.title}</h2>
        <p>{view.description}</p>
      </div>

      <LoadingSkeleton label={`${view.label} preview loading placeholder`} />

      {view.emptyTitle && view.emptyBody ? (
        <EmptyState title={view.emptyTitle} body={view.emptyBody} />
      ) : null}
    </section>
  );
}

function ViewContent({ view }: { view: PanelView }) {
  if (view.id === 'collect') {
    return <CollectorWorkspaceTabsView />;
  }

  if (view.id === 'process') {
    return <ExplorerWorkspaceView />;
  }

  if (view.id === 'settings') {
    return <GoogleAuthSettings runtime={getRuntimeMessageClient()} />;
  }

  return <PlaceholderView view={view} />;
}

function SidePanelShell() {
  const [activeViewId, setActiveViewId] =
    useState<PanelViewId>(DEFAULT_VIEW_ID);
  const [backgroundStatus, setBackgroundStatus] = useState(
    'Checking background connection.',
  );
  const activeView =
    PANEL_VIEWS.find((view) => view.id === activeViewId) ?? PANEL_VIEWS[0];

  useEffect(() => {
    let active = true;

    async function checkBackgroundHealth() {
      const runtime = getRuntimeMessageClient();
      if (!runtime?.sendMessage) {
        if (active) {
          setBackgroundStatus('Background unavailable.');
        }
        return;
      }

      try {
        const response = await sendCorePing({
          sendMessage: runtime.sendMessage,
        });

        if (active) {
          setBackgroundStatus(
            `Background connected. v${response.payload.version}`,
          );
        }
      } catch {
        if (active) {
          setBackgroundStatus('Background unavailable.');
        }
      }
    }

    void checkBackgroundHealth();

    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="side-panel-shell">
      <header className="app-header">
        <div>
          <p className="eyebrow">Chrome extension</p>
          <h1>Workspace BatchFlow</h1>
        </div>
        <p className="app-version" aria-label="Application version">
          v0.0.0
        </p>
      </header>

      <Navigation activeViewId={activeViewId} onViewChange={setActiveViewId} />

      <main className="app-main">
        <ViewContent view={activeView} />
      </main>

      <footer className="app-status" aria-label="Application status">
        Phase 4 file resolver explorer in progress. {backgroundStatus}
      </footer>
    </div>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <SidePanelShell />
    </ErrorBoundary>
  );
}

export default App;
