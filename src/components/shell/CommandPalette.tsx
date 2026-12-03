"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, X } from "lucide-react";
import { useMellokit } from "@/context/MellokitContext";
import { ALL_TOOLS, TOTAL_TOOLS, searchTools } from "@/data/tools";
import { CATEGORY_MAP } from "@/data/categories";
import { CategoryIcon } from "./CategoryIcon";
import styles from "./CommandPalette.module.scss";

export function CommandPalette() {
  const { cmdOpen, setCmdOpen, favorites, recentTools } = useMellokit();
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

  const items = useMemo(() => {
    if (query.trim()) return searchTools(query, 28);
    const pinned = [...favorites, ...recentTools]
      .filter((v, i, a) => a.indexOf(v) === i)
      .map((slug) => ALL_TOOLS.find((t) => t.slug === slug))
      .filter((t): t is NonNullable<typeof t> => Boolean(t));
    const defaults = searchTools("", 20).filter(
      (t) => !pinned.some((p) => p.slug === t.slug)
    );
    return [...pinned.slice(0, 6), ...defaults].slice(0, 20);
  }, [query, favorites, recentTools]);

  useEffect(() => {
    if (cmdOpen) {
      setQuery("");
      setActiveIndex(0);
      setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [cmdOpen]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  if (!cmdOpen) return null;

  const navigate = (slug: string) => {
    setCmdOpen(false);
    router.push(`/tools/${slug}`);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((i) => (items.length ? (i + 1) % items.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) =>
        items.length ? (i - 1 + items.length) % items.length : 0
      );
    } else if (e.key === "Enter" && items[activeIndex]) {
      e.preventDefault();
      navigate(items[activeIndex].slug);
    }
  };

  return (
    <div
      className={styles.backdrop}
      role="dialog"
      aria-modal="true"
      aria-label="Search tools"
      onClick={(e) => {
        if (e.target === e.currentTarget) setCmdOpen(false);
      }}
    >
      <div className={styles.dialog} onKeyDown={onKeyDown}>
        <div className={styles.inputRow}>
          <Search size={16} />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Search ${TOTAL_TOOLS} tools — try "make pdf smaller", "apa", "gpa", "json"...`}
            aria-label="Search all tools"
          />
          <button
            type="button"
            className="mk-btn mk-btn--ghost mk-btn--icon"
            aria-label="Close search"
            onClick={() => setCmdOpen(false)}
          >
            <X size={15} />
          </button>
        </div>

        <div className={styles.results}>
          <div className={styles.groupLabel}>
            {query.trim()
              ? `${items.length} matching tools`
              : "Suggested & Recent"}
          </div>
          {items.length === 0 ? (
            <div className="mk-empty">
              <p>No tools matched &ldquo;{query}&rdquo;.</p>
              <span style={{ fontSize: 12 }}>
                Try searching by task like &ldquo;merge pdf&rdquo;, &ldquo;gpa&rdquo;, or &ldquo;compress&rdquo;.
              </span>
            </div>
          ) : (
            items.map((tool, idx) => {
              const cat = CATEGORY_MAP[tool.category];
              return (
                <button
                  key={tool.slug}
                  type="button"
                  className={styles.item}
                  data-active={idx === activeIndex}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => navigate(tool.slug)}
                >
                  <span
                    className={styles.itemIcon}
                    style={{
                      background: `var(--cat-${cat.colorVar}-bg)`,
                      color: `var(--cat-${cat.colorVar}-fg)`,
                    }}
                  >
                    <CategoryIcon category={tool.category} size={14} />
                  </span>
                  <span className={styles.itemMeta}>
                    <div className={styles.itemName}>{tool.name}</div>
                    <div className={styles.itemDesc}>{tool.shortDesc}</div>
                  </span>
                  <span className={styles.itemCat}>{cat.shortName}</span>
                </button>
              );
            })
          )}
        </div>

        <div className={styles.footer}>
          <div className={styles.footerHints}>
            <span>
              <kbd className="mk-kbd">↑</kbd>
              <kbd className="mk-kbd">↓</kbd> navigate
            </span>
            <span>
              <kbd className="mk-kbd">↵</kbd> open
            </span>
            <span>
              <kbd className="mk-kbd">Esc</kbd> close
            </span>
          </div>
          <span>100% Local · No Upload</span>
        </div>
      </div>
    </div>
  );
}
