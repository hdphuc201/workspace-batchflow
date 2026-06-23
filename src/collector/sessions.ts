import { z } from 'zod';

import type { CollectorTabRecord } from './normalize';
import { OUTPUT_FORMATS } from './output-formatter';
import {
  createIndexedDbStorage,
  type IndexedDbFactoryLike,
} from '../storage/indexeddb';

export const SAVED_SESSION_SCHEMA_VERSION = 1;
export const SAVED_SESSIONS_ARCHIVE_SCHEMA_VERSION = 1;
export const SAVED_SESSION_IMPORT_MAX_ITEMS = 100;
export const SAVED_SESSION_IMPORT_MAX_BYTES = 1_000_000;
export const SAVED_SESSION_OPEN_CONFIRM_THRESHOLD = 20;

const STORAGE_DATABASE_NAME = 'workspace-batchflow';
const SAVED_SESSION_STORE_NAME = 'savedSessions';

const SESSION_FILE_TYPES = [
  'google-docs',
  'google-drive',
  'google-forms',
  'google-sheets',
  'google-slides',
  'other-url',
  'unsupported',
] as const;
const SESSION_INTERNAL_ITEM_KINDS = ['document-tab', 'sheet', 'slide'] as const;
const SESSION_UNSUPPORTED_REASONS = [
  'browser-internal',
  'invalid-url',
  'missing-file-id',
  'missing-url',
  'unsupported-domain',
  'unsupported-protocol',
  'unsupported-workspace-url',
] as const;
const SESSION_OUTPUT_NEWLINES = ['crlf', 'lf'] as const;

export const savedSessionNameSchema = z
  .string()
  .trim()
  .min(1, 'Session name is required.')
  .max(120, 'Session name is too long.');

const savedSessionTabSchema = z
  .object({
    title: z.string(),
    url: z.string().optional(),
    normalizedUrl: z.string(),
    domain: z.string(),
    fileType: z.enum(SESSION_FILE_TYPES),
    fileId: z.string().optional(),
    publishedFormId: z.string().optional(),
    internalItemId: z.string().optional(),
    internalItemKind: z.enum(SESSION_INTERNAL_ITEM_KINDS).optional(),
    isWorkspaceUrl: z.boolean(),
    isSupported: z.boolean(),
    unsupportedReason: z.enum(SESSION_UNSUPPORTED_REASONS).optional(),
    urlKind: z.string(),
    windowId: z.number(),
    windowIndex: z.number(),
    tabIndex: z.number(),
    browserOrder: z.number(),
    groupId: z.number().nullable(),
    pinned: z.boolean(),
    favIconUrl: z.string().optional(),
  })
  .strict();

const savedSessionOutputPreferencesSchema = z
  .object({
    format: z.enum(OUTPUT_FORMATS),
    newline: z.enum(SESSION_OUTPUT_NEWLINES),
    customTemplate: z.string().optional(),
  })
  .strict();

const savedSessionSchema = z
  .object({
    schemaVersion: z.literal(SAVED_SESSION_SCHEMA_VERSION),
    id: z.string(),
    name: savedSessionNameSchema,
    createdAt: z.string(),
    updatedAt: z.string(),
    tabs: z.array(savedSessionTabSchema),
    outputPreferences: savedSessionOutputPreferencesSchema.optional(),
  })
  .strict();

const savedSessionsArchiveSchema = z
  .object({
    schemaVersion: z.literal(SAVED_SESSIONS_ARCHIVE_SCHEMA_VERSION),
    sessions: z.array(savedSessionSchema).max(SAVED_SESSION_IMPORT_MAX_ITEMS),
  })
  .strict();

export type SavedSessionOutputPreferences = z.infer<
  typeof savedSessionOutputPreferencesSchema
>;
export type SavedSessionTabRecord = z.infer<typeof savedSessionTabSchema>;
export type SavedSession = z.infer<typeof savedSessionSchema>;
export type SavedSessionsArchive = z.infer<typeof savedSessionsArchiveSchema>;

export type SavedSessionDraft = {
  name: string;
  tabs: readonly SavedSessionTabSource[];
  outputPreferences?: SavedSessionOutputPreferences;
  now?: Date;
};

