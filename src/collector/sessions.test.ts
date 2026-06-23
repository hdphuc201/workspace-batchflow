import 'fake-indexeddb/auto';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { normalizeScannedTabs } from './normalize';
import type { ScannedBrowserTab } from './tab-scan';
import {
  createSavedSessionRepository,
  getOpenableSessionUrls,
  openSavedSessionUrls,
  parseSavedSessionsArchive,
  restoreSavedSessionSelection,
  serializeSavedSessionsArchive,
} from './sessions';

const DATABASE_NAME = 'workspace-batchflow-test';

function createCollectorTabs() {
  const scannedTabs: ScannedBrowserTab[] = [
    {
      tabId: 1,
      windowId: 1,
      windowIndex: 0,
      tabIndex: 0,
      browserOrder: 1,
      title: 'Workspace Doc',
      url: 'https://docs.google.com/document/d/doc-1/edit?tab=tab-a',
      favIconUrl: 'https://example.com/doc.ico',
      groupId: 7,
      pinned: true,
      active: true,
      highlighted: true,
      status: 'complete',
      isChromeInternal: false,
      isExtensionPage: false,
    },
    {
      tabId: 2,
      windowId: 1,
      windowIndex: 0,
      tabIndex: 1,
      browserOrder: 2,
      title: 'Reference page',
      url: 'https://example.com/page',
      groupId: null,
      pinned: false,
      active: false,
      highlighted: false,
      status: 'complete',
      isChromeInternal: false,
      isExtensionPage: false,
    },
  ];

  return normalizeScannedTabs(scannedTabs);
}

async function createSessionFixture(
  repository = createSavedSessionRepository(indexedDB, DATABASE_NAME),
) {
  const tabs = createCollectorTabs();
  const session = await repository.saveSession({
    name: 'Weekly tabs',
    tabs,
    outputPreferences: {
      format: 'markdown-list',
      newline: 'lf',
      customTemplate: '{title} {url}',
    },
    now: new Date('2026-06-23T09:00:00.000Z'),
  });

  return { repository, tabs, session };
}

describe('saved sessions', () => {
  beforeEach(async () => {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.deleteDatabase(DATABASE_NAME);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    }).catch(() => undefined);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.deleteDatabase(DATABASE_NAME);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    }).catch(() => undefined);
  });

  it('saves, lists, renames, duplicates, and deletes sessions', async () => {
    const { repository, session } = await createSessionFixture();

    await expect(repository.listSessions()).resolves.toEqual([session]);

    const renamed = await repository.renameSession(session.id, 'Renamed tabs');
    expect(renamed.name).toBe('Renamed tabs');

    const duplicated = await repository.duplicateSession(session.id);
    expect(duplicated.id).not.toBe(session.id);
    expect(duplicated.name).toContain('copy');

    await repository.deleteSession(session.id);

    const remainingSessions = await repository.listSessions();
    expect(remainingSessions).toHaveLength(1);
    expect(remainingSessions[0].id).toBe(duplicated.id);
  });

  it('persists sessions across repository reinitialization', async () => {
    const { session } = await createSessionFixture();
    const nextRepository = createSavedSessionRepository(
      indexedDB,
      DATABASE_NAME,
    );

    await expect(nextRepository.listSessions()).resolves.toEqual([session]);
  });

  it('restores selection for matching current tabs', async () => {
    const { session, tabs } = await createSessionFixture();
    const selected = restoreSavedSessionSelection(tabs, session);

    expect(selected).toEqual(new Set([tabs[0].recordId, tabs[1].recordId]));
  });

  it('serializes and parses session archives', async () => {
    const { session } = await createSessionFixture();
    const archive = serializeSavedSessionsArchive([session]);

    expect(parseSavedSessionsArchive(archive)).toEqual({
      schemaVersion: 1,
      sessions: [session],
    });
  });

  it('imports valid archives and rejects invalid payloads', async () => {
    const { repository, session } = await createSessionFixture();
    const archive = parseSavedSessionsArchive(
      serializeSavedSessionsArchive([session]),
    );

    const imported = await repository.importSessions(archive);
    expect(imported).toHaveLength(1);

    const storedSessions = await repository.listSessions();
    expect(storedSessions).toHaveLength(2);

    expect(() =>
      parseSavedSessionsArchive(
        '{"schemaVersion":1,"sessions":[{"broken":true}]}',
      ),
    ).toThrow();
    expect(() => parseSavedSessionsArchive('x'.repeat(1_000_001))).toThrow();
  });

  it('opens only safe URLs in the current window and new window when supported', async () => {
    const browserApi = {
      tabs: {
        create: vi.fn(async () => undefined),
      },
      windows: {
        create: vi.fn(async () => ({ id: 11 })),
      },
    } as unknown as typeof browser;

    const current = await openSavedSessionUrls(
      ['https://example.com/a', 'javascript:alert(1)', 'https://example.com/b'],
      {
        target: 'current-window',
        browserApi,
      },
    );

    expect(current).toEqual({
      opened: 2,
      skipped: 1,
      target: 'current-window',
    });
    expect(browserApi.tabs.create).toHaveBeenCalledTimes(2);

    const next = await openSavedSessionUrls(['https://example.com/c'], {
      target: 'new-window',
      browserApi,
    });

    expect(next).toEqual({
      opened: 1,
      skipped: 0,
      target: 'new-window',
    });
    expect(browserApi.windows.create).toHaveBeenCalledWith({
      focused: true,
      url: 'https://example.com/c',
    });
  });

  it('returns safe URLs for opening and leaves unsafe URLs out', async () => {
    const { session } = await createSessionFixture();
    const openableUrls = getOpenableSessionUrls({
      ...session,
      tabs: [
        ...session.tabs,
        {
          ...session.tabs[0],
          url: 'javascript:alert(1)',
        },
      ],
    });

    expect(openableUrls).toEqual([
      'https://docs.google.com/document/d/doc-1/edit?tab=tab-a',
      'https://example.com/page',
    ]);
  });
});
