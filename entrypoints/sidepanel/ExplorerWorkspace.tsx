/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  Fragment,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { copyTextToClipboard } from '../../src/collector/export';
import {
  deduplicateCollectorTabs,
  normalizeScannedTabs,
  type CollectorTabRecord,
} from '../../src/collector/normalize';
import {
  createPickerBridgeFileSelectionProvider,
  createUnavailableFileSelectionProvider,
  type FileSelectionAvailability,
  createPickerCollectorTabRecord,
} from '../../src/explorer/file-selection';
import {
  createExplorerDraftRepository,
  type ExplorerDraft,
  type ExplorerStatus,
} from '../../src/explorer/persistence';
import {
  sendCollectorScanTabs,
  sendExplorerResolveFile,
  sendPickerSelectFiles,
} from '../../src/messaging/client';
import type { ExplorerResolveFileResponsePayload } from '../../src/messaging/contracts';
import {
  resolvePickerBridgeBuildConfig,
  type PickerBridgeEnv,
} from '../../src/picker-bridge/config';

type RuntimeClient = {
  sendMessage: (message: unknown) => Promise<unknown> | unknown;
};

type ClipboardAdapter = Pick<Clipboard, 'writeText'>;

type ExplorerResolvedFile = ExplorerResolveFileResponsePayload;

type ExplorerTreeNode = {
  badge?: string;
  children?: ExplorerTreeNode[];
  id: string;
  isActive?: boolean;
  isHidden?: boolean;
  label: string;
  link?: string;
  linkCapability?: 'deep-link' | 'file-link-only' | 'no-link';
  selected: boolean;
};

function getRuntimeMessageClient(): RuntimeClient | undefined {
  const globalBrowser = globalThis as typeof globalThis & {
    browser?: { runtime?: RuntimeClient };
  };

  return globalBrowser.browser?.runtime;
}

function getCopyAdapter(): ClipboardAdapter | undefined {
  return globalThis.navigator?.clipboard;
}

function getPickerAvailabilityLabel(availability: FileSelectionAvailability) {
  if (availability.status === 'ready') {
    return 'Picker available';
  }

  return availability.status === 'not-configured'
    ? 'Picker not configured'
    : availability.status === 'expired'
      ? 'Picker expired'
      : 'Picker unavailable';
}

function mapExplorerStatus(response: ExplorerResolveFileResponsePayload): {
  state: ExplorerStatus;
  message: string | null;
} {
  const resolution = response.resolution ?? null;
  const driveError = response.drive.error as {
    code: string;
    message: string;
  } | null;
  const driveMetadata = response.drive.metadata as {
    kind: string;
    isSharedDriveItem?: boolean;
    shortcut?: unknown;
    fileId?: string;
    isReadOnly?: boolean;
  } | null;
  const structureResult = response.structure as {
    error: { code: string; message: string } | null;
    kind:
      | 'google-docs'
      | 'google-sheets'
      | 'google-slides'
      | 'office-docx'
      | 'office-pptx'
      | 'office-xlsx'
      | null;
    ok: boolean;
    structure: unknown;
  } | null;

  if (resolution) {
    switch (resolution.status) {
      case 'authenticated-accessible':
        return {
          state: 'authenticated-accessible',
          message: resolution.message,
        };
      case 'download-disabled':
        return {
          state: 'download-disabled',
          message: resolution.message,
        };
      case 'configuration-error':
        return {
          state: 'configuration-error',
          message: resolution.message,
        };
      case 'public-file':
        return {
          state: 'public-file',
          message: resolution.message,
        };
      case 'office-authorization-required':
        return {
          state: 'office-authorization-required',
          message: resolution.message,
        };
      case 'office-authorized':
        return {
          state: 'office-authorized',
          message: resolution.message,
        };
      case 'office-file-too-large':
        return {
          state: 'office-file-too-large',
          message: resolution.message,
        };
      case 'office-public':
        return {
          state: 'office-public',
          message: resolution.message,
        };
      case 'additional-oauth-consent-required':
        return {
          state: 'additional-oauth-consent-required',
          message: resolution.message,
        };
      case 'bridge-unavailable':
        return {
          state: 'bridge-unavailable',
          message: resolution.message,
        };
      case 'file-not-found':
        return {
          state: 'file-not-found',
          message: resolution.message,
        };
      case 'file-not-public':
        return {
          state: 'file-not-public',
          message: resolution.message,
        };
      case 'resource-key-required':
        return {
          state: 'resource-key-required',
          message: resolution.message,
        };
      case 'permission-denied':
        return {
          state: 'permission-denied',
          message: resolution.message,
        };
      case 'sign-in-required':
        return {
          state: 'sign-in-required',
          message: resolution.message,
        };
      case 'unsupported-file-type':
        return {
          state: 'unsupported-file-type',
          message: resolution.message,
        };
      case 'unsupported-or-corrupted-office-file':
        return {
          state: 'unsupported-or-corrupted-office-file',
          message: resolution.message,
        };
      case 'unsupported-url':
        return {
          state: 'unsupported-url',
          message: resolution.message,
        };
      default:
        break;
    }
  }

  if (!response.drive.ok && driveError) {
    switch (driveError.code) {
      case 'authorization-required':
        return {
          state: 'sign-in-required',
          message: driveError.message,
        };
      case 'permission-denied':
        return {
          state: 'permission-denied',
          message: driveError.message,
        };
      case 'download-disabled':
        return {
          state: 'download-disabled',
          message: driveError.message,
        };
      case 'configuration-error':
        return {
          state: 'configuration-error',
          message: driveError.message,
        };
      case 'not-found':
        return { state: 'file-not-found', message: driveError.message };
      case 'rate-limited':
        return {
          state: 'rate-limited',
          message: driveError.message,
        };
      case 'insufficient-scope':
        return {
          state: 'additional-oauth-consent-required',
          message: driveError.message,
        };
      case 'auth-required':
        return { state: 'sign-in-required', message: driveError.message };
      case 'unsupported-file-type':
        return {
          state: 'unsupported-file-type',
          message: driveError.message,
        };
      case 'unsupported-or-corrupted-office-file':
        return {
          state: 'unsupported-or-corrupted-office-file',
          message: driveError.message,
        };
      default:
        return { state: 'failed', message: driveError.message };
    }
  }

  if (driveMetadata?.kind === 'unsupported') {
    return {
      state: 'not-supported',
      message: 'This file type is not supported for structure resolution.',
    };
  }

  if (!structureResult) {
    return {
      state: 'ready',
      message: null,
    };
  }

  if (!structureResult.ok) {
    switch (structureResult.error?.code) {
      case 'permission-denied':
        return {
          state: 'permission-denied',
          message: structureResult.error?.message ?? 'Permission denied.',
        };
      case 'not-found':
        return {
          state: 'file-not-found',
          message: structureResult.error?.message ?? 'Not found.',
        };
      case 'rate-limited':
        return {
          state: 'rate-limited',
          message: structureResult.error?.message ?? 'Rate limited.',
        };
      case 'authorization-required':
      case 'auth-required':
        return {
          state: 'sign-in-required',
          message: structureResult.error?.message ?? 'Authorization required.',
        };
      case 'insufficient-scope':
        return {
          state: 'additional-oauth-consent-required',
          message:
            structureResult.error?.message ??
            'Additional OAuth consent required.',
        };
      case 'unsupported-file-type':
        return {
          state: 'unsupported-file-type',
          message:
            structureResult.error?.message ??
            'This Workspace link points to an Office-format file.',
        };
      case 'download-disabled':
        return {
          state: 'download-disabled',
          message:
            structureResult.error?.message ??
            'Download is disabled for this Office file.',
        };
      case 'configuration-error':
        return {
          state: 'configuration-error',
          message:
            structureResult.error?.message ??
            'Public Office resolver is misconfigured.',
        };
      case 'office-file-too-large':
        return {
          state: 'office-file-too-large',
          message:
            structureResult.error?.message ?? 'Office file is too large.',
        };
      case 'resource-key-required':
        return {
          state: 'resource-key-required',
          message:
            structureResult.error?.message ??
            'This public Office link requires a resource key.',
        };
      case 'unsupported-or-corrupted-office-file':
        return {
          state: 'unsupported-or-corrupted-office-file',
          message:
            structureResult.error?.message ??
            'Office file is unsupported or corrupted.',
        };
      default:
        return {
          state: 'failed',
          message: structureResult.error?.message ?? 'Resolution failed.',
        };
    }
  }

  return { state: 'ready', message: null };
}

