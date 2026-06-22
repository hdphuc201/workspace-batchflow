import 'fake-indexeddb/auto';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  IndexedDbStorageError,
  createIndexedDbStorage,
  deleteIndexedDbDatabase,
} from './indexeddb';

const DATABASE_NAME = 'workspace-batchflow-test';

describe('indexeddb storage', () => {
  beforeEach(async () => {
    await deleteIndexedDbDatabase(indexedDB, DATABASE_NAME).catch(
      () => undefined,
    );
  });

  afterEach(async () => {
    await deleteIndexedDbDatabase(indexedDB, DATABASE_NAME).catch(
      () => undefined,
    );
  });

  it('initializes the managed stores', async () => {
    const storage = createIndexedDbStorage(indexedDB, DATABASE_NAME);

    await expect(storage.initialize()).resolves.toEqual({
      name: DATABASE_NAME,
      version: 2,
      stores: ['jobEvents', 'jobs'],
    });
  });

  it('migrates schema version 1 databases to version 2', async () => {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open(DATABASE_NAME, 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore('jobs', { keyPath: 'id' });
      };
      request.onsuccess = () => {
        request.result.close();
        resolve();
      };
      request.onerror = () => reject(request.error);
    });

    const storage = createIndexedDbStorage(indexedDB, DATABASE_NAME);
    const initialized = await storage.initialize();

    expect(initialized.stores).toEqual(['jobEvents', 'jobs']);
  });

  it('persists data across reopen and reinitialize', async () => {
    const firstStorage = createIndexedDbStorage(indexedDB, DATABASE_NAME);

    await firstStorage.put('jobs', {
      id: 'job-1',
      status: 'queued',
    });

    const secondStorage = createIndexedDbStorage(indexedDB, DATABASE_NAME);
    await secondStorage.initialize();

    await expect(secondStorage.getAll('jobs')).resolves.toEqual([
      {
        id: 'job-1',
        status: 'queued',
      },
    ]);
  });

  it('resets only managed extension data', async () => {
    const storage = createIndexedDbStorage(indexedDB, DATABASE_NAME);

    await storage.put('jobs', {
      id: 'job-2',
      status: 'done',
    });
    await storage.put('jobEvents', {
      id: 'event-1',
      jobId: 'job-2',
      kind: 'created',
    });

    await storage.resetDevelopmentData();

    await expect(storage.getAll('jobs')).resolves.toEqual([]);
    await expect(storage.getAll('jobEvents')).resolves.toEqual([]);
  });

  it('maps storage open failures to storage errors', async () => {
    const storage = createIndexedDbStorage({
      open() {
        throw new Error('open blocked');
      },
      deleteDatabase() {
        throw new Error('delete blocked');
      },
    });

    await expect(storage.initialize()).rejects.toBeInstanceOf(
      IndexedDbStorageError,
    );
  });
});
