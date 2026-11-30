import type { AppSettings, DownloadJob, Playlist, Track } from '../../types/music';

const DB_NAME = 'musicvault_db';
const DB_VERSION = 1;

const STORES = {
  PLAYLISTS: 'playlists',
  DOWNLOADS: 'downloads',
  BLOBS: 'downloadBlobs',
  FAVORITES: 'favorites',
  SETTINGS: 'settings',
} as const;

export const DEFAULT_SETTINGS: AppSettings = {
  defaultFormat: 'original',
  defaultQuality: 'high',
  maxConcurrentDownloads: 2,
  autoDeduplicate: true,
  theme: 'dark',
  accentColor: 'violet',
  includeMetadataInZip: true,
};

let dbPromise: Promise<IDBDatabase> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORES.PLAYLISTS)) {
        db.createObjectStore(STORES.PLAYLISTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.DOWNLOADS)) {
        db.createObjectStore(STORES.DOWNLOADS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.BLOBS)) {
        db.createObjectStore(STORES.BLOBS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.FAVORITES)) {
        db.createObjectStore(STORES.FAVORITES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.SETTINGS)) {
        db.createObjectStore(STORES.SETTINGS, { keyPath: 'id' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB'));
  });

  return dbPromise;
}

function runTx<T>(
  storeName: string,
  mode: IDBTransactionMode,
  executor: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  return openDatabase().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        const req = executor(store);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error ?? new Error(`IndexedDB error in ${storeName}`));
      })
  );
}

export async function getAllPlaylists(): Promise<Playlist[]> {
  const list = await runTx<Playlist[]>(STORES.PLAYLISTS, 'readonly', (s) => s.getAll());
  return list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function savePlaylistToDb(playlist: Playlist): Promise<void> {
  await runTx(STORES.PLAYLISTS, 'readwrite', (s) => s.put(playlist));
}

export async function deletePlaylistFromDb(playlistId: string): Promise<void> {
  await runTx(STORES.PLAYLISTS, 'readwrite', (s) => s.delete(playlistId));
}

export async function getAllDownloads(): Promise<DownloadJob[]> {
  const list = await runTx<DownloadJob[]>(STORES.DOWNLOADS, 'readonly', (s) => s.getAll());
  return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function saveDownloadJobToDb(job: DownloadJob): Promise<void> {
  await runTx(STORES.DOWNLOADS, 'readwrite', (s) => s.put(job));
}

export async function deleteDownloadJobFromDb(jobId: string): Promise<void> {
  await runTx(STORES.DOWNLOADS, 'readwrite', (s) => s.delete(jobId));
  await runTx(STORES.BLOBS, 'readwrite', (s) => s.delete(jobId));
}

export async function saveDownloadBlobToDb(id: string, blob: Blob, filename: string): Promise<void> {
  await runTx(STORES.BLOBS, 'readwrite', (s) => s.put({ id, blob, filename }));
}

export async function getDownloadBlobFromDb(
  id: string
): Promise<{ id: string; blob: Blob; filename: string } | undefined> {
  return runTx(STORES.BLOBS, 'readonly', (s) => s.get(id));
}

export async function getAllFavorites(): Promise<Track[]> {
  const list = await runTx<Track[]>(STORES.FAVORITES, 'readonly', (s) => s.getAll());
  return list.sort((a, b) => b.addedAt.localeCompare(a.addedAt));
}

export async function saveFavoriteTrackToDb(track: Track): Promise<void> {
  await runTx(STORES.FAVORITES, 'readwrite', (s) => s.put({ ...track, isFavorite: true }));
}

export async function removeFavoriteTrackFromDb(trackId: string): Promise<void> {
  await runTx(STORES.FAVORITES, 'readwrite', (s) => s.delete(trackId));
}

export async function getSettingsFromDb(): Promise<AppSettings> {
  const record = await runTx<{ id: string; data: AppSettings } | undefined>(
    STORES.SETTINGS,
    'readonly',
    (s) => s.get('user_settings')
  );
  return record?.data ? { ...DEFAULT_SETTINGS, ...record.data } : DEFAULT_SETTINGS;
}

export async function saveSettingsToDb(settings: AppSettings): Promise<void> {
  await runTx(STORES.SETTINGS, 'readwrite', (s) =>
    s.put({ id: 'user_settings', data: settings })
  );
}

export async function estimateStorageUsage(): Promise<{
  usedBytes: number | null;
  quotaBytes: number | null;
}> {
  if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
    try {
      const est = await navigator.storage.estimate();
      return {
        usedBytes: typeof est.usage === 'number' ? est.usage : null,
        quotaBytes: typeof est.quota === 'number' ? est.quota : null,
      };
    } catch {
      return { usedBytes: null, quotaBytes: null };
    }
  }
  return { usedBytes: null, quotaBytes: null };
}

export async function clearAllIndexedDbData(): Promise<void> {
  const db = await openDatabase();
  const names = Object.values(STORES);
  await Promise.all(
    names.map(
      (name) =>
        new Promise<void>((resolve, reject) => {
          const tx = db.transaction(name, 'readwrite');
          const req = tx.objectStore(name).clear();
          req.onsuccess = () => resolve();
          req.onerror = () => reject(req.error ?? new Error(`Failed clearing ${name}`));
        })
    )
  );
}
