import type { AppState } from '../domain/types';
import { defaultState } from '../domain/factory';
import { migrateStoredState } from './migrate';

const DB_NAME = 'mosaic-local';
const DB_VERSION = 1;
const STORE = 'app';
const KEY = 'state';

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IDB_OPEN_FAILED'));
  });
}

function readRaw(): Promise<unknown> {
  if (!hasIndexedDb()) {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem('mosaic:state') : null;
    return Promise.resolve(raw ? (JSON.parse(raw) as unknown) : null);
  }
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, 'readonly');
        const request = tx.objectStore(STORE).get(KEY);
        request.onsuccess = () => {
          db.close();
          resolve(request.result as unknown);
        };
        request.onerror = () => {
          db.close();
          reject(request.error ?? new Error('IDB_READ_FAILED'));
        };
      }),
  );
}

export async function loadState(): Promise<{ state: AppState; recovered: boolean }> {
  try {
    const raw = await readRaw();
    if (raw === null || raw === undefined) return { state: defaultState(), recovered: false };
    return { state: migrateStoredState(raw), recovered: false };
  } catch {
    return { state: defaultState(), recovered: true };
  }
}

export async function saveState(state: AppState): Promise<void> {
  if (!hasIndexedDb()) {
    if (typeof localStorage !== 'undefined') localStorage.setItem('mosaic:state', JSON.stringify(state));
    return;
  }
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(state, KEY);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('IDB_WRITE_FAILED'));
    };
  });
}

export async function clearStoredState(): Promise<void> {
  if (!hasIndexedDb()) {
    if (typeof localStorage !== 'undefined') localStorage.removeItem('mosaic:state');
    return;
  }
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(KEY);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('IDB_CLEAR_FAILED'));
    };
  });
}
