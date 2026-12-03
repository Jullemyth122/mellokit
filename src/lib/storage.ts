import type { RecentFileEntry, TrayFile, UserSettings } from "@/types/tool";

const KEYS = {
  favorites: "mellokit:favorites",
  recentTools: "mellokit:recent-tools",
  recentFiles: "mellokit:recent-files",
  settings: "mellokit:settings",
};

export const DEFAULT_SETTINGS: UserSettings = {
  theme: "light",
  sidebarCollapsed: false,
  saveRecentFiles: true,
  cacheFileCopies: true,
};

function safeRead<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function safeWrite(key: string, value: unknown): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or restricted — fail silently without crashing tool UX
  }
}

export function loadFavorites(): string[] {
  return safeRead<string[]>(KEYS.favorites, []);
}

export function saveFavorites(slugs: string[]): void {
  safeWrite(KEYS.favorites, slugs);
}

export function loadRecentTools(): string[] {
  return safeRead<string[]>(KEYS.recentTools, []);
}

export function saveRecentTools(slugs: string[]): void {
  safeWrite(KEYS.recentTools, slugs.slice(0, 24));
}

export function loadRecentFiles(): RecentFileEntry[] {
  return safeRead<RecentFileEntry[]>(KEYS.recentFiles, []);
}

export function saveRecentFiles(entries: RecentFileEntry[]): void {
  safeWrite(KEYS.recentFiles, entries.slice(0, 20));
}

export function loadSettings(): UserSettings {
  return { ...DEFAULT_SETTINGS, ...safeRead<Partial<UserSettings>>(KEYS.settings, {}) };
}

export function saveSettings(settings: UserSettings): void {
  safeWrite(KEYS.settings, settings);
}

// IndexedDB local file tray (supports tool chaining across routes!)
const DB_NAME = "mellokit-local-db";
const STORE_NAME = "tray-files";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function idbListTrayFiles(): Promise<TrayFile[]> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const items = (req.result as TrayFile[]) || [];
        items.sort((a, b) => b.createdAt - a.createdAt);
        resolve(items);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function idbPutTrayFile(file: TrayFile): Promise<void> {
  try {
    // Limit stored blob to 25MB to keep browser storage snappy
    if (file.size > 25 * 1024 * 1024) return;
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(file);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore storage quota errors
  }
}

export async function idbDeleteTrayFile(id: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export async function idbClearTray(): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export function clearAllLocalData(): void {
  if (typeof window !== "undefined") {
    for (const key of Object.keys(window.localStorage)) {
      if (key.startsWith("mellokit:")) {
        window.localStorage.removeItem(key);
      }
    }
  }
  void idbClearTray();
}

export function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(k)), sizes.length - 1);
  return `${(bytes / Math.pow(k, i)).toFixed(i === 0 ? 0 : 1)} ${sizes[i]}`;
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadText(content: string, filename: string, mime = "text/plain;charset=utf-8"): void {
  downloadBlob(new Blob([content], { type: mime }), filename);
}
