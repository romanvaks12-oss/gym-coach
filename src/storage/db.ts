/**
 * Minimal IndexedDB wrapper — no dependencies.
 * Stores mirror the domain types. Data is the single source of truth for the UI;
 * Google Sheets is a durable mirror (see skill sheets-backend).
 */
import type { AppSettings, BodyMetric, RunLog, SetLog, Workout } from "../types";
import { DEFAULT_SETTINGS } from "../types";

const DB_NAME = "gym-coach";
const DB_VERSION = 2;

export type StoreName = "workouts" | "sets" | "body" | "runs" | "meta";

let dbPromise: Promise<IDBDatabase> | null = null;

/** Сколько ждём базу, прежде чем показать ошибку вместо вечного «Считаю…» */
const OPEN_TIMEOUT_MS = 6000;

const STORES: {
  name: StoreName;
  keyPath?: string;
  index?: { name: string; keyPath: string };
}[] = [
  { name: "workouts", keyPath: "id" },
  { name: "sets", keyPath: "id", index: { name: "byWorkout", keyPath: "workoutId" } },
  { name: "body", keyPath: "id" },
  { name: "runs", keyPath: "id" },
  { name: "meta" },
];

function createStores(db: IDBDatabase): void {
  for (const store of STORES) {
    if (db.objectStoreNames.contains(store.name)) continue;
    const created = db.createObjectStore(
      store.name,
      store.keyPath ? { keyPath: store.keyPath } : undefined,
    );
    if (store.index) created.createIndex(store.index.name, store.index.keyPath);
  }
}

function requestDb(version?: number): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request =
      version === undefined ? indexedDB.open(DB_NAME) : indexedDB.open(DB_NAME, version);
    request.onupgradeneeded = () => createStores(request.result);
    request.onsuccess = () => {
      const db = request.result;
      // Другая вкладка просит обновить схему — отдаём соединение, иначе она встанет навсегда
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onerror = () => reject(request.error ?? new Error("Не удалось открыть базу"));
    // Блокировка старой вкладкой: не висим, а честно падаем в запасной вариант
    request.onblocked = () => reject(new Error("База занята другой вкладкой"));
  });
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error("База не отвечает")), ms),
    ),
  ]);
}

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = (async () => {
    try {
      return await withTimeout(requestDb(DB_VERSION), OPEN_TIMEOUT_MS);
    } catch {
      // Схему обновить не дали (старая вкладка) — работаем на той версии, что есть
      return await withTimeout(requestDb(), OPEN_TIMEOUT_MS);
    }
  })().catch((error: unknown) => {
    dbPromise = null;
    throw error;
  });
  return dbPromise;
}

function tx<T>(
  store: StoreName,
  mode: IDBTransactionMode,
  run: (s: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(store, mode);
        const req = run(t.objectStore(store));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      }),
  );
}

export const db = {
  getAll<T>(store: StoreName): Promise<T[]> {
    return tx<T[]>(store, "readonly", (s) => s.getAll() as IDBRequest<T[]>);
  },
  put<T>(store: StoreName, value: T): Promise<IDBValidKey> {
    return tx<IDBValidKey>(store, "readwrite", (s) => s.put(value as never));
  },
  /** Для хранилищ с ключом вне записи (meta) */
  putKey<T>(store: StoreName, key: string, value: T): Promise<IDBValidKey> {
    return tx<IDBValidKey>(store, "readwrite", (s) => s.put(value as never, key));
  },
  deleteKey(store: StoreName, key: string): Promise<undefined> {
    return tx<undefined>(store, "readwrite", (s) => s.delete(key) as IDBRequest<undefined>);
  },
  /** Запись пачки в одной транзакции — быстрее, чем N отдельных put */
  putMany<T>(store: StoreName, values: T[]): Promise<void> {
    if (values.length === 0) return Promise.resolve();
    return openDb().then(
      (db) =>
        new Promise<void>((resolve, reject) => {
          const t = db.transaction(store, "readwrite");
          const s = t.objectStore(store);
          for (const value of values) s.put(value as never);
          t.oncomplete = () => resolve();
          t.onerror = () => reject(t.error);
        }),
    );
  },
  get<T>(store: StoreName, key: string): Promise<T | undefined> {
    return tx<T | undefined>(store, "readonly", (s) => s.get(key) as IDBRequest<T | undefined>);
  },
  remove(store: StoreName, key: string): Promise<undefined> {
    return tx<undefined>(store, "readwrite", (s) => s.delete(key) as IDBRequest<undefined>);
  },
  /** Полная очистка хранилища — нужна перед заменой локальных данных серверными. */
  clear(store: StoreName): Promise<undefined> {
    return tx<undefined>(store, "readwrite", (s) => s.clear() as IDBRequest<undefined>);
  },
};

const SETTINGS_KEY = "settings";

export async function loadSettings(): Promise<AppSettings> {
  const saved = await db.get<AppSettings>("meta", SETTINGS_KEY);
  return { ...DEFAULT_SETTINGS, ...(saved ?? {}) };
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  await db.putKey("meta", SETTINGS_KEY, settings);
}

export interface ExportPayload {
  exportedAt: string;
  schemaVersion: number;
  workouts: Workout[];
  sets: SetLog[];
  body: BodyMetric[];
  runs?: RunLog[];
}

export async function exportAll(): Promise<ExportPayload> {
  const [workouts, sets, body, runs, settings] = await Promise.all([
    db.getAll<Workout>("workouts"),
    db.getAll<SetLog>("sets"),
    db.getAll<BodyMetric>("body"),
    db.getAll<RunLog>("runs"),
    loadSettings(),
  ]);
  return {
    exportedAt: new Date().toISOString(),
    schemaVersion: settings.schemaVersion,
    workouts,
    sets,
    body,
    runs,
  };
}

export async function countAll(): Promise<{
  workouts: number;
  sets: number;
  body: number;
  runs: number;
}> {
  const [workouts, sets, body, runs] = await Promise.all([
    db.getAll<Workout>("workouts"),
    db.getAll<SetLog>("sets"),
    db.getAll<BodyMetric>("body"),
    db.getAll<RunLog>("runs"),
  ]);
  return { workouts: workouts.length, sets: sets.length, body: body.length, runs: runs.length };
}

const ACTIVE_SESSION_KEY = "activeSession";

export async function loadActiveSession(): Promise<import("../types").ActiveSession | null> {
  const session = await db.get<import("../types").ActiveSession>("meta", ACTIVE_SESSION_KEY);
  return session ?? null;
}

export async function saveActiveSession(session: import("../types").ActiveSession): Promise<void> {
  await db.putKey("meta", ACTIVE_SESSION_KEY, session);
}

export async function clearActiveSession(): Promise<void> {
  await db.deleteKey("meta", ACTIVE_SESSION_KEY);
}
