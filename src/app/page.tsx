import React from "react";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, GraduationCap, ShieldCheck, Sparkles } from "lucide-react";
import { CATEGORIES } from "@/data/categories";
import { ALL_TOOLS, TOOLS_BY_CATEGORY, TOTAL_TOOLS } from "@/data/tools";
import { CategoryIcon } from "@/components/shell/CategoryIcon";
import { MellokitLogo } from "@/components/shell/MellokitLogo";
import { UniversalDropzone } from "@/components/shell/UniversalDropzone";
import { buildHomeMetadata } from "@/lib/seo";
import styles from "@/components/pages/Pages.module.scss";

export const metadata = buildHomeMetadata();

const STUDENT_SHORTCUTS = [
  { label: "Visual PDF Editor", slug: "pdf-editor", color: "#e11d48" },
  { label: "DOCX Word Editor", slug: "docx-editor", color: "#2563eb" },
  { label: "DOCX to PDF", slug: "docx-to-pdf", color: "#0284c7" },
  { label: "PDF to PNG", slug: "pdf-to-png", color: "#ea580c" },
  { label: "Calculate my GPA", slug: "gpa-calculator", color: "#4f46e5" },
  { label: "Final Exam Grade", slug: "final-grade-calculator", color: "#7c3aed" },
  { label: "APA 7 Citation", slug: "apa-citation-generator", color: "#059669" },
  { label: "Merge PDFs", slug: "merge-pdf", color: "#be123c" },
  { label: "Pomodoro + Brown Noise", slug: "pomodoro-study-timer", color: "#d97706" },
  { label: "ATS Resume PDF", slug: "ats-resume-builder", color: "#15803d" },
];

export default function HomePage() {
  const studentFeatured = TOOLS_BY_CATEGORY.student.slice(0, 6);
  const popularTools = ALL_TOOLS.filter((t) => t.featured).slice(0, 9);

  return (
    <div className={styles.page}>
      <section className={styles.heroCard}>
        <div className={styles.heroBadgeRow}>
          <MellokitLogo size={40} idSuffix="hero" />
          <span className="mk-pill mk-pill--campus">
            <GraduationCap size={13} />
            Built for Students &amp; Everyday Work
          </span>
          <span className="mk-pill mk-pill--local">
            <span className="mk-dot" />
            {TOTAL_TOOLS} Free Local Tools
          </span>
          <span className="mk-pill mk-pill--highlight">
            <ShieldCheck size={12} />
            No Sign-Up · Zero Uploads
          </span>
        </div>

        <h1 className={styles.heroTitle}>
          Your all-in-one study desk,{" "}
          <span className={styles.highlighter}>right in your browser.</span>
        </h1>

        <div className={styles.heroSubRow}>
          <p className={styles.heroSub}>
            Calculate GPAs, cite essays in APA/MLA, merge lecture slides, compress photos, build ATS resumes, and format code — 100% free, saved locally on your device, and ready even at 2 AM before deadlines.
          </p>
          <span className={styles.handNote}>no account, ever! ↓</span>
        </div>

        <div className={styles.quickActionsWrap}>
          <div className={styles.quickActionsLabel}>I need to...</div>
          <div className={styles.quickChips}>
            {STUDENT_SHORTCUTS.map((chip) => (
              <Link
                key={chip.slug}
                href={`/tools/${chip.slug}`}
                className={styles.quickChip}
              >
                <span className={styles.chipDot} style={{ background: chip.color }} />
                {chip.label}
              </Link>
            ))}
          </div>
        </div>

        <UniversalDropzone />
      </section>

      <section aria-label="Quick category filter">
        <div className={styles.catStrip}>
          {CATEGORIES.map((cat) => (
            <Link key={cat.id} href={`/${cat.id}`} className={styles.catPill}>
              <span
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: 6,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  background: `var(--cat-${cat.colorVar}-bg)`,
                  color: `var(--cat-${cat.colorVar}-fg)`,
                }}
              >
                <CategoryIcon category={cat.id} size={13} />
              </span>
              <span>{cat.shortName}</span>
              <span className={styles.catPillCount}>
                {TOOLS_BY_CATEGORY[cat.id].length}
              </span>
            </Link>
          ))}
        </div>
      </section>

      <section>
        <div className={styles.sectionHeader}>
          <div className={styles.sectionTitleGroup}>
            <span
              className={styles.toolIcon}
              style={{
                background: "var(--cat-student-bg)",
                color: "var(--cat-student-fg)",
              }}
            >
              <GraduationCap size={17} />
            </span>
            <h2 className={styles.sectionTitle}>College &amp; Study Favorites</h2>
          </div>
          <Link href="/student" className={styles.sectionLink}>
            See all {TOOLS_BY_CATEGORY.student.length} student tools →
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
                  <CategoryIcon category="student" size={16} />
                </span>
                <ArrowUpRight size={15} style={{ color: "var(--fg-muted)" }} />
              </div>
              <div className={styles.toolCardName}>{tool.name}</div>
              <p className={styles.toolCardDesc}>{tool.shortDesc}</p>
            </Link>
          ))}
        </div>
      </section>

      <section>
        <div className={styles.sectionHeader}>
          <div className={styles.sectionTitleGroup}>
            <span
              className={styles.toolIcon}
              style={{
                background: "var(--accent-highlight)",
                color: "#854d0e",
              }}
            >
              <Sparkles size={16} />
            </span>
            <h2 className={styles.sectionTitle}>Most Popular Across Campus</h2>
          </div>
          <span className="mk-pill">Press ⌘K to search {TOTAL_TOOLS} tools</span>
        </div>
        <div className={styles.featuredGrid}>
          {popularTools.map((tool) => (
            <Link
              key={tool.slug}
              href={`/tools/${tool.slug}`}
              className={styles.featuredCard}
            >
              <div
                className={styles.featuredBanner}
                style={{
                  background: `var(--cat-${tool.category}-bg)`,
                  color: `var(--cat-${tool.category}-fg)`,
                }}
              >
                <span
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 10,
                    background: "var(--bg-elevated)",
                    color: `var(--cat-${tool.category}-fg)`,
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    boxShadow: "var(--shadow-xs)",
                  }}
                >
                  <CategoryIcon category={tool.category} size={18} />
                </span>
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    textTransform: "uppercase",
                    letterSpacing: "0.05em",
                  }}
                >
                  {tool.category}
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

      <section>
        <div className={styles.sectionHeader}>
          <h2 className={styles.sectionTitle}>
            Explore All {CATEGORIES.length} Toolkits
          </h2>
          <span className="mk-pill">{TOTAL_TOOLS} total tools</span>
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
                    <CategoryIcon category={cat.id} size={16} />
                  </span>
                  <span
                    className="mk-pill"
                    style={{
                      background: `var(--cat-${cat.colorVar}-bg)`,
                      color: `var(--cat-${cat.colorVar}-fg)`,
                      borderColor: "transparent",
                    }}
                  >
                    {count} tools
                  </span>
                </div>
                <div className={styles.toolCardName}>{cat.name}</div>
                <p className={styles.toolCardDesc}>{cat.tagline}</p>
                <div className={styles.openCue}>
                  Open toolkit <ArrowRight size={13} />
                </div>
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
