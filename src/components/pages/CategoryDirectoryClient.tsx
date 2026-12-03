"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, Search } from "lucide-react";
import type { CategoryMeta, ToolDefinition } from "@/types/tool";
import { CategoryIcon } from "@/components/shell/CategoryIcon";
import styles from "./Pages.module.scss";

export function CategoryDirectoryClient({
  category,
  tools,
}: {
  category: CategoryMeta;
  tools: ToolDefinition[];
}) {
  const [filter, setFilter] = useState("");

  const featured = useMemo(() => tools.filter((t) => t.featured).slice(0, 3), [tools]);
  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return tools;
    return tools.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.shortDesc.toLowerCase().includes(q) ||
        t.keywords.some((k) => k.toLowerCase().includes(q))
    );
  }, [tools, filter]);

  return (
    <div className={styles.page}>
      <section
        className={styles.catBanner}
        style={{
          background: `linear-gradient(135deg, var(--bg-elevated) 0%, var(--cat-${category.colorVar}-bg) 100%)`,
        }}
      >
        <div>
          <div
            className={styles.catIndex}
            style={{ color: `var(--cat-${category.colorVar}-fg)` }}
          >
            TOOLKIT {category.index} / 13 · {category.shortName.toUpperCase()}
          </div>
          <h1 className={styles.catTitle}>{category.name}</h1>
          <p className={styles.catTagline}>{category.tagline}</p>
        </div>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 10 }}>
          <span className="mk-pill mk-pill--local">
            <span className="mk-dot" />
            {tools.length} Free Local Tools
          </span>
          <div style={{ position: "relative", width: 250 }}>
            <Search
              size={14}
              style={{
                position: "absolute",
                left: 11,
                top: "50%",
                transform: "translateY(-50%)",
                color: "var(--fg-tertiary)",
              }}
            />
            <input
              className="mk-input"
              style={{ paddingLeft: 34 }}
              placeholder={`Search ${category.shortName.toLowerCase()} tools...`}
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
          </div>
        </div>
      </section>

      {!filter.trim() && featured.length > 0 && (
        <section>
          <div className={styles.sectionHeader}>
            <h2 className={styles.sectionTitle}>Top Picks</h2>
          </div>
          <div className={styles.featuredGrid}>
            {featured.map((tool) => (
              <Link
                key={tool.slug}
                href={`/tools/${tool.slug}`}
                className={styles.featuredCard}
              >
                <div
                  className={styles.featuredBanner}
                  style={{
                    background: `var(--cat-${category.colorVar}-bg)`,
                    color: `var(--cat-${category.colorVar}-fg)`,
                  }}
                >
                  <span
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: 10,
                      background: "var(--bg-elevated)",
                      color: `var(--cat-${category.colorVar}-fg)`,
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      boxShadow: "var(--shadow-xs)",
                    }}
                  >
                    <CategoryIcon category={category.id} size={18} />
                  </span>
                  <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.05em" }}>
                    FEATURED
                  </span>
                </div>
                <div className={styles.featuredBody}>
                  <div className={styles.toolCardName}>{tool.name}</div>
                  <p className={styles.toolCardDesc}>{tool.shortDesc}</p>
                  <span className={styles.openCue}>
                    Open tool <ArrowRight size={13} />
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section>
        <div className={styles.sectionHeader}>
          <h2 className={styles.sectionTitle}>
            {filter.trim()
              ? `Matching Tools (${filtered.length})`
              : `All ${category.name} (${tools.length})`}
          </h2>
        </div>
        {filtered.length === 0 ? (
          <div className="mk-empty">
            No {category.shortName.toLowerCase()} tools matched &ldquo;{filter}&rdquo;.
          </div>
        ) : (
          <div className={styles.cardGrid}>
            {filtered.map((tool) => (
              <Link
                key={tool.slug}
                href={`/tools/${tool.slug}`}
                className={styles.toolCard}
              >
                <div className={styles.toolCardTop}>
                  <span className={styles.toolCardName}>{tool.name}</span>
                  <ArrowUpRight size={15} style={{ color: "var(--fg-muted)" }} />
                </div>
                <p className={styles.toolCardDesc}>{tool.shortDesc}</p>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