function isReadyExplorerState(state: ExplorerStatus) {
  return (
    state === 'ready' ||
    state === 'authenticated-accessible' ||
    state === 'public-file' ||
    state === 'office-authorized' ||
    state === 'office-public'
  );
}

function buildDocsNodes(
  tabs: readonly any[],
  selectedIds: Set<string>,
): ExplorerTreeNode[] {
  return tabs.map((tab) => ({
    badge: tab.isLegacyFallback
      ? 'Legacy'
      : tab.isActive
        ? 'Active'
        : undefined,
    children: buildDocsNodes(tab.children ?? [], selectedIds),
    id: tab.id,
    isActive: tab.isActive,
    label: tab.title,
    link: tab.webViewLink,
    linkCapability: 'deep-link',
    selected: selectedIds.has(tab.id),
  }));
}

function buildSheetsNodes(
  result: any,
  selectedIds: Set<string>,
): ExplorerTreeNode[] {
  if (!result.ok) {
    return [];
  }

  const sheetNodes = (result.structure.sheets ?? []).map((sheet: any) => ({
    badge: sheet.isHidden ? 'Hidden' : sheet.isActive ? 'Active' : undefined,
    id: sheet.id,
    isActive: sheet.isActive,
    isHidden: sheet.isHidden,
    label: sheet.title,
    link: sheet.webViewLink,
    linkCapability: 'deep-link',
    selected: selectedIds.has(sheet.id),
  }));
  const namedRangeNodes = (result.structure.namedRanges ?? []).map(
    (namedRange: any) => ({
      badge: 'Named range',
      id: namedRange.id,
      label: namedRange.name,
      link: namedRange.webViewLink,
      linkCapability: 'deep-link',
      selected: selectedIds.has(namedRange.id),
    }),
  );

  return [...sheetNodes, ...namedRangeNodes];
}

function buildSlidesNodes(
  result: any,
  selectedIds: Set<string>,
): ExplorerTreeNode[] {
  if (!result.ok) {
    return [];
  }

  return (result.structure.slides ?? []).map((slide: any) => ({
    badge: slide.hasNotes ? 'Notes' : slide.isActive ? 'Active' : undefined,
    id: slide.id,
    isActive: slide.isActive,
    label: slide.title,
    link: slide.webViewLink,
    linkCapability: 'deep-link',
    selected: selectedIds.has(slide.id),
  }));
}

function buildOfficeOutlineNodes(
  outline: readonly any[],
  selectedIds: Set<string>,
): ExplorerTreeNode[] {
  return outline.map((node) => ({
    badge:
      node.kind === 'bookmark'
        ? 'Bookmark'
        : node.kind === 'section'
          ? 'Section'
          : `H${node.level}`,
    children: buildOfficeOutlineNodes(node.children ?? [], selectedIds),
    id: node.id,
    label: node.title,
    link: node.webViewLink,
    linkCapability: node.linkCapability,
    selected: selectedIds.has(node.id),
  }));
}

function buildOfficeWorksheetNodes(
  result: any,
  selectedIds: Set<string>,
): ExplorerTreeNode[] {
  if (!result.ok) {
    return [];
  }

  return (result.structure.worksheets ?? []).map((worksheet: any) => ({
    badge: worksheet.isHidden ? 'Hidden' : `Sheet ${worksheet.order + 1}`,
    id: worksheet.id,
    label: worksheet.title,
    link: worksheet.webViewLink,
    linkCapability: worksheet.linkCapability,
    selected: selectedIds.has(worksheet.id),
  }));
}

function buildOfficeSlideNodes(
  result: any,
  selectedIds: Set<string>,
): ExplorerTreeNode[] {
  if (!result.ok) {
    return [];
  }

  return (result.structure.slides ?? []).map((slide: any) => ({
    badge: `Slide ${slide.order + 1}`,
    id: slide.id,
    label: slide.title,
    link: slide.webViewLink,
    linkCapability: slide.linkCapability,
    selected: selectedIds.has(slide.id),
  }));
}

function getResolvedStructureFileLink(structure: any): string | null {
  return typeof structure?.structure?.webViewLink === 'string'
    ? structure.structure.webViewLink
    : null;
}

