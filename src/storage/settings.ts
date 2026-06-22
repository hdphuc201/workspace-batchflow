import { z } from 'zod';

const SETTINGS_STORAGE_KEY = 'settings';
const SETTINGS_SCHEMA_VERSION = 1;
const PANEL_VIEW_IDS = [
  'collect',
  'process',
  'jobs',
  'results',
  'settings',
] as const;

export const settingsSchema = z
  .object({
    schemaVersion: z.literal(SETTINGS_SCHEMA_VERSION),
    panel: z
      .object({
        lastView: z.enum(PANEL_VIEW_IDS),
      })
      .strict(),
  })
  .strict();

export const settingsUpdateSchema = z
  .object({
    panel: z
      .object({
        lastView: z.enum(PANEL_VIEW_IDS).optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

export type Settings = z.infer<typeof settingsSchema>;
export type SettingsUpdate = z.infer<typeof settingsUpdateSchema>;

export type StorageAreaLike = {
  get: (
    key: string,
  ) => Promise<Record<string, unknown>> | Record<string, unknown>;
  set: (value: Record<string, unknown>) => Promise<void> | void;
};

export class SettingsStorageError extends Error {
  code: 'STORAGE_UNAVAILABLE';

  constructor(message: string) {
    super(message);
    this.name = 'SettingsStorageError';
    this.code = 'STORAGE_UNAVAILABLE';
  }
}

export const defaultSettings: Settings = {
  schemaVersion: SETTINGS_SCHEMA_VERSION,
  panel: {
    lastView: 'collect',
  },
};

function mergeSettings(current: Settings, update: SettingsUpdate): Settings {
  return {
    ...current,
    panel: {
      ...current.panel,
      ...update.panel,
    },
  };
}

async function readStoredSettings(storage: StorageAreaLike, key: string) {
  try {
    return await Promise.resolve(storage.get(key));
  } catch (error) {
    throw new SettingsStorageError(
      error instanceof Error ? error.message : 'Storage read failed.',
    );
  }
}

async function writeStoredSettings(
  storage: StorageAreaLike,
  key: string,
  settings: Settings,
) {
  try {
    await Promise.resolve(
      storage.set({
        [key]: settings,
      }),
    );
  } catch (error) {
    throw new SettingsStorageError(
      error instanceof Error ? error.message : 'Storage write failed.',
    );
  }
}

export function createSettingsRepository(
  storage: StorageAreaLike,
  key = SETTINGS_STORAGE_KEY,
) {
  return {
    async getSettings(): Promise<Settings> {
      const stored = await readStoredSettings(storage, key);
      const parsed = settingsSchema.safeParse(stored[key]);

      if (parsed.success) {
        return parsed.data;
      }

      await writeStoredSettings(storage, key, defaultSettings);
      return defaultSettings;
    },

    async updateSettings(update: SettingsUpdate): Promise<Settings> {
      const validatedUpdate = settingsUpdateSchema.parse(update);
      const current = await this.getSettings();
      const next = settingsSchema.parse(
        mergeSettings(current, validatedUpdate),
      );

      await writeStoredSettings(storage, key, next);
      return next;
    },
  };
}

export function createMemoryStorageArea(
  initialState: Record<string, unknown> = {},
): StorageAreaLike & { snapshot: () => Record<string, unknown> } {
  const state = { ...initialState };

  return {
    get(key) {
      return {
        [key]: state[key],
      };
    },
    set(value) {
      Object.assign(state, value);
    },
    snapshot() {
      return { ...state };
    },
  };
}

export function getChromeLocalStorageArea() {
  return browser.storage.local as StorageAreaLike;
}
