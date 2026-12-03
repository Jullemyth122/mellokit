"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { ArrowUpRight, Share2, Star } from "lucide-react";
import type { ToolDefinition, ToolFAQ } from "@/types/tool";
import { CATEGORY_MAP } from "@/data/categories";
import { useMellokit } from "@/context/MellokitContext";
import { CategoryIcon } from "@/components/shell/CategoryIcon";
import { ToolEngineRouter } from "@/components/engines/ToolEngineRouter";
import styles from "./Pages.module.scss";

export function ToolPageClient({
  tool,
  related,
  faqs,
}: {
  tool: ToolDefinition;
  related: ToolDefinition[];
  faqs: ToolFAQ[];
}) {
  const { isFavorite, toggleFavorite, recordToolVisit, setStatusText, notify } =
    useMellokit();
  const cat = CATEGORY_MAP[tool.category];
  const starred = isFavorite(tool.slug);

  useEffect(() => {
    recordToolVisit(tool.slug);
    setStatusText(`${tool.name} · Runs 100% locally in your browser`);
  }, [tool.slug, tool.name, recordToolVisit, setStatusText]);

  return (
    <div>
      <div className={styles.toolHeader}>
        <div className={styles.toolHeaderLeft}>
          <span
            className={styles.toolIcon}
            style={{
              background: `var(--cat-${cat.colorVar}-bg)`,
              color: `var(--cat-${cat.colorVar}-fg)`,
              width: 36,
              height: 36,
            }}
          >
            <CategoryIcon category={tool.category} size={17} />
          </span>
          <div style={{ minWidth: 0 }}>
            <h1 className={styles.toolTitle}>{tool.name}</h1>
            <p className={styles.toolSub}>{tool.shortDesc}</p>
          </div>
        </div>

        <div className={styles.toolHeaderActions}>
          <button
            type="button"
            className="mk-btn mk-btn--sm"
            onClick={() => {
              toggleFavorite(tool.slug);
              notify(starred ? "Removed from favorites" : "Pinned to favorites");
            }}
          >
            <Star
              size={13}
              fill={starred ? "currentColor" : "none"}
              style={{ color: starred ? "var(--accent-warning)" : undefined }}
            />
            {starred ? "Starred" : "Favorite"}
          </button>
          <button
            type="button"
            className="mk-btn mk-btn--sm"
            onClick={async () => {
              await navigator.clipboard.writeText(window.location.href);
              notify("Tool link copied");
            }}
          >
            <Share2 size={13} /> Share
          </button>
        </div>
      </div>

      <ToolEngineRouter tool={tool} />

      <div className={`${styles.toolSeoSection} no-print`}>
        <section>
          <div className={styles.sectionHeader}>
            <h2 className={styles.sectionTitle}>Related {cat.name}</h2>
            <Link href={`/${cat.id}`} className={styles.sectionLink}>
              Browse all {cat.shortName} tools →
            </Link>
          </div>
          <div className={styles.cardGrid}>
            {related.map((item) => (
              <Link
                key={item.slug}
                href={`/tools/${item.slug}`}
                className={styles.toolCard}
              >
                <div className={styles.toolCardTop}>
                  <span className={styles.toolCardName}>{item.name}</span>
                  <ArrowUpRight size={14} style={{ color: "var(--fg-muted)" }} />
                </div>
                <p className={styles.toolCardDesc}>{item.shortDesc}</p>
              </Link>
            ))}
          </div>
        </section>

        <section>
          <div className={styles.sectionHeader}>
            <h2 className={styles.sectionTitle}>Privacy & Frequently Asked Questions</h2>
          </div>
          <div className={styles.faqGrid}>
            {faqs.map((f) => (
              <div key={f.q} className={styles.faqCard}>
                <h3>{f.q}</h3>
                <p>{f.a}</p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
