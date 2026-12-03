"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import type { RecentFileEntry, TrayFile, UserSettings } from "@/types/tool";
import {
  DEFAULT_SETTINGS,
  clearAllLocalData,
  idbClearTray,
  idbDeleteTrayFile,
  idbListTrayFiles,
  idbPutTrayFile,
  loadFavorites,
  loadRecentFiles,
  loadRecentTools,
  loadSettings,
  saveFavorites,
  saveRecentFiles,
  saveRecentTools,
  saveSettings,
} from "@/lib/storage";

interface ToastMessage {
  id: number;
  text: string;
}

interface MellokitContextValue {
  settings: UserSettings;
  updateSettings: (patch: Partial<UserSettings>) => void;
  favorites: string[];
  toggleFavorite: (slug: string) => void;
  isFavorite: (slug: string) => boolean;
  recentTools: string[];
  recordToolVisit: (slug: string) => void;
  recentFiles: RecentFileEntry[];
  clearHistory: () => void;
  wipeAllLocal: () => void;
  trayFiles: TrayFile[];
  addTrayFile: (blob: Blob, name: string, sourceTool?: string) => Promise<TrayFile>;
  removeTrayFile: (id: string) => Promise<void>;
  clearTray: () => Promise<void>;
  pendingFile: File | null;
  setPendingFile: (file: File | null) => void;
  consumePendingFile: () => File | null;
  cmdOpen: boolean;
  setCmdOpen: (open: boolean) => void;
  statusText: string;
  setStatusText: (text: string) => void;
  notify: (text: string) => void;
}

const MellokitContext = createContext<MellokitContextValue | null>(null);

function applyTheme(theme: UserSettings["theme"]) {
  if (typeof document === "undefined") return;
  if (theme === "system") {
    const dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  } else {
    document.documentElement.dataset.theme = theme;
  }
}

export function MellokitProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [recentTools, setRecentTools] = useState<string[]>([]);
  const [recentFiles, setRecentFiles] = useState<RecentFileEntry[]>([]);
  const [trayFiles, setTrayFiles] = useState<TrayFile[]>([]);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [statusText, setStatusText] = useState("Ready · 100% local processing");
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  useEffect(() => {
    const s = loadSettings();
    setSettings(s);
    applyTheme(s.theme);
    setFavorites(loadFavorites());
    setRecentTools(loadRecentTools());
    setRecentFiles(loadRecentFiles());
    void idbListTrayFiles().then(setTrayFiles);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((prev) => !prev);
      } else if (e.key === "Escape") {
        setCmdOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const notify = useCallback((text: string) => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev.slice(-2), { id, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 2600);
  }, []);

  const updateSettings = useCallback((patch: Partial<UserSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      if (patch.theme) applyTheme(patch.theme);
      return next;
    });
  }, []);

  const toggleFavorite = useCallback((slug: string) => {
    setFavorites((prev) => {
      const exists = prev.includes(slug);
      const next = exists ? prev.filter((s) => s !== slug) : [slug, ...prev];
      saveFavorites(next);
      return next;
    });
  }, []);

  const isFavorite = useCallback(
    (slug: string) => favorites.includes(slug),
    [favorites]
  );

  const recordToolVisit = useCallback((slug: string) => {
    setRecentTools((prev) => {
      const next = [slug, ...prev.filter((s) => s !== slug)].slice(0, 24);
      saveRecentTools(next);
      return next;
    });
  }, []);

  const addTrayFile = useCallback(
    async (blob: Blob, name: string, sourceTool?: string): Promise<TrayFile> => {
      const item: TrayFile = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        name,
        type: blob.type || "application/octet-stream",
        size: blob.size,
        createdAt: Date.now(),
        sourceTool,
        blob,
      };
      setTrayFiles((prev) => [item, ...prev].slice(0, 12));
      if (settings.cacheFileCopies) {
        await idbPutTrayFile(item);
      }
      if (settings.saveRecentFiles) {
        setRecentFiles((prev) => {
          const entry: RecentFileEntry = {
            id: item.id,
            name: item.name,
            type: item.type,
            size: item.size,
            toolSlug: sourceTool || "universal-drop",
            openedAt: item.createdAt,
          };
          const next = [entry, ...prev].slice(0, 20);
          saveRecentFiles(next);
          return next;
        });
      }
      return item;
    },
    [settings.cacheFileCopies, settings.saveRecentFiles]
  );

  const removeTrayFile = useCallback(async (id: string) => {
    setTrayFiles((prev) => prev.filter((f) => f.id !== id));
    await idbDeleteTrayFile(id);
  }, []);

  const clearTray = useCallback(async () => {
    setTrayFiles([]);
    await idbClearTray();
  }, []);

  const consumePendingFile = useCallback(() => {
    const f = pendingFile;
    if (f) setPendingFile(null);
    return f;
  }, [pendingFile]);

  const clearHistory = useCallback(() => {
    setRecentTools([]);
    setRecentFiles([]);
    saveRecentTools([]);
    saveRecentFiles([]);
    notify("Tool and file history cleared");
  }, [notify]);

  const wipeAllLocal = useCallback(() => {
    clearAllLocalData();
    setFavorites([]);
    setRecentTools([]);
    setRecentFiles([]);
    setTrayFiles([]);
    setSettings(DEFAULT_SETTINGS);
    applyTheme("light");
    notify("All local Mellokit data cleared");
  }, [notify]);

  return (
    <MellokitContext.Provider
      value={{
        settings,
        updateSettings,
        favorites,
        toggleFavorite,
        isFavorite,
        recentTools,
        recordToolVisit,
        recentFiles,
        clearHistory,
        wipeAllLocal,
        trayFiles,
        addTrayFile,
        removeTrayFile,
        clearTray,
        pendingFile,
        setPendingFile,
        consumePendingFile,
        cmdOpen,
        setCmdOpen,
        statusText,
        setStatusText,
        notify,
      }}
    >
      {children}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          style={{
            position: "fixed",
            bottom: 42,
            right: 16,
            zIndex: 120,
            display: "flex",
            flexDirection: "column",
            gap: 8,
            pointerEvents: "none",
          }}
        >
          {toasts.map((t) => (
            <div
              key={t.id}
              style={{
                background: "var(--bg-inverted)",
                color: "var(--fg-inverted)",
                padding: "8px 14px",
                borderRadius: 8,
                fontSize: 12.5,
                fontWeight: 500,
                boxShadow: "var(--shadow-md)",
              }}
            >
              {t.text}
            </div>
          ))}
        </div>
      )}
    </MellokitContext.Provider>
  );
}

export function useMellokit(): MellokitContextValue {
  const ctx = useContext(MellokitContext);
  if (!ctx) throw new Error("useMellokit must be used inside MellokitProvider");
  return ctx;
}