function isOfficeStructureKind(kind: string | null | undefined) {
  return (
    kind === 'office-docx' || kind === 'office-pptx' || kind === 'office-xlsx'
  );
}

function flattenTree(nodes: ExplorerTreeNode[]): ExplorerTreeNode[] {
  const result: ExplorerTreeNode[] = [];
  for (const node of nodes) {
    result.push(node);
    if (node.children?.length) {
      result.push(...flattenTree(node.children));
    }
  }
  return result;
}

function getResolvedTreeNodeIds(resolved: ExplorerResolvedFile) {
  const ids = new Set<string>();

  if (!resolved.structure?.ok) {
    return ids;
  }

  const structure = resolved.structure as any;

  if (structure.kind === 'google-docs') {
    const walk = (tabs: readonly any[]) => {
      for (const tab of tabs) {
        ids.add(tab.id);
        walk(tab.children ?? []);
      }
    };
    walk(structure.structure.tabs ?? []);
  }

  if (structure.kind === 'google-sheets') {
    for (const sheet of structure.structure.sheets ?? []) {
      ids.add(sheet.id);
    }
    for (const namedRange of structure.structure.namedRanges ?? []) {
      ids.add(namedRange.id);
    }
  }

  if (structure.kind === 'google-slides') {
    for (const slide of structure.structure.slides ?? []) {
      ids.add(slide.id);
    }
  }

  return ids;
}

function getResolvedActiveInternalId(resolved: ExplorerResolvedFile) {
  if (!resolved.structure?.ok) {
    return null;
  }

  const structure = resolved.structure as any;

  if (structure.kind === 'google-docs') {
    return structure.structure.activeTabId ?? null;
  }

  if (structure.kind === 'google-sheets') {
    const activeSheet = (structure.structure.sheets ?? []).find(
      (sheet: any) => sheet.isActive,
    );
    return activeSheet?.id ?? null;
  }

  if (structure.kind === 'google-slides') {
    const activeSlide = (structure.structure.slides ?? []).find(
      (slide: any) => slide.isActive,
    );
    return activeSlide?.id ?? null;
  }

  return null;
}

function statusLabel(state: ExplorerStatus) {
  switch (state) {
    case 'authenticated-accessible':
      return 'Ready - authenticated';
    case 'download-disabled':
      return 'Download disabled';
    case 'configuration-error':
      return 'Configuration error';
    case 'additional-oauth-consent-required':
      return 'Additional OAuth consent required';
    case 'bridge-unavailable':
      return 'Bridge unavailable';
    case 'file-not-found':
      return 'File not found';
    case 'file-not-public':
      return 'File not public';
    case 'resource-key-required':
      return 'Public link requires resource key';
    case 'authorization-required':
      return 'Authorization required';
    case 'not-supported':
      return 'Not supported';
    case 'office-authorization-required':
      return 'Authorize Office file';
    case 'office-authorized':
      return 'Ready - Office authorized';
    case 'office-file-too-large':
      return 'Office file too large';
    case 'office-public':
      return 'Ready - Office public';
    case 'permission-denied':
      return 'Permission denied';
    case 'public-file':
      return 'Ready - public';
    case 'sign-in-required':
      return 'Sign in required';
    case 'unsupported-file-type':
      return 'Office file unsupported';
    case 'unsupported-or-corrupted-office-file':
      return 'Unsupported or corrupted Office file';
    case 'unsupported-url':
      return 'Unsupported URL';
    case 'rate-limited':
      return 'Rate limited';
    case 'failed':
      return 'Failed';
    case 'stale':
      return 'Stale';
    case 'loading':
      return 'Loading';
    case 'ready':
      return 'Ready';
    default:
      return 'Unresolved';
  }
}