export type SavedSessionTabSource = CollectorTabRecord | SavedSessionTabRecord;

export type SavedSessionRepository = {
  listSessions(): Promise<SavedSession[]>;
  saveSession(draft: SavedSessionDraft): Promise<SavedSession>;
  renameSession(id: string, name: string): Promise<SavedSession>;
  duplicateSession(id: string): Promise<SavedSession>;
  deleteSession(id: string): Promise<void>;
  importSessions(archive: SavedSessionsArchive): Promise<SavedSession[]>;
};

export class SavedSessionError extends Error {
  code:
    | 'INVALID_NAME'
    | 'INVALID_SESSION'
    | 'IMPORT_TOO_LARGE'
    | 'IMPORT_INVALID'
    | 'STORAGE_UNAVAILABLE';

  constructor(
    code:
      | 'INVALID_NAME'
      | 'INVALID_SESSION'
      | 'IMPORT_TOO_LARGE'
      | 'IMPORT_INVALID'
      | 'STORAGE_UNAVAILABLE',
    message: string,
  ) {
    super(message);
    this.name = 'SavedSessionError';
    this.code = code;
  }
}

function createSessionId() {
  return globalThis.crypto?.randomUUID?.() ?? `session-${Date.now()}`;
}

function toIsoString(value?: Date) {
  return (value ?? new Date()).toISOString();
}

function normalizeSessionName(name: string) {
  return savedSessionNameSchema.parse(name);
}

function sortSessionsByRecency(sessions: readonly SavedSession[]) {
  return [...sessions].sort((left, right) => {
    const updatedDelta =
      new Date(right.updatedAt).getTime() - new Date(left.updatedAt).getTime();
    if (updatedDelta !== 0) {
      return updatedDelta;
    }

    const createdDelta =
      new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime();
    if (createdDelta !== 0) {
      return createdDelta;
    }

    return left.name.localeCompare(right.name);
  });
}

function toSavedSessionTabRecord(
  tab: SavedSessionTabSource,
): SavedSessionTabRecord {
  return {
    title: tab.title,
    url: 'sourceUrl' in tab ? tab.sourceUrl : tab.url,
    normalizedUrl: tab.normalizedUrl,
    domain: tab.domain,
    fileType: tab.fileType,
    fileId: tab.fileId,
    publishedFormId: tab.publishedFormId,
    internalItemId: tab.internalItemId,
    internalItemKind: tab.internalItemKind,
    isWorkspaceUrl: tab.isWorkspaceUrl,
    isSupported: tab.isSupported,
    unsupportedReason: tab.unsupportedReason,
    urlKind: tab.urlKind,
    windowId: tab.windowId,
    windowIndex: tab.windowIndex,
    tabIndex: tab.tabIndex,
    browserOrder: tab.browserOrder,
    groupId: tab.groupId,
    pinned: tab.pinned,
    favIconUrl: tab.favIconUrl,
  };
}

function getSessionSelectionKey(
  tab:
    | CollectorTabRecord
    | SavedSessionTabRecord
    | Pick<
        CollectorTabRecord,
        | 'normalizedUrl'
        | 'fileType'
        | 'fileId'
        | 'publishedFormId'
        | 'internalItemId'
        | 'internalItemKind'
        | 'isWorkspaceUrl'
      >,
) {
  if (
    tab.isWorkspaceUrl &&
    tab.fileType !== 'unsupported' &&
    tab.fileType !== 'other-url'
  ) {
    const fileId = tab.fileId ?? tab.publishedFormId;
    if (fileId) {
      const internalItemKey =
        tab.internalItemKind && tab.internalItemId
          ? `|${tab.internalItemKind}:${tab.internalItemId}`
          : '';

      return `${tab.fileType}:${fileId}${internalItemKey}`;
    }
  }

  return tab.normalizedUrl || undefined;
}

