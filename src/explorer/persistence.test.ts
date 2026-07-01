import { describe, expect, it } from 'vitest';

import { createMemoryStorageArea } from '../storage/settings';
import {
  createExplorerDraftRepository,
  type ExplorerDraft,
} from './persistence';

function createDraft(overrides: Partial<ExplorerDraft> = {}): ExplorerDraft {
  return {
    files: [
      {
        activeInternalId: 'tab-child-1',
        browserTab: {
          active: true,
          browserOrder: 1,
          domain: 'docs.google.com',
          fileId: 'doc-1',
          resourceKey: 'doc-key-1',
          fileType: 'google-docs',
          groupId: null,
          highlighted: true,
          internalItemId: 'tab-root-1',
          internalItemKind: 'document-tab',
          isChromeInternal: false,
          isExtensionPage: false,
          isSupported: true,
          isWorkspaceUrl: true,
          normalizedUrl:
            'https://docs.google.com/document/d/doc-1/edit?tab=tab-root-1',
          parsedUrl: undefined,
          pendingUrl: undefined,
          pinned: false,
          publishedFormId: undefined,
          recordId: 'tab:1',
          sourceUrl:
            'https://docs.google.com/document/d/doc-1/edit?tab=tab-root-1',
          status: 'complete',
          tabId: 1,
          tabIndex: 0,
          title: 'Doc tab',
          unsupportedReason: undefined,
          url: 'https://docs.google.com/document/d/doc-1/edit?tab=tab-root-1',
          urlKind: 'document-tab',
          windowId: 10,
          windowIndex: 0,
        },
        expandedNodeIds: ['tab:tab-root-1'],
        fileMessage: null,
        fileState: 'ready',
        lastResolvedModifiedTime: '2026-06-25T00:00:00.000Z',
        lastResolvedRevisionId: '17',
        resolved: {
          drive: {
            error: null,
            metadata: {
              capabilities: {
                canCopy: true,
                canDownload: true,
                canEdit: true,
                canModifyContent: true,
                canShare: true,
              },
              fileId: 'doc-1',
              isReadOnly: false,
              isSharedDriveItem: false,
              kind: 'google-docs',
              mimeType: 'application/vnd.google-apps.document',
              modifiedTime: '2026-06-25T00:00:00.000Z',
              name: 'Doc file',
              revisionId: '17',
              shortcut: null,
              sourceFileId: 'doc-1',
              sourceMimeType: 'application/vnd.google-apps.document',
              sourceName: 'Doc file',
              webViewLink: 'https://docs.google.com/document/d/doc-1/edit',
            },
            ok: true,
            reference: {
              fileId: 'doc-1',
              resourceKey: 'doc-key-1',
              source: 'browser-tab',
            },
          },
          structure: {
            error: null,
            kind: 'google-docs',
            ok: true,
            structure: {
              activeTabId: 'tab-child-1',
              documentId: 'doc-1',
              isLegacyFallback: false,
              isReadOnly: false,
              tabs: [
                {
                  children: [],
                  depth: 0,
                  id: 'tab:tab-root-1',
                  index: 0,
                  isActive: false,
                  isLegacyFallback: false,
                  parentId: null,
                  tabId: 'tab-root-1',
                  title: 'Overview',
                  webViewLink:
                    'https://docs.google.com/document/d/doc-1/edit?tab=tab-root-1',
                },
              ],
              title: 'Doc file',
              webViewLink: 'https://docs.google.com/document/d/doc-1/edit',
            },
          },
        },
        selectedInternalIds: ['tab:tab-root-1'],
      },
    ],
    scanScope: 'current-window',
    schemaVersion: 1,
    sessionKey: 'window:10',
    updatedAt: '2026-06-25T00:00:00.000Z',
    ...overrides,
  };
}

describe('createExplorerDraftRepository', () => {
  it('round-trips a draft and isolates session keys', async () => {
    const storage = createMemoryStorageArea();
    const repository = createExplorerDraftRepository(storage);
    const draft = createDraft();

    await repository.saveDraft(draft);

    expect(await repository.loadDraft('window:10')).toEqual(draft);
    expect(await repository.loadDraft('window:11')).toBeNull();
  });

  it('migrates legacy payloads and skips corrupt files', async () => {
    const storage = createMemoryStorageArea({
      'explorerDraft:window:10': {
        files: [
          createDraft().files[0],
          {
            browserTab: {
              recordId: '',
            },
          },
        ],
        scanScope: 'current-window',
        sessionKey: 'window:10',
        updatedAt: '2026-06-25T00:00:00.000Z',
      },
    });
    const repository = createExplorerDraftRepository(storage);

    expect(await repository.loadDraft('window:10')).toEqual({
      ...createDraft(),
      files: [createDraft().files[0]],
    });
  });

  it('returns null for malformed records', async () => {
    const storage = createMemoryStorageArea({
      'explorerDraft:window:10': {
        schemaVersion: 99,
        sessions: {},
      },
    });
    const repository = createExplorerDraftRepository(storage);

    expect(await repository.loadDraft('window:10')).toBeNull();
  });

  it('preserves Office item link capability through persistence', async () => {
    const storage = createMemoryStorageArea();
    const repository = createExplorerDraftRepository(storage);
    const draft = createDraft({
      files: [
        {
          ...createDraft().files[0],
          activeInternalId: 'office-worksheet:1',
          browserTab: {
            ...createDraft().files[0]!.browserTab,
            fileId: 'office-1',
            fileType: 'google-sheets',
            normalizedUrl: 'https://drive.google.com/file/d/office-1/view',
            sourceUrl: 'https://drive.google.com/file/d/office-1/view',
            title: 'Workbook.xlsx',
            url: 'https://drive.google.com/file/d/office-1/view',
            urlKind: 'drive-file',
          },
          resolved: {
            drive: {
              error: null,
              metadata: {
                capabilities: {
                  canCopy: true,
                  canDownload: true,
                  canEdit: false,
                  canModifyContent: false,
                  canShare: false,
                },
                fileId: 'office-1',
                isReadOnly: true,
                isSharedDriveItem: false,
                kind: 'office-xlsx',
                mimeType:
                  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                modifiedTime: '2026-06-25T00:00:00.000Z',
                name: 'Workbook.xlsx',
                revisionId: '42',
                shortcut: null,
                sourceFileId: 'office-1',
                sourceMimeType:
                  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                sourceName: 'Workbook.xlsx',
                webViewLink: 'https://drive.google.com/file/d/office-1/view',
              },
              ok: true,
              reference: {
                fileId: 'office-1',
                source: 'browser-tab',
              },
            },
            structure: {
              error: null,
              kind: 'office-xlsx',
              ok: true,
              structure: {
                kind: 'office-xlsx',
                title: 'Workbook.xlsx',
                webViewLink: 'https://drive.google.com/file/d/office-1/view',
                worksheets: [
                  {
                    id: 'office-worksheet:1',
                    isHidden: false,
                    linkCapability: 'file-link-only',
                    order: 0,
                    title: 'Summary',
                    webViewLink:
                      'https://drive.google.com/file/d/office-1/view',
                  },
                ],
              },
            },
          },
          selectedInternalIds: ['office-worksheet:1'],
        },
      ],
    });

    await repository.saveDraft(draft);

    expect(await repository.loadDraft('window:10')).toEqual(draft);
  });
});