function ExplorerTree({
  nodes,
  onToggle,
  onCopyLink,
}: {
  nodes: ExplorerTreeNode[];
  onToggle: (id: string, checked: boolean) => void;
  onCopyLink: (node: ExplorerTreeNode) => void;
}) {
  return (
    <ul className="explorer-tree">
      {nodes.map((node) => (
        <li key={node.id} className="explorer-tree__item">
          <label className="explorer-item">
            <input
              type="checkbox"
              checked={node.selected}
              onChange={(event) => onToggle(node.id, event.target.checked)}
              aria-label={`Select ${node.label}`}
            />
            <span className="explorer-item__label">{node.label}</span>
            {node.badge ? (
              <span className="explorer-badge">{node.badge}</span>
            ) : null}
            {node.link && node.linkCapability === 'deep-link' ? (
              <button type="button" onClick={() => onCopyLink(node)}>
                Copy link
              </button>
            ) : null}
          </label>
          {node.children?.length ? (
            <div className="explorer-tree__children">
              <ExplorerTree
                nodes={node.children}
                onToggle={onToggle}
                onCopyLink={onCopyLink}
              />
            </div>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

export function ExplorerWorkspaceView() {
  const runtime = useMemo(() => getRuntimeMessageClient(), []);
  const draftRepository = useMemo(() => createExplorerDraftRepository(), []);
  const pickerBridgeConfig = useMemo(
    () => resolvePickerBridgeBuildConfig(import.meta.env as PickerBridgeEnv),
    [],
  );
  const [scanScope, setScanScope] = useState<'current-window' | 'all-windows'>(
    'current-window',
  );
  const [sessionKey, setSessionKey] = useState('global');
  const [isHydrated, setIsHydrated] = useState(false);
  const [scanMessage, setScanMessage] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [browserFiles, setBrowserFiles] = useState<CollectorTabRecord[]>([]);
  const [pickerAvailability, setPickerAvailability] =
    useState<FileSelectionAvailability | null>(null);
  const [pickerSelectionState, setPickerSelectionState] = useState<
    | 'idle'
    | 'opening'
    | 'awaiting-selection'
    | 'selected'
    | 'cancelled'
    | 'expired'
    | 'failed'
  >('idle');
  const [resolvedFiles, setResolvedFiles] = useState<
    Record<string, ExplorerResolvedFile | null>
  >({});
  const [fileStates, setFileStates] = useState<Record<string, ExplorerStatus>>(
    {},
  );
  const [fileMessages, setFileMessages] = useState<
    Record<string, string | null>
  >({});
  const [selectedInternalIds, setSelectedInternalIds] = useState<
    Record<string, Set<string>>
  >({});
  const selectedInternalIdsRef = useRef(selectedInternalIds);
  const deferredScanMessage = useDeferredValue(scanMessage);
  const fileSelectionProvider = useMemo(
    () =>
      pickerBridgeConfig.configured
        ? createPickerBridgeFileSelectionProvider({
            async getAvailability() {
              return {
                message: 'Picker bridge is configured.',
                reasonCode: 'bridge-configured',
                status: 'ready',
              };
            },
            async selectFiles() {
              if (!runtime?.sendMessage) {
                return {
                  error: {
                    code: 'unavailable',
                    message: 'Background is unavailable.',
                  },
                  files: [],
                  ok: false,
                };
              }

              return sendPickerSelectFiles({
                sendMessage: runtime.sendMessage,
              });
            },
          })
        : createUnavailableFileSelectionProvider({
            message:
              'Picker is unavailable until a compliant companion bridge is configured.',
            reasonCode: 'picker-bridge-missing',
            status: 'not-configured',
          }),
    [pickerBridgeConfig.configured, runtime],
  );

  useEffect(() => {
    selectedInternalIdsRef.current = selectedInternalIds;
  }, [selectedInternalIds]);

  useEffect(() => {
    void fileSelectionProvider.getAvailability().then(setPickerAvailability);
  }, [fileSelectionProvider]);

  useEffect(() => {
    let cancelled = false;

    async function restoreDraft() {
      const browserApi = globalThis as typeof globalThis & {
        browser?: {
          windows?: {
            getCurrent?: () => Promise<{ id?: number | null }>;
          };
        };
      };

      const currentWindow = browserApi.browser?.windows?.getCurrent
        ? await browserApi.browser.windows.getCurrent().catch(() => null)
        : null;
      const currentWindowId = currentWindow?.id ?? null;
      const nextSessionKey =
        typeof currentWindowId === 'number'
          ? `window:${currentWindowId}`
          : 'global';

      if (cancelled) {
        return;
      }

      setSessionKey(nextSessionKey);

      const draft = await draftRepository.loadDraft(nextSessionKey);
      if (cancelled) {
        return;
      }

      if (!draft) {
        setBrowserFiles([]);
        setResolvedFiles({});
        setFileStates({});
        setFileMessages({});
        setSelectedInternalIds({});
        setScanScope('current-window');
        setIsHydrated(true);
        return;
      }

      setBrowserFiles(
        draft.files.map((file) => file.browserTab as CollectorTabRecord),
      );
      setResolvedFiles(
        Object.fromEntries(
          draft.files
            .filter((file) => file.resolved)
            .map((file) => [file.browserTab.recordId, file.resolved]),
        ),
      );
      setFileStates(
        Object.fromEntries(
          draft.files.map((file) => [file.browserTab.recordId, file.fileState]),
        ),
      );
      const nextMessages = Object.fromEntries(
        draft.files.map((file) => {
          const validIds = file.resolved
            ? getResolvedTreeNodeIds(file.resolved)
            : null;
          const selected = validIds
            ? file.selectedInternalIds.filter((itemId) => validIds.has(itemId))
            : file.selectedInternalIds;
          const selectionChanged =
            validIds !== null &&
            selected.length !== file.selectedInternalIds.length;

          return [
            file.browserTab.recordId,
            selectionChanged
              ? 'Some selections were removed because the file structure changed.'
              : file.fileMessage,
          ];
        }),
      );
      setFileMessages(nextMessages);
      setSelectedInternalIds(
        Object.fromEntries(
          draft.files.map((file) => {
            const validIds = file.resolved
              ? getResolvedTreeNodeIds(file.resolved)
              : null;
            const selected = validIds
              ? file.selectedInternalIds.filter((itemId) =>
                  validIds.has(itemId),
                )
              : file.selectedInternalIds;

            return [file.browserTab.recordId, new Set(selected)];
          }),
        ),
      );
      setScanScope(draft.scanScope);
      setScanMessage(
        draft.files.length > 0 ? 'Restored Explorer draft state.' : null,
      );
      setIsHydrated(true);
    }

    void restoreDraft();

    return () => {
      cancelled = true;
    };
  }, [draftRepository]);

  useEffect(() => {
    if (!isHydrated) {
      return;
    }

    const draft: ExplorerDraft = {
      files: browserFiles.map((file) => {
        const resolved = resolvedFiles[file.recordId] ?? null;
        const selected = Array.from(selectedInternalIds[file.recordId] ?? []);
        const validIds = resolved ? getResolvedTreeNodeIds(resolved) : null;
        const filteredSelected = validIds
          ? selected.filter((id) => validIds.has(id))
          : selected;
        const driveMetadata = resolved?.drive.ok
          ? (resolved.drive.metadata as any)
          : null;

        return {
          activeInternalId: resolved
            ? getResolvedActiveInternalId(resolved)
            : null,
          browserTab: file,
          expandedNodeIds: resolved
            ? Array.from(getResolvedTreeNodeIds(resolved))
            : [],
          fileMessage: fileMessages[file.recordId] ?? null,
          fileState: fileStates[file.recordId] ?? 'unresolved',
          lastResolvedModifiedTime: driveMetadata?.modifiedTime ?? null,
          lastResolvedRevisionId: driveMetadata?.revisionId ?? null,
          resolved,
          selectedInternalIds: filteredSelected,
        };
      }),
      scanScope,
      schemaVersion: 1,
      sessionKey,
      updatedAt: new Date().toISOString(),
    };

    void draftRepository.saveDraft(draft);
  }, [
    browserFiles,
    draftRepository,
    fileMessages,
    fileStates,
    isHydrated,
    scanScope,
    selectedInternalIds,
    resolvedFiles,
    sessionKey,
  ]);

  async function handleScan() {
    if (!runtime?.sendMessage) {
      setScanMessage('Background unavailable.');
      return;
    }

    setIsScanning(true);
    setScanMessage(null);

    try {
      const response = await sendCollectorScanTabs(
        { sendMessage: runtime.sendMessage },
        { scope: scanScope },
      );

      const scannedTabs = normalizeScannedTabs(response.payload.tabs);
      const supportedTabs = scannedTabs.filter(
        (tab) =>
          tab.isWorkspaceUrl &&
          tab.isSupported &&
          (tab.fileType === 'google-docs' ||
            tab.fileType === 'google-sheets' ||
            tab.fileType === 'google-slides'),
      );
      const normalizedTabs = deduplicateCollectorTabs(
        supportedTabs,
        'workspace-file',
      );
      const nextRecordIds = new Set(
        normalizedTabs.tabs.map((tab) => tab.recordId),
      );

      setBrowserFiles(normalizedTabs.tabs);
      setResolvedFiles((current) =>
        Object.fromEntries(
          Object.entries(current).filter(([recordId]) =>
            nextRecordIds.has(recordId),
          ),
        ),
      );
      setFileStates((current) =>
        Object.fromEntries(
          Object.entries(current).filter(([recordId]) =>
            nextRecordIds.has(recordId),
          ),
        ),
      );
      setFileMessages((current) =>
        Object.fromEntries(
          Object.entries(current).filter(([recordId]) =>
            nextRecordIds.has(recordId),
          ),
        ),
      );
      setSelectedInternalIds((current) =>
        Object.fromEntries(
          Object.entries(current).filter(([recordId]) =>
            nextRecordIds.has(recordId),
          ),
        ),
      );
      setScanMessage(
        `Scanned ${response.payload.tabs.length} tabs. Found ${normalizedTabs.tabs.length} supported Workspace files. Ignored ${scannedTabs.length - supportedTabs.length} unsupported tabs.`,
      );
    } catch (error) {
      setScanMessage(error instanceof Error ? error.message : 'Scan failed.');
    } finally {
      setIsScanning(false);
    }
  }

  async function handlePickerSelectFiles() {
    if (!fileSelectionProvider) {
      setPickerSelectionState('failed');
      setScanMessage('Picker is unavailable.');
      return;
    }

    setPickerSelectionState('opening');
    setScanMessage('Opening Picker bridge...');

    try {
      setPickerSelectionState('awaiting-selection');
      const selection = await fileSelectionProvider.selectFiles();

      if (!selection.ok) {
        setPickerSelectionState(
          selection.error.code === 'cancelled'
            ? 'cancelled'
            : selection.error.code === 'expired'
              ? 'expired'
              : 'failed',
        );
        setScanMessage(selection.error.message);
        return;
      }

      const existingFileIds = new Set(
        browserFiles.flatMap((file) => (file.fileId ? [file.fileId] : [])),
      );
      const nextFiles = selection.files
        .filter((file) => !existingFileIds.has(file.fileId))
        .map((file, index) =>
          createPickerCollectorTabRecord(file, browserFiles.length + index + 1),
        );

      if (nextFiles.length === 0) {
        setPickerSelectionState('selected');
        setScanMessage('Picker selection contained only duplicate files.');
        return;
      }

      setBrowserFiles((current) => [...current, ...nextFiles]);
      setPickerSelectionState('selected');
      setScanMessage(`Added ${nextFiles.length} picked files.`);
    } catch (error) {
      setPickerSelectionState('failed');
      setScanMessage(
        error instanceof Error ? error.message : 'Picker selection failed.',
      );
    }
  }

  async function handleAuthorizeOfficeFile(file: CollectorTabRecord) {
    if (!fileSelectionProvider) {
      setFileMessages((current) => ({
        ...current,
        [file.recordId]: 'Picker is unavailable.',
      }));
      return;
    }

    setPickerSelectionState('opening');
    setFileMessages((current) => ({
      ...current,
      [file.recordId]:
        'Select the same Office file in Picker to authorize downloads.',
    }));

    try {
      setPickerSelectionState('awaiting-selection');
      const selection = await fileSelectionProvider.selectFiles();
      if (!selection.ok) {
        setPickerSelectionState(
          selection.error.code === 'cancelled'
            ? 'cancelled'
            : selection.error.code === 'expired'
              ? 'expired'
              : 'failed',
        );
        setFileMessages((current) => ({
          ...current,
          [file.recordId]: selection.error.message,
        }));
        return;
      }

      const matchedFile = selection.files.find(
        (selectedFile) => selectedFile.fileId === file.fileId,
      );
      if (!matchedFile) {
        setPickerSelectionState('selected');
        setFileMessages((current) => ({
          ...current,
          [file.recordId]:
            'Picker did not authorize the expected Office file. Select the same file and try again.',
        }));
        return;
      }

      const pickerRecord = createPickerCollectorTabRecord(
        matchedFile,
        file.browserOrder,
      );
      const authorizedRecord = {
        ...pickerRecord,
        browserOrder: file.browserOrder,
        recordId: file.recordId,
      };
      setBrowserFiles((current) =>
        current.map((currentFile) =>
          currentFile.recordId === file.recordId
            ? authorizedRecord
            : currentFile,
        ),
      );
      setPickerSelectionState('selected');
      await resolveFile(authorizedRecord);
    } catch (error) {
      setPickerSelectionState('failed');
      setFileMessages((current) => ({
        ...current,
        [file.recordId]:
          error instanceof Error
            ? error.message
            : 'Office authorization failed.',
      }));
    }
  }

  async function resolveFile(file: CollectorTabRecord) {
    if (!runtime?.sendMessage) {
      setFileMessages((current) => ({
        ...current,
        [file.recordId]: 'Background unavailable.',
      }));
      return;
    }

    setFileStates((current) => ({ ...current, [file.recordId]: 'loading' }));
    setFileMessages((current) => ({ ...current, [file.recordId]: null }));

    try {
      const result = await sendExplorerResolveFile(
        { sendMessage: runtime.sendMessage },
        {
          fileId: file.fileId ?? file.recordId,
          resourceKey: file.resourceKey ?? file.parsedUrl?.resourceKey,
          source: file.windowId === 0 ? 'picker' : 'browser-tab',
          sourceUrl: file.sourceUrl,
        },
      );

      const mapped = mapExplorerStatus(result);
      const previousResolved = resolvedFiles[file.recordId] ?? null;
      const previousDrive = previousResolved?.drive as any;
      const nextDrive = result.drive as any;
      const previousSignal = previousResolved?.drive.ok
        ? {
            modifiedTime: previousDrive.metadata.modifiedTime ?? null,
            revisionId: previousDrive.metadata.revisionId ?? null,
          }
        : null;
      const nextSignal = result.drive.ok
        ? {
            modifiedTime: nextDrive.metadata.modifiedTime ?? null,
            revisionId: nextDrive.metadata.revisionId ?? null,
          }
        : null;
      const structureIds = result.structure?.ok
        ? getResolvedTreeNodeIds(result)
        : null;
      const existingSelection =
        selectedInternalIdsRef.current[file.recordId] ?? new Set<string>();
      const nextSelection =
        structureIds !== null
          ? new Set(
              [...existingSelection].filter((itemId) =>
                structureIds.has(itemId),
              ),
            )
          : existingSelection;
      const selectionChanged =
        structureIds !== null && nextSelection.size !== existingSelection.size;
      const staleResolved =
        previousSignal !== null &&
        nextSignal !== null &&
        (previousSignal.modifiedTime !== nextSignal.modifiedTime ||
          previousSignal.revisionId !== nextSignal.revisionId);
      const nextState: ExplorerStatus =
        staleResolved && isReadyExplorerState(mapped.state)
          ? 'stale'
          : mapped.state;
      const nextMessage =
        staleResolved && isReadyExplorerState(mapped.state)
          ? 'File changed since the last saved selection.'
          : selectionChanged
            ? 'Some selections were removed because the file structure changed.'
            : mapped.message;

      setResolvedFiles((current) => ({ ...current, [file.recordId]: result }));
      setFileStates((current) => ({ ...current, [file.recordId]: nextState }));
      setFileMessages((current) => ({
        ...current,
        [file.recordId]: nextMessage,
      }));
      if (structureIds !== null) {
        setSelectedInternalIds((current) => ({
          ...current,
          [file.recordId]: nextSelection,
        }));
      }
    } catch (error) {
      setFileStates((current) => ({ ...current, [file.recordId]: 'failed' }));
      setFileMessages((current) => ({
        ...current,
        [file.recordId]:
          error instanceof Error ? error.message : 'Resolution failed.',
      }));
    }
  }

  function toggleInternalSelection(
    fileId: string,
    itemId: string,
    checked: boolean,
  ) {
    setSelectedInternalIds((current) => {
      const next = new Set(current[fileId] ?? []);
      if (checked) {
        next.add(itemId);
      } else {
        next.delete(itemId);
      }
      return {
        ...current,
        [fileId]: next,
      };
    });
  }

  function setTreeSelection(
    fileId: string,
    itemIds: string[],
    checked: boolean,
  ) {
    setSelectedInternalIds((current) => {
      const next = new Set(current[fileId] ?? []);
      if (checked) {
        for (const itemId of itemIds) {
          next.add(itemId);
        }
      } else {
        for (const itemId of itemIds) {
          next.delete(itemId);
        }
      }
      return {
        ...current,
        [fileId]: next,
      };
    });
  }

  function removeFile(fileId: string) {
    setBrowserFiles((current) =>
      current.filter((file) => file.recordId !== fileId),
    );
    setResolvedFiles((current) => {
      const next = { ...current };
      delete next[fileId];
      return next;
    });
    setFileStates((current) => {
      const next = { ...current };
      delete next[fileId];
      return next;
    });
    setFileMessages((current) => {
      const next = { ...current };
      delete next[fileId];
      return next;
    });
    setSelectedInternalIds((current) => {
      const next = { ...current };
      delete next[fileId];
      return next;
    });
  }

  const selectedLinkCount = Object.values(selectedInternalIds).reduce(
    (count, value) => count + value.size,
    0,
  );
  const fileSelectionProviderLabel = pickerAvailability
    ? getPickerAvailabilityLabel(pickerAvailability)
    : 'Picker not configured';

  async function copyNodeLink(node: ExplorerTreeNode) {
    if (!node.link || node.linkCapability !== 'deep-link') {
      return;
    }
    await copyTextToClipboard({
      text: `${node.label}: ${node.link}`,
      document,
      navigatorClipboard: getCopyAdapter(),
    });
    setScanMessage(`Copied link for ${node.label}.`);
  }

  async function copyFileLink(fileTitle: string, link: string) {
    await copyTextToClipboard({
      text: `${fileTitle} (file link): ${link}`,
      document,
      navigatorClipboard: getCopyAdapter(),
    });
    setScanMessage(`Copied file link for ${fileTitle}.`);
  }

  async function copySelectedLinks() {
    const lines: string[] = [];
    const seenLinks = new Set<string>();
    let sharedFileLinkSelections = 0;

    for (const file of browserFiles) {
      const resolved = resolvedFiles[file.recordId] as any;
      if (!resolved?.structure || !resolved.structure.ok) {
        continue;
      }

      const selected = selectedInternalIds[file.recordId] ?? new Set<string>();
      const structure = resolved.structure as any;

      if (structure.kind === 'google-docs') {
        const walk = (tabs: readonly any[]) => {
          for (const tab of tabs) {
            if (selected.has(tab.id)) {
              if (!seenLinks.has(tab.webViewLink)) {
                seenLinks.add(tab.webViewLink);
                lines.push(`${tab.title}: ${tab.webViewLink}`);
              }
            }
            walk(tab.children ?? []);
          }
        };

        walk(structure.structure.tabs ?? []);
      }

      if (structure.kind === 'google-sheets') {
        for (const sheet of structure.structure.sheets ?? []) {
          if (selected.has(sheet.id)) {
            if (!seenLinks.has(sheet.webViewLink)) {
              seenLinks.add(sheet.webViewLink);
              lines.push(`${sheet.title}: ${sheet.webViewLink}`);
            }
          }
        }
        for (const namedRange of structure.structure.namedRanges ?? []) {
          if (selected.has(namedRange.id)) {
            if (!seenLinks.has(namedRange.webViewLink)) {
              seenLinks.add(namedRange.webViewLink);
              lines.push(`${namedRange.name}: ${namedRange.webViewLink}`);
            }
          }
        }
      }

      if (structure.kind === 'google-slides') {
        for (const slide of structure.structure.slides ?? []) {
          if (selected.has(slide.id)) {
            if (!seenLinks.has(slide.webViewLink)) {
              seenLinks.add(slide.webViewLink);
              lines.push(`${slide.title}: ${slide.webViewLink}`);
            }
          }
        }
      }
      if (structure.kind === 'office-docx') {
        const fileLink = getResolvedStructureFileLink(structure);
        let includedFileLink = false;
        const walk = (outline: readonly any[]) => {
          for (const node of outline) {
            if (selected.has(node.id)) {
              if (node.linkCapability === 'deep-link' && node.webViewLink) {
                if (!seenLinks.has(node.webViewLink)) {
                  seenLinks.add(node.webViewLink);
                  lines.push(`${node.title}: ${node.webViewLink}`);
                }
              } else if (!includedFileLink && fileLink) {
                includedFileLink = true;
                sharedFileLinkSelections += 1;
                if (!seenLinks.has(fileLink)) {
                  seenLinks.add(fileLink);
                  lines.push(
                    `${file.title || 'Untitled file'} (file link): ${fileLink}`,
                  );
                }
              }
            }
            walk(node.children ?? []);
          }
        };
        walk(structure.structure.outline ?? []);
      }
      if (structure.kind === 'office-pptx') {
        const fileLink = getResolvedStructureFileLink(structure);
        let includedFileLink = false;
        for (const slide of structure.structure.slides ?? []) {
          if (selected.has(slide.id)) {
            if (slide.linkCapability === 'deep-link' && slide.webViewLink) {
              if (!seenLinks.has(slide.webViewLink)) {
                seenLinks.add(slide.webViewLink);
                lines.push(`${slide.title}: ${slide.webViewLink}`);
              }
            } else if (!includedFileLink && fileLink) {
              includedFileLink = true;
              sharedFileLinkSelections += 1;
              if (!seenLinks.has(fileLink)) {
                seenLinks.add(fileLink);
                lines.push(
                  `${file.title || 'Untitled file'} (file link): ${fileLink}`,
                );
              }
            }
          }
        }
      }
      if (structure.kind === 'office-xlsx') {
        const fileLink = getResolvedStructureFileLink(structure);
        let includedFileLink = false;
        for (const worksheet of structure.structure.worksheets ?? []) {
          if (selected.has(worksheet.id)) {
            if (
              worksheet.linkCapability === 'deep-link' &&
              worksheet.webViewLink
            ) {
              if (!seenLinks.has(worksheet.webViewLink)) {
                seenLinks.add(worksheet.webViewLink);
                lines.push(`${worksheet.title}: ${worksheet.webViewLink}`);
              }
            } else if (!includedFileLink && fileLink) {
              includedFileLink = true;
              sharedFileLinkSelections += 1;
              if (!seenLinks.has(fileLink)) {
                seenLinks.add(fileLink);
                lines.push(
                  `${file.title || 'Untitled file'} (file link): ${fileLink}`,
                );
              }
            }
          }
        }
      }
    }

    if (lines.length === 0) {
      setScanMessage('Select internal items before copying links.');
      return;
    }

    await copyTextToClipboard({
      text: lines.join('\n'),
      document,
      navigatorClipboard: getCopyAdapter(),
    });
    setScanMessage(
      sharedFileLinkSelections > 0
        ? `Copied ${lines.length} links. ${sharedFileLinkSelections} Office selection groups use a shared file link.`
        : `Copied ${lines.length} links.`,
    );
  }

  function selectVisibleInternalItems() {
    setSelectedInternalIds((current) => {
      const next = { ...current };
      for (const file of browserFiles) {
        const resolved = resolvedFiles[file.recordId] as any;
        if (!resolved?.structure || !resolved.structure.ok) {
          continue;
        }

        const structure = resolved.structure as any;
        const ids: string[] = [];
        if (structure.kind === 'google-docs') {
          const walk = (tabs: readonly any[]) => {
            for (const tab of tabs) {
              ids.push(tab.id);
              walk(tab.children ?? []);
            }
          };
          walk(structure.structure.tabs ?? []);
        }
        if (structure.kind === 'google-sheets') {
          ids.push(
            ...(structure.structure.sheets ?? []).map((sheet: any) => sheet.id),
            ...(structure.structure.namedRanges ?? []).map(
              (namedRange: any) => namedRange.id,
            ),
          );
        }
        if (structure.kind === 'google-slides') {
          ids.push(
            ...(structure.structure.slides ?? []).map((slide: any) => slide.id),
          );
        }
        if (structure.kind === 'office-docx') {
          const walk = (outline: readonly any[]) => {
            for (const node of outline) {
              ids.push(node.id);
              walk(node.children ?? []);
            }
          };
          walk(structure.structure.outline ?? []);
        }
        if (structure.kind === 'office-pptx') {
          ids.push(
            ...(structure.structure.slides ?? []).map((slide: any) => slide.id),
          );
        }
        if (structure.kind === 'office-xlsx') {
          ids.push(
            ...(structure.structure.worksheets ?? []).map(
              (worksheet: any) => worksheet.id,
            ),
          );
        }

        next[file.recordId] = new Set(ids);
      }
      return next;
    });
  }

  function deselectAllInternalItems() {
    setSelectedInternalIds({});
  }

  const fileRows = browserFiles.map((file) => {
    const resolved = resolvedFiles[file.recordId];
    const state = fileStates[file.recordId] ?? 'unresolved';
    const message = fileMessages[file.recordId];
    const selected = selectedInternalIds[file.recordId] ?? new Set<string>();
    const structure =
      resolved?.structure && resolved.structure.ok
        ? (resolved.structure as any)
        : null;
    const driveMetadata = resolved?.drive.ok
      ? (resolved.drive.metadata as any)
      : null;
    const officeFileLink =
      structure && isOfficeStructureKind(structure.kind)
        ? getResolvedStructureFileLink(structure)
        : null;

    const nodes =
      structure?.kind === 'google-docs'
        ? buildDocsNodes(structure.structure.tabs, selected)
        : structure?.kind === 'google-sheets'
          ? buildSheetsNodes(structure, selected)
          : structure?.kind === 'google-slides'
            ? buildSlidesNodes(structure, selected)
            : structure?.kind === 'office-docx'
              ? buildOfficeOutlineNodes(
                  structure.structure.outline ?? [],
                  selected,
                )
              : structure?.kind === 'office-pptx'
                ? buildOfficeSlideNodes(structure, selected)
                : structure?.kind === 'office-xlsx'
                  ? buildOfficeWorksheetNodes(structure, selected)
                  : [];
    const allNodeIds = flattenTree(nodes).map((node) => node.id);
    const allSelected =
      allNodeIds.length > 0 && allNodeIds.every((id) => selected.has(id));
    const someSelected =
      selected.size > 0 &&
      allNodeIds.some((id) => selected.has(id)) &&
      !allSelected;

    return (
      <article key={file.recordId} className="explorer-file-card">
        <div className="explorer-file-card__header">
          <label className="explorer-file-card__select">
            <input
              ref={(input) => {
                if (input) {
                  input.indeterminate = someSelected;
                }
              }}
              type="checkbox"
              checked={allSelected}
              onChange={(event) =>
                setTreeSelection(
                  file.recordId,
                  allNodeIds,
                  event.target.checked,
                )
              }
              aria-label={`Select ${file.title}`}
            />
            <span>{file.title || 'Untitled file'}</span>
          </label>
          <span className="explorer-file-card__status">
            {statusLabel(state)}
          </span>
        </div>

        <div className="explorer-file-card__meta">
          <span>{file.fileType}</span>
          {driveMetadata?.isReadOnly ? <span>Read-only</span> : null}
          {driveMetadata?.isSharedDriveItem ? <span>Shared drive</span> : null}
          {driveMetadata?.shortcut ? <span>Shortcut</span> : null}
        </div>

        <div className="collector-button-row">
          <button
            type="button"
            onClick={() => void resolveFile(file)}
            disabled={state === 'loading'}
          >
            {state === 'unresolved' ? 'Resolve file' : 'Refresh metadata'}
          </button>
          {state === 'office-authorization-required' ? (
            <button
              type="button"
              onClick={() => void handleAuthorizeOfficeFile(file)}
              disabled={
                pickerSelectionState === 'opening' ||
                pickerSelectionState === 'awaiting-selection' ||
                pickerAvailability?.status !== 'ready'
              }
            >
              Authorize Office file
            </button>
          ) : null}
          {officeFileLink ? (
            <button
              type="button"
              onClick={() =>
                void copyFileLink(file.title || 'Untitled file', officeFileLink)
              }
            >
              Copy file link
            </button>
          ) : null}
          <button type="button" onClick={() => removeFile(file.recordId)}>
            Remove
          </button>
          <button
            type="button"
            onClick={() => setTreeSelection(file.recordId, allNodeIds, true)}
          >
            Select visible
          </button>
          <button
            type="button"
            onClick={() => setTreeSelection(file.recordId, allNodeIds, false)}
          >
            Deselect all
          </button>
        </div>

        {message ? (
          <p className="collector-helper-text" role="status">
            {message}
          </p>
        ) : null}

        {structure ? (
          <Fragment>
            {structure.kind === 'google-docs' ? (
              <ExplorerTree
                nodes={nodes}
                onToggle={(id, checked) =>
                  toggleInternalSelection(file.recordId, id, checked)
                }
                onCopyLink={copyNodeLink}
              />
            ) : null}
            {structure.kind === 'google-sheets' ? (
              <ExplorerTree
                nodes={nodes}
                onToggle={(id, checked) =>
                  toggleInternalSelection(file.recordId, id, checked)
                }
                onCopyLink={copyNodeLink}
              />
            ) : null}
            {structure.kind === 'google-slides' ? (
              <ExplorerTree
                nodes={nodes}
                onToggle={(id, checked) =>
                  toggleInternalSelection(file.recordId, id, checked)
                }
                onCopyLink={copyNodeLink}
              />
            ) : null}
            {structure.kind === 'office-docx' ? (
              <ExplorerTree
                nodes={nodes}
                onToggle={(id, checked) =>
                  toggleInternalSelection(file.recordId, id, checked)
                }
                onCopyLink={copyNodeLink}
              />
            ) : null}
            {structure.kind === 'office-pptx' ? (
              <ExplorerTree
                nodes={nodes}
                onToggle={(id, checked) =>
                  toggleInternalSelection(file.recordId, id, checked)
                }
                onCopyLink={copyNodeLink}
              />
            ) : null}
            {structure.kind === 'office-xlsx' ? (
              <ExplorerTree
                nodes={nodes}
                onToggle={(id, checked) =>
                  toggleInternalSelection(file.recordId, id, checked)
                }
                onCopyLink={copyNodeLink}
              />
            ) : null}
          </Fragment>
        ) : null}
      </article>
    );
  });

  return (
    <section className="view-panel" aria-labelledby="Explorer">
      <div className="view-panel__header">
        <p className="eyebrow">Workspace BatchFlow</p>
        <h2>Explorer</h2>
        <p>Browser tabs feed file records. Each file resolves independently.</p>
      </div>

      <section className="collector-section" aria-label="Explorer controls">
        <div className="collector-grid collector-grid--filters">
          <label className="collector-field">
            <span>Scan scope</span>
            <select
              aria-label="Explorer scan scope"
              value={scanScope}
              onChange={(event) =>
                setScanScope(
                  event.target.value as 'current-window' | 'all-windows',
                )
              }
            >
              <option value="current-window">Current window</option>
              <option value="all-windows">All windows</option>
            </select>
          </label>

          <div className="collector-button-row">
            <button
              type="button"
              onClick={() => void handleScan()}
              disabled={isScanning}
            >
              Scan browser tabs
            </button>
            <button
              type="button"
              onClick={() => void handlePickerSelectFiles()}
              disabled={
                pickerSelectionState === 'opening' ||
                pickerSelectionState === 'awaiting-selection' ||
                pickerAvailability?.status !== 'ready'
              }
            >
              {fileSelectionProviderLabel}
            </button>
          </div>
        </div>
        <p className="collector-helper-text" role="status" aria-live="polite">
          {deferredScanMessage ??
            (pickerSelectionState === 'opening'
              ? 'Opening Picker bridge...'
              : pickerSelectionState === 'awaiting-selection'
                ? 'Awaiting Picker selection...'
                : 'Select browser tabs to build the file list.')}
        </p>
      </section>

      <section className="collector-section" aria-label="Explorer summary">
        <div className="collector-section__header">
          <h3>File list</h3>
          <p>{browserFiles.length} files</p>
        </div>
        <div className="collector-button-row">
          <button
            type="button"
            onClick={() => void copySelectedLinks()}
            disabled={selectedLinkCount === 0}
          >
            Copy selected links
          </button>
          <button
            type="button"
            onClick={selectVisibleInternalItems}
            disabled={browserFiles.length === 0}
          >
            Select visible
          </button>
          <button
            type="button"
            onClick={deselectAllInternalItems}
            disabled={selectedLinkCount === 0}
          >
            Deselect all
          </button>
        </div>

        {browserFiles.length === 0 ? (
          <div className="empty-state">
            <h3>No files resolved yet</h3>
            <p>Scan browser tabs to load Workspace files into the explorer.</p>
          </div>
        ) : (
          <div className="explorer-grid">{fileRows}</div>
        )}
      </section>
    </section>
  );
}