function createSessionFromDraft(
  draft: SavedSessionDraft,
  existing?: SavedSession,
): SavedSession {
  const name = normalizeSessionName(draft.name);
  const tabs = draft.tabs.map(toSavedSessionTabRecord);
  const nowIso = toIsoString(draft.now);
  const outputPreferences = draft.outputPreferences
    ? savedSessionOutputPreferencesSchema.parse(draft.outputPreferences)
    : undefined;

  return {
    schemaVersion: SAVED_SESSION_SCHEMA_VERSION,
    id: existing?.id ?? createSessionId(),
    name,
    createdAt: existing?.createdAt ?? nowIso,
    updatedAt: nowIso,
    tabs,
    outputPreferences,
  };
}

function validateStoredSession(value: unknown) {
  const parsed = savedSessionSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export function buildSavedSessionsArchive(
  sessions: readonly SavedSession[],
): SavedSessionsArchive {
  return savedSessionsArchiveSchema.parse({
    schemaVersion: SAVED_SESSIONS_ARCHIVE_SCHEMA_VERSION,
    sessions: [...sessions],
  });
}

export function serializeSavedSessionsArchive(
  sessions: readonly SavedSession[],
) {
  return JSON.stringify(buildSavedSessionsArchive(sessions), null, 2);
}

export function parseSavedSessionsArchive(text: string): SavedSessionsArchive {
  if (text.length > SAVED_SESSION_IMPORT_MAX_BYTES) {
    throw new SavedSessionError(
      'IMPORT_TOO_LARGE',
      'Saved session import is too large.',
    );
  }

  try {
    return savedSessionsArchiveSchema.parse(JSON.parse(text));
  } catch {
    throw new SavedSessionError(
      'IMPORT_INVALID',
      'Saved session import is invalid.',
    );
  }
}

export function createSavedSessionSelectionMap(
  tabs: readonly CollectorTabRecord[],
) {
  const map = new Map<string, string[]>();

  for (const tab of tabs) {
    const key = getSessionSelectionKey(tab);

    if (!key) {
      continue;
    }

    const existing = map.get(key);
    if (existing) {
      existing.push(tab.recordId);
      continue;
    }

    map.set(key, [tab.recordId]);
  }

  return map;
}

export function restoreSavedSessionSelection(
  currentTabs: readonly CollectorTabRecord[],
  savedSession: SavedSession,
) {
  const currentSelectionMap = createSavedSessionSelectionMap(currentTabs);
  const selectedRecordIds = new Set<string>();

  for (const tab of savedSession.tabs) {
    const key = getSessionSelectionKey(tab);

    if (!key) {
      continue;
    }

    const currentRecordId = currentSelectionMap.get(key)?.shift();
    if (currentRecordId) {
      selectedRecordIds.add(currentRecordId);
    }
  }

  return selectedRecordIds;
}

export function getOpenableSessionUrls(
  savedSession: SavedSession,
  options: { allowUnsafeSchemes?: boolean } = {},
) {
  return savedSession.tabs
    .map((tab) => tab.url)
    .filter((url): url is string => typeof url === 'string' && url.length > 0)
    .filter((url) => {
      try {
        const parsed = new URL(url);
        if (options.allowUnsafeSchemes) {
          return true;
        }

        return parsed.protocol === 'http:' || parsed.protocol === 'https:';
      } catch {
        return false;
      }
    });
}

export function createSavedSessionRepository(
  indexedDb: IndexedDbFactoryLike = globalThis.indexedDB,
  databaseName = STORAGE_DATABASE_NAME,
): SavedSessionRepository {
  const storage = createIndexedDbStorage(indexedDb, databaseName);

  async function readSessions() {
    const stored = await storage.getAll(SAVED_SESSION_STORE_NAME);
    const parsedSessions = stored
      .map((value) => validateStoredSession(value))
      .filter((value): value is SavedSession => value !== null);

    const sorted = sortSessionsByRecency(parsedSessions);

    if (parsedSessions.length !== stored.length) {
      await storage.clear(SAVED_SESSION_STORE_NAME);
      for (const session of sorted) {
        await storage.put(SAVED_SESSION_STORE_NAME, session);
      }
    }

    return sorted;
  }

  return {
    async listSessions() {
      return readSessions();
    },

    async saveSession(draft) {
      const session = createSessionFromDraft(draft);
      await storage.put(SAVED_SESSION_STORE_NAME, session);
      return session;
    },

    async renameSession(id, name) {
      const sessions = await readSessions();
      const current = sessions.find((session) => session.id === id);
      if (!current) {
        throw new SavedSessionError(
          'INVALID_SESSION',
          'Saved session was not found.',
        );
      }

      const updated = createSessionFromDraft(
        {
          name,
          tabs: current.tabs,
          outputPreferences: current.outputPreferences,
          now: new Date(),
        },
        current,
      );

      await storage.put(SAVED_SESSION_STORE_NAME, updated);
      return updated;
    },

    async duplicateSession(id) {
      const sessions = await readSessions();
      const current = sessions.find((session) => session.id === id);
      if (!current) {
        throw new SavedSessionError(
          'INVALID_SESSION',
          'Saved session was not found.',
        );
      }

      const updated = createSessionFromDraft(
        {
          name: `${current.name} copy`,
          tabs: current.tabs,
          outputPreferences: current.outputPreferences,
          now: new Date(),
        },
        undefined,
      );

      await storage.put(SAVED_SESSION_STORE_NAME, updated);
      return updated;
    },

    async deleteSession(id) {
      await storage.delete(SAVED_SESSION_STORE_NAME, id);
    },

    async importSessions(archive) {
      const parsedArchive = savedSessionsArchiveSchema.parse(archive);
      const existingSessions = await readSessions();
      const existingIds = new Set(
        existingSessions.map((session) => session.id),
      );
      const importedSessions = parsedArchive.sessions.map((session) => {
        let id = session.id;

        while (existingIds.has(id)) {
          id = createSessionId();
        }

        existingIds.add(id);
        const nowIso = toIsoString();

        return {
          ...session,
          id,
          createdAt: session.createdAt ?? nowIso,
          updatedAt: nowIso,
        };
      });

      const nextSessions = sortSessionsByRecency([
        ...existingSessions,
        ...importedSessions,
      ]);

      await storage.clear(SAVED_SESSION_STORE_NAME);
      for (const session of nextSessions) {
        await storage.put(SAVED_SESSION_STORE_NAME, session);
      }

      return importedSessions;
    },
  };
}

export function canOpenSavedSessionInNewWindow() {
  return (
    typeof browser !== 'undefined' &&
    typeof browser.windows?.create === 'function'
  );
}

export async function openSavedSessionUrls(
  urls: readonly string[],
  options: {
    target: 'current-window' | 'new-window';
    browserApi?: typeof browser;
  },
) {
  const browserApi = options.browserApi ?? browser;
  const safeUrls = urls.filter((url) => {
    try {
      const parsed = new URL(url);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
      return false;
    }
  });

  if (safeUrls.length === 0) {
    return {
      opened: 0,
      skipped: urls.length,
      target: options.target,
    };
  }

  if (options.target === 'new-window') {
    if (!browserApi?.windows?.create) {
      throw new SavedSessionError(
        'STORAGE_UNAVAILABLE',
        'Open in new window is unavailable.',
      );
    }

    const firstUrl = safeUrls[0];
    const createdWindow = await browserApi.windows.create({
      url: firstUrl,
      focused: true,
    });

    if (createdWindow?.id === undefined) {
      return {
        opened: 1,
        skipped: safeUrls.length - 1,
        target: options.target,
      };
    }

    for (const url of safeUrls.slice(1)) {
      await browserApi.tabs.create({
        windowId: createdWindow.id,
        url,
        active: false,
      });
    }

    return {
      opened: safeUrls.length,
      skipped: urls.length - safeUrls.length,
      target: options.target,
    };
  }

  if (!browserApi?.tabs?.create) {
    throw new SavedSessionError(
      'STORAGE_UNAVAILABLE',
      'Tab creation is unavailable.',
    );
  }

  for (const url of safeUrls) {
    await browserApi.tabs.create({
      url,
      active: false,
    });
  }

  return {
    opened: safeUrls.length,
    skipped: urls.length - safeUrls.length,
    target: options.target,
  };
}
