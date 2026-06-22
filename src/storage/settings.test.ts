import { describe, expect, it } from 'vitest';

import {
  SettingsStorageError,
  createMemoryStorageArea,
  createSettingsRepository,
  defaultSettings,
} from './settings';

describe('settings repository', () => {
  it('returns default settings when storage is empty', async () => {
    const repository = createSettingsRepository(createMemoryStorageArea());

    await expect(repository.getSettings()).resolves.toEqual(defaultSettings);
  });

  it('persists settings round trips', async () => {
    const storage = createMemoryStorageArea();
    const repository = createSettingsRepository(storage);

    await repository.updateSettings({
      panel: {
        lastView: 'jobs',
      },
    });

    await expect(repository.getSettings()).resolves.toEqual({
      schemaVersion: 1,
      panel: {
        lastView: 'jobs',
      },
    });
    expect(storage.snapshot()).toEqual({
      settings: {
        schemaVersion: 1,
        panel: {
          lastView: 'jobs',
        },
      },
    });
  });

  it('merges partial updates', async () => {
    const storage = createMemoryStorageArea({
      settings: {
        schemaVersion: 1,
        panel: {
          lastView: 'results',
        },
      },
    });
    const repository = createSettingsRepository(storage);

    await expect(repository.updateSettings({})).resolves.toEqual({
      schemaVersion: 1,
      panel: {
        lastView: 'results',
      },
    });
  });

  it('falls back and self-heals invalid stored data', async () => {
    const storage = createMemoryStorageArea({
      settings: {
        schemaVersion: 1,
        panel: {
          lastView: 'invalid-view',
        },
        authorization: 'secret',
      },
    });
    const repository = createSettingsRepository(storage);

    await expect(repository.getSettings()).resolves.toEqual(defaultSettings);
    expect(storage.snapshot()).toEqual({
      settings: defaultSettings,
    });
  });

  it('maps storage adapter failures to storage errors', async () => {
    const repository = createSettingsRepository({
      get() {
        throw new Error('storage unavailable');
      },
      set() {
        throw new Error('storage unavailable');
      },
    });

    await expect(repository.getSettings()).rejects.toBeInstanceOf(
      SettingsStorageError,
    );
  });
});
