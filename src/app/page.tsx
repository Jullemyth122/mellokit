import React from "react";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, ShieldCheck, Sparkles } from "lucide-react";
import { CATEGORIES } from "@/data/categories";
import { ALL_TOOLS, TOOLS_BY_CATEGORY, TOTAL_TOOLS } from "@/data/tools";
import { CategoryIcon } from "@/components/shell/CategoryIcon";
import { UniversalDropzone } from "@/components/shell/UniversalDropzone";
import { buildHomeMetadata } from "@/lib/seo";
import styles from "@/components/pages/Pages.module.scss";

export const metadata = buildHomeMetadata();

export default function HomePage() {
  const studentFeatured = TOOLS_BY_CATEGORY.student.slice(0, 6);
  const popularTools = ALL_TOOLS.filter((t) => t.featured).slice(0, 12);

  return (
    <div className={styles.page}>
      <section className={styles.hero}>
        <div className={styles.heroBadgeRow}>
          <span className="mk-pill mk-pill--local">
            <span className="mk-dot" />
            {TOTAL_TOOLS} Free Local Tools
          </span>
          <span className="mk-pill">
            <ShieldCheck size={12} />
            Zero Uploads · Zero Sign-Ups
          </span>
          <span className="mk-pill">
            <Sparkles size={12} />
            Built for Students, Devs & Creators
          </span>
        </div>

        <h1 className={styles.heroTitle}>
          Every everyday tool you need, running right inside your browser.
        </h1>
        <p className={styles.heroSub}>
          PDFs, images, GPA &amp; APA citations, JSON/CSV studios, design generators, and Web Crypto — stored strictly on your device with instant local downloads and zero accounts.
        </p>

        <UniversalDropzone />

        <div className={styles.heroStats}>
          <div className={styles.statCard}>
            <div className={styles.statValue}>{TOTAL_TOOLS}</div>
            <div className={styles.statLabel}>Working client-side tools</div>
          </div>
          <div className={styles.statCard}>
            <div className={styles.statValue}>{CATEGORIES.length}</div>
            <div className={styles.statLabel}>Curated categories</div>
          </div>
          <div className={styles.statCard}>
            <div className={styles.statValue}>0 bytes</div>
            <div className={styles.statLabel}>Uploaded to any server</div>
          </div>
          <div className={styles.statCard}>
            <div className={styles.statValue}>100% Free</div>
            <div className={styles.statLabel}>No sign-ups or paywalls</div>
          </div>
        </div>
      </section>

      <section>
        <div className={styles.sectionHeader}>
          <h2 className={styles.sectionTitle}>College Student Essentials</h2>
          <Link href="/student" className={styles.sectionLink}>
            All {TOOLS_BY_CATEGORY.student.length} student tools →
          </Link>
        </div>
        <div className={styles.cardGrid}>
          {studentFeatured.map((tool) => (
            <Link
              key={tool.slug}
              href={`/tools/${tool.slug}`}
              className={styles.toolCard}
            >
              <div className={styles.toolCardTop}>
                <span
                  className={styles.toolIcon}
                  style={{
                    background: "var(--cat-student-bg)",
                    color: "var(--cat-student-fg)",
                  }}
                >
                  <CategoryIcon category="student" size={15} />
                </span>
                <ArrowUpRight size={14} style={{ color: "var(--fg-muted)" }} />
              </div>
              <div className={styles.toolCardName}>{tool.name}</div>
              <p className={styles.toolCardDesc}>{tool.shortDesc}</p>
            </Link>
          ))}
        </div>
      </section>

      <section>
        <div className={styles.sectionHeader}>
          <h2 className={styles.sectionTitle}>Flagship Studios &amp; Most Used</h2>
          <span className={styles.sectionLink}>Press ⌘K to jump anywhere</span>
        </div>
        <div className={styles.cardGrid}>
          {popularTools.map((tool) => (
            <Link
              key={tool.slug}
              href={`/tools/${tool.slug}`}
              className={styles.toolCard}
            >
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
                <ArrowUpRight size={14} style={{ color: "var(--fg-muted)" }} />
              </div>
              <div className={styles.toolCardName}>{tool.name}</div>
              <p className={styles.toolCardDesc}>{tool.shortDesc}</p>
            </Link>
          ))}
        </div>
      </section>

      <section>
        <div className={styles.sectionHeader}>
          <h2 className={styles.sectionTitle}>Browse All {CATEGORIES.length} Categories</h2>
          <span className={styles.sectionLink}>{TOTAL_TOOLS} total tools</span>
        </div>
        <div className={styles.cardGrid}>
          {CATEGORIES.map((cat) => {
            const count = TOOLS_BY_CATEGORY[cat.id].length;
            return (
              <Link key={cat.id} href={`/${cat.id}`} className={styles.toolCard}>
                <div className={styles.toolCardTop}>
                  <span
                    className={styles.toolIcon}
                    style={{
                      background: `var(--cat-${cat.colorVar}-bg)`,
                      color: `var(--cat-${cat.colorVar}-fg)`,
                    }}
                  >
                    <CategoryIcon category={cat.id} size={15} />
                  </span>
                  <span className="mk-pill">{count} tools</span>
                </div>
                <div className={styles.toolCardName}>{cat.name}</div>
                <p className={styles.toolCardDesc}>{cat.tagline}</p>
                <div
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                    fontSize: 12,
                    fontWeight: 500,
                    color: "var(--fg-tertiary)",
                    marginTop: "auto",
                  }}
                >
                  Explore <ArrowRight size={12} />
                </div>
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
