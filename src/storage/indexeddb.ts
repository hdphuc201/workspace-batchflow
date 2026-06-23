const DATABASE_NAME = 'workspace-batchflow';
const DATABASE_VERSION = 3;
const MANAGED_STORES = ['jobs', 'jobEvents', 'savedSessions'] as const;

export type ManagedStoreName = (typeof MANAGED_STORES)[number];

export type IndexedDbFactoryLike = Pick<IDBFactory, 'open' | 'deleteDatabase'>;

export class IndexedDbStorageError extends Error {
  code: 'STORAGE_UNAVAILABLE' | 'TRANSACTION_FAILED';

  constructor(
    code: 'STORAGE_UNAVAILABLE' | 'TRANSACTION_FAILED',
    message: string,
  ) {
    super(message);
    this.name = 'IndexedDbStorageError';
    this.code = code;
  }
}

function requestToPromise<T>(
  request: IDBRequest<T>,
  code: 'STORAGE_UNAVAILABLE' | 'TRANSACTION_FAILED',
) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(
        new IndexedDbStorageError(
          code,
          request.error?.message ?? 'IndexedDB request failed.',
        ),
      );
  });
}

function applyMigrations(
  db: IDBDatabase,
  transaction: IDBTransaction,
  oldVersion: number,
) {
  if (oldVersion < 1 && !db.objectStoreNames.contains('jobs')) {
    db.createObjectStore('jobs', {
      keyPath: 'id',
    });
  }

  if (oldVersion < 2 && !db.objectStoreNames.contains('jobEvents')) {
    const store = db.createObjectStore('jobEvents', {
      keyPath: 'id',
    });

    store.createIndex('jobId', 'jobId', {
      unique: false,
    });
  }

  if (oldVersion < 3 && !db.objectStoreNames.contains('savedSessions')) {
    db.createObjectStore('savedSessions', {
      keyPath: 'id',
    });
  }

  void transaction;
}

async function openDatabase(
  indexedDb: IndexedDbFactoryLike,
  databaseName: string,
  version: number,
) {
  let request: IDBOpenDBRequest;

  try {
    request = indexedDb.open(databaseName, version);
  } catch (error) {
    throw new IndexedDbStorageError(
      'STORAGE_UNAVAILABLE',
      error instanceof Error ? error.message : 'IndexedDB open failed.',
    );
  }

  return new Promise<IDBDatabase>((resolve, reject) => {
    request.onupgradeneeded = (event) => {
      applyMigrations(
        request.result,
        request.transaction as IDBTransaction,
        event.oldVersion,
      );
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(
        new IndexedDbStorageError(
          'STORAGE_UNAVAILABLE',
          request.error?.message ?? 'IndexedDB open failed.',
        ),
      );
  });
}

export function createIndexedDbStorage(
  indexedDb: IndexedDbFactoryLike = globalThis.indexedDB,
  databaseName = DATABASE_NAME,
) {
  async function withStore<T>(
    storeName: ManagedStoreName,
    mode: IDBTransactionMode,
    run: (store: IDBObjectStore) => Promise<T>,
  ) {
    const db = await openDatabase(indexedDb, databaseName, DATABASE_VERSION);

    try {
      const transaction = db.transaction(storeName, mode);
      const store = transaction.objectStore(storeName);
      const result = await run(store);

      await new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onerror = () =>
          reject(
            new IndexedDbStorageError(
              'TRANSACTION_FAILED',
              transaction.error?.message ?? 'IndexedDB transaction failed.',
            ),
          );
        transaction.onabort = () =>
          reject(
            new IndexedDbStorageError(
              'TRANSACTION_FAILED',
              transaction.error?.message ?? 'IndexedDB transaction aborted.',
            ),
          );
      });

      return result;
    } finally {
      db.close();
    }
  }

  return {
    name: databaseName,
    version: DATABASE_VERSION,
    stores: [...MANAGED_STORES],

    async initialize() {
      const db = await openDatabase(indexedDb, databaseName, DATABASE_VERSION);
      const storeNames = Array.from(db.objectStoreNames).sort();
      db.close();

      return {
        name: databaseName,
        version: DATABASE_VERSION,
        stores: storeNames,
      };
    },

    async put(storeName: ManagedStoreName, value: Record<string, unknown>) {
      return withStore(storeName, 'readwrite', async (store) =>
        requestToPromise(store.put(value), 'TRANSACTION_FAILED'),
      );
    },

    async get(storeName: ManagedStoreName, key: IDBValidKey) {
      return withStore(storeName, 'readonly', async (store) =>
        requestToPromise(store.get(key), 'TRANSACTION_FAILED'),
      );
    },

    async getAll(storeName: ManagedStoreName) {
      return withStore(storeName, 'readonly', async (store) =>
        requestToPromise(store.getAll(), 'TRANSACTION_FAILED'),
      );
    },

    async delete(storeName: ManagedStoreName, key: IDBValidKey) {
      return withStore(storeName, 'readwrite', async (store) =>
        requestToPromise(store.delete(key), 'TRANSACTION_FAILED'),
      );
    },

    async clear(storeName: ManagedStoreName) {
      return withStore(storeName, 'readwrite', async (store) =>
        requestToPromise(store.clear(), 'TRANSACTION_FAILED'),
      );
    },

    async resetDevelopmentData() {
      const db = await openDatabase(indexedDb, databaseName, DATABASE_VERSION);

      try {
        const availableStores = Array.from(db.objectStoreNames).filter(
          (storeName): storeName is ManagedStoreName =>
            MANAGED_STORES.includes(storeName as ManagedStoreName),
        );

        const transaction = db.transaction(availableStores, 'readwrite');

        for (const storeName of availableStores) {
          transaction.objectStore(storeName).clear();
        }

        await new Promise<void>((resolve, reject) => {
          transaction.oncomplete = () => resolve();
          transaction.onerror = () =>
            reject(
              new IndexedDbStorageError(
                'TRANSACTION_FAILED',
                transaction.error?.message ?? 'IndexedDB reset failed.',
              ),
            );
          transaction.onabort = () =>
            reject(
              new IndexedDbStorageError(
                'TRANSACTION_FAILED',
                transaction.error?.message ?? 'IndexedDB reset aborted.',
              ),
            );
        });
      } finally {
        db.close();
      }
    },
  };
}

export function deleteIndexedDbDatabase(
  indexedDb: IndexedDbFactoryLike = globalThis.indexedDB,
  databaseName = DATABASE_NAME,
) {
  let request: ReturnType<IndexedDbFactoryLike['deleteDatabase']>;

  try {
    request = indexedDb.deleteDatabase(databaseName);
  } catch (error) {
    throw new IndexedDbStorageError(
      'STORAGE_UNAVAILABLE',
      error instanceof Error ? error.message : 'IndexedDB delete failed.',
    );
  }

  return new Promise<void>((resolve, reject) => {
    request.onsuccess = () => resolve();
    request.onerror = () =>
      reject(
        new IndexedDbStorageError(
          'STORAGE_UNAVAILABLE',
          request.error?.message ?? 'IndexedDB delete failed.',
        ),
      );
  });
}
