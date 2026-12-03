"use client";

import React from "react";
import Link from "next/link";
import { ArrowUpRight, Star } from "lucide-react";
import { ALL_TOOLS, TOOL_BY_SLUG } from "@/data/tools";
import { useMellokit } from "@/context/MellokitContext";
import { CategoryIcon } from "@/components/shell/CategoryIcon";
import styles from "@/components/pages/Pages.module.scss";

export default function FavoritesPage() {
  const { favorites } = useMellokit();
  const starredTools = favorites
    .map((slug) => TOOL_BY_SLUG[slug])
    .filter((t): t is NonNullable<typeof t> => Boolean(t));
  const starterTools = ALL_TOOLS.filter((t) => t.featured).slice(0, 8);

  return (
    <div className={styles.page}>
      <section className={styles.hero}>
        <h1 className={styles.catTitle}>Favorites</h1>
        <p className={styles.heroSub}>
          Star any tool to pin it here and prioritize it in ⌘K search. Saved locally in your browser — no account required.
        </p>
      </section>

      {starredTools.length > 0 ? (
        <div className={styles.cardGrid}>
          {starredTools.map((tool) => (
            <Link key={tool.slug} href={`/tools/${tool.slug}`} className={styles.toolCard}>
              <div className={styles.toolCardTop}>
                <span
                  className={styles.toolIcon}
                  style={{
                    background: `var(--cat-${tool.category}-bg)`,
                    color: `var(--cat-${tool.category}-fg)`,
                  }}
                >
                  <CategoryIcon category={tool.category} size={15} />
                </span>
                <Star size={14} fill="currentColor" style={{ color: "var(--accent-warning)" }} />
              </div>
              <div className={styles.toolCardName}>{tool.name}</div>
              <p className={styles.toolCardDesc}>{tool.shortDesc}</p>
            </Link>
          ))}
        </div>
      ) : (
        <section>
          <div className={styles.sectionHeader}>
            <h2 className={styles.sectionTitle}>No favorites yet — popular places to start</h2>
          </div>
          <div className={styles.cardGrid}>
            {starterTools.map((tool) => (
              <Link key={tool.slug} href={`/tools/${tool.slug}`} className={styles.toolCard}>
                <div className={styles.toolCardTop}>
                  <span className={styles.toolCardName}>{tool.name}</span>
                  <ArrowUpRight size={14} style={{ color: "var(--fg-muted)" }} />
                </div>
                <p className={styles.toolCardDesc}>{tool.shortDesc}</p>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
