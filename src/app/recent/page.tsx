"use client";

import React from "react";
import Link from "next/link";
import { ArrowUpRight, Trash2 } from "lucide-react";
import { TOOL_BY_SLUG } from "@/data/tools";
import { useMellokit } from "@/context/MellokitContext";
import { formatBytes } from "@/lib/storage";
import styles from "@/components/pages/Pages.module.scss";

export default function RecentPage() {
  const { recentTools, recentFiles, clearHistory } = useMellokit();
  const tools = recentTools
    .map((slug) => TOOL_BY_SLUG[slug])
    .filter((t): t is NonNullable<typeof t> => Boolean(t));

  return (
    <div className={styles.page}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16, flexWrap: "wrap" }}>
        <div>
          <h1 className={styles.catTitle}>Recent Activity</h1>
          <p className={styles.catTagline}>
            Your recently opened tools and processed files — stored strictly on this device.
          </p>
        </div>
        {(tools.length > 0 || recentFiles.length > 0) && (
          <button type="button" className="mk-btn mk-btn--danger mk-btn--sm" onClick={clearHistory}>
            <Trash2 size={13} /> Clear History
          </button>
        )}
      </div>

      <section>
        <div className={styles.sectionHeader}>
          <h2 className={styles.sectionTitle}>Recent Tools ({tools.length})</h2>
        </div>
        {tools.length === 0 ? (
          <div className="mk-empty">No tools visited yet. Open any tool to build your quick history.</div>
        ) : (
          <div className={styles.cardGrid}>
            {tools.map((tool) => (
              <Link key={tool.slug} href={`/tools/${tool.slug}`} className={styles.toolCard}>
                <div className={styles.toolCardTop}>
                  <span className={styles.toolCardName}>{tool.name}</span>
                  <ArrowUpRight size={14} style={{ color: "var(--fg-muted)" }} />
                </div>
                <p className={styles.toolCardDesc}>{tool.shortDesc}</p>
              </Link>
            ))}
          </div>
        )}
      </section>

      <section>
        <div className={styles.sectionHeader}>
          <h2 className={styles.sectionTitle}>Recent Local Files ({recentFiles.length})</h2>
        </div>
        {recentFiles.length === 0 ? (
          <div className="mk-empty">No files processed yet in this browser.</div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {recentFiles.map((f) => (
              <div key={f.id} className={styles.settingRow}>
                <div>
                  <div className={styles.settingTitle}>{f.name}</div>
                  <div className={styles.settingDesc}>
                    {formatBytes(f.size)} · {new Date(f.openedAt).toLocaleString()}
                  </div>
                </div>
                <span className="mk-pill">{f.toolSlug}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
