"use client";

import React from "react";
import { Trash2 } from "lucide-react";
import { useMellokit } from "@/context/MellokitContext";
import styles from "@/components/pages/Pages.module.scss";

export default function SettingsPage() {
  const { settings, updateSettings, clearHistory, clearTray, wipeAllLocal, trayFiles } =
    useMellokit();

  return (
    <div className={styles.page}>
      <section className={styles.hero}>
        <h1 className={styles.catTitle}>Settings</h1>
        <p className={styles.heroSub}>
          Everything here is stored exclusively in this browser&apos;s localStorage and IndexedDB. Nothing is synced or transmitted.
        </p>
      </section>

      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div className={styles.settingRow}>
          <div>
            <div className={styles.settingTitle}>Appearance</div>
            <div className={styles.settingDesc}>
              Light mode is default for crisp daytime readability. Switch to dark or follow your OS.
            </div>
          </div>
          <div className="mk-tabs">
            {(["light", "dark", "system"] as const).map((t) => (
              <button
                key={t}
                type="button"
                data-active={settings.theme === t}
                onClick={() => updateSettings({ theme: t })}
              >
                {t.charAt(0).toUpperCase() + t.slice(1)}
              </button>
            ))}
          </div>
        </div>

        <div className={styles.settingRow}>
          <div>
            <div className={styles.settingTitle}>Remember Recent Files</div>
            <div className={styles.settingDesc}>
              Keep names and sizes of files you process so they appear in Recent Activity.
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.saveRecentFiles}
            className="mk-switch"
            onClick={() => updateSettings({ saveRecentFiles: !settings.saveRecentFiles })}
          />
        </div>

        <div className={styles.settingRow}>
          <div>
            <div className={styles.settingTitle}>Local File Tray Cache (IndexedDB · up to 25 MB)</div>
            <div className={styles.settingDesc}>
              Store exported files temporarily in browser IndexedDB so you can pipe outputs into the next tool in one click.
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <button
              type="button"
              role="switch"
              aria-checked={settings.cacheFileCopies}
              className="mk-switch"
              onClick={() => updateSettings({ cacheFileCopies: !settings.cacheFileCopies })}
            />
            {trayFiles.length > 0 && (
              <button type="button" className="mk-btn mk-btn--sm" onClick={() => void clearTray()}>
                Clear Tray ({trayFiles.length})
              </button>
            )}
          </div>
        </div>

        <div className={styles.settingRow}>
          <div>
            <div className={styles.settingTitle}>Compact Sidebar</div>
            <div className={styles.settingDesc}>
              Collapse the navigation sidebar to icons for wider tool workspaces.
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.sidebarCollapsed}
            className="mk-switch"
            onClick={() => updateSettings({ sidebarCollapsed: !settings.sidebarCollapsed })}
          />
        </div>

        <div className={styles.settingRow}>
          <div>
            <div className={styles.settingTitle}>Clear Tool &amp; File History</div>
            <div className={styles.settingDesc}>
              Remove your recently visited tools and recent file list while keeping favorites.
            </div>
          </div>
          <button type="button" className="mk-btn mk-btn--sm" onClick={clearHistory}>
            Clear History
          </button>
        </div>

        <div className={styles.settingRow}>
          <div>
            <div className={styles.settingTitle}>Wipe All Local Mellokit Data</div>
            <div className={styles.settingDesc}>
              Reset favorites, history, cached tray files, and preferences in this browser.
            </div>
          </div>
          <button type="button" className="mk-btn mk-btn--danger mk-btn--sm" onClick={wipeAllLocal}>
            <Trash2 size={13} /> Reset Everything
          </button>
        </div>
      </div>
    </div>
  );
}
