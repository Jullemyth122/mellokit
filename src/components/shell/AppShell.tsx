"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowRight,
  Clock,
  Download,
  Home,
  Layers,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  Shield,
  Star,
  Sun,
  X,
} from "lucide-react";
import { CATEGORIES } from "@/data/categories";
import {
  TOOL_BY_SLUG,
  TOOLS_BY_CATEGORY,
  TOTAL_TOOLS,
  suggestToolsForFile,
} from "@/data/tools";
import { useMellokit } from "@/context/MellokitContext";
import { downloadBlob, formatBytes } from "@/lib/storage";
import { CategoryIcon } from "./CategoryIcon";
import { CommandPalette } from "./CommandPalette";
import { MellokitLogo } from "./MellokitLogo";
import styles from "./AppShell.module.scss";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    settings,
    updateSettings,
    setCmdOpen,
    statusText,
    trayFiles,
    removeTrayFile,
    clearTray,
    setPendingFile,
    notify,
  } = useMellokit();

  const [mobileOpen, setMobileOpen] = useState(false);

  const activeToolSlug = pathname.startsWith("/tools/")
    ? pathname.replace("/tools/", "").split("/")[0]
    : null;
  const activeTool = activeToolSlug ? TOOL_BY_SLUG[activeToolSlug] : null;
  const activeCategoryId =
    activeTool?.category ||
    CATEGORIES.find((c) => pathname === `/${c.id}`)?.id ||
    null;

  const isCollapsed = settings.sidebarCollapsed;

  const toggleTheme = () => {
    const next = settings.theme === "dark" ? "light" : "dark";
    updateSettings({ theme: next });
  };

  const handleChainFile = (trayId: string) => {
    const item = trayFiles.find((f) => f.id === trayId);
    if (!item) return;
    const suggestions = suggestToolsForFile({ name: item.name, type: item.type });
    const nextTool =
      suggestions.find((t) => t.slug !== activeToolSlug) || suggestions[0];
    if (!nextTool) return;
    const file = new File([item.blob], item.name, {
      type: item.type,
      lastModified: item.createdAt,
    });
    setPendingFile(file);
    notify(`Loaded "${item.name}" into ${nextTool.name}`);
    router.push(`/tools/${nextTool.slug}`);
  };

  return (
    <div className={styles.shell}>
      <a href="#main" className="mk-skip-link">
        Skip to main content
      </a>
      {mobileOpen && (
        <div
          className={styles.mobileScrim}
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        aria-label="Primary navigation"
        className={styles.sidebar}
        data-collapsed={isCollapsed}
        data-mobile-open={mobileOpen}
      >
        <div className={styles.brandRow}>
          <Link
            href="/"
            className={styles.brandLink}
            onClick={() => setMobileOpen(false)}
          >
            <MellokitLogo size={32} idSuffix="sidebar" />
            {!isCollapsed && (
              <>
                <span className={styles.brandName}>Mellokit</span>
                <span className={styles.brandTag}>{TOTAL_TOOLS}</span>
              </>
            )}
          </Link>
          <button
            type="button"
            className="mk-btn mk-btn--ghost mk-btn--icon"
            aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            onClick={() => updateSettings({ sidebarCollapsed: !isCollapsed })}
          >
            {isCollapsed ? (
              <PanelLeftOpen size={16} />
            ) : (
              <PanelLeftClose size={16} />
            )}
          </button>
        </div>

        <div className={styles.searchWrap}>
          <button
            type="button"
            className={styles.searchBtn}
            onClick={() => setCmdOpen(true)}
            aria-label="Search tools"
          >
            <Search size={14} style={{ flexShrink: 0, color: "var(--accent-brand)" }} />
            {!isCollapsed && (
              <>
                <span className={styles.searchLabel}>Find any tool...</span>
                <kbd className="mk-kbd">⌘K</kbd>
              </>
            )}
          </button>
        </div>

        <nav className={styles.navScroll}>
          <Link
            href="/"
            className={styles.navLink}
            data-active={pathname === "/"}
            onClick={() => setMobileOpen(false)}
          >
            <span className={styles.navIcon}>
              <Home size={15} strokeWidth={2} />
            </span>
            {!isCollapsed && <span className={styles.navText}>Study Desk</span>}
          </Link>
          <Link
            href="/recent"
            className={styles.navLink}
            data-active={pathname === "/recent"}
            onClick={() => setMobileOpen(false)}
          >
            <span className={styles.navIcon}>
              <Clock size={15} strokeWidth={2} />
            </span>
            {!isCollapsed && <span className={styles.navText}>Recent</span>}
          </Link>
          <Link
            href="/favorites"
            className={styles.navLink}
            data-active={pathname === "/favorites"}
            onClick={() => setMobileOpen(false)}
          >
            <span className={styles.navIcon}>
              <Star size={15} strokeWidth={2} />
            </span>
            {!isCollapsed && <span className={styles.navText}>Favorites</span>}
          </Link>

          <div className={styles.navGroup}>
            {!isCollapsed && (
              <div className={styles.navGroupLabel}>Toolkits</div>
            )}
            {CATEGORIES.map((cat) => {
              const tools = TOOLS_BY_CATEGORY[cat.id];
              const isCatActive = activeCategoryId === cat.id;
              const featured = tools.filter((t) => t.featured).slice(0, 3);
              return (
                <div key={cat.id}>
                  <Link
                    href={`/${cat.id}`}
                    className={styles.navLink}
                    data-active={isCatActive}
                    title={cat.name}
                    onClick={() => setMobileOpen(false)}
                  >
                    <span
                      className={styles.navIcon}
                      style={{
                        background: `var(--cat-${cat.colorVar}-bg)`,
                        color: `var(--cat-${cat.colorVar}-fg)`,
                      }}
                    >
                      <CategoryIcon category={cat.id} size={14} />
                    </span>
                    {!isCollapsed && (
                      <>
                        <span className={styles.navText}>{cat.shortName}</span>
                        <span className={styles.navCount}>{tools.length}</span>
                      </>
                    )}
                  </Link>

                  {!isCollapsed && isCatActive && (
                    <div className={styles.subList}>
                      {featured.map((ft) => (
                        <Link
                          key={ft.slug}
                          href={`/tools/${ft.slug}`}
                          className={styles.subLink}
                          title={ft.name}
                          data-active={activeToolSlug === ft.slug}
                          onClick={() => setMobileOpen(false)}
                        >
                          {ft.name}
                        </Link>
                      ))}
                      <Link
                        href={`/${cat.id}`}
                        className={styles.subLink}
                        onClick={() => setMobileOpen(false)}
                      >
                        See all {tools.length} →
                      </Link>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </nav>

        <div className={styles.sidebarFooter}>
          <Link
            href="/privacy"
            className={styles.navLink}
            data-active={pathname === "/privacy"}
            onClick={() => setMobileOpen(false)}
          >
            <span className={styles.navIcon}>
              <Shield size={15} strokeWidth={2} />
            </span>
            {!isCollapsed && (
              <span className={styles.navText}>Privacy & Safety</span>
            )}
          </Link>
          <Link
            href="/settings"
            className={styles.navLink}
            data-active={pathname === "/settings"}
            onClick={() => setMobileOpen(false)}
          >
            <span className={styles.navIcon}>
              <Settings size={15} strokeWidth={2} />
            </span>
            {!isCollapsed && <span className={styles.navText}>Settings</span>}
          </Link>
        </div>
      </aside>

      <div className={styles.mainColumn}>
        <header className={styles.topbar}>
          <div className={styles.topbarLeft}>
            <button
              type="button"
              className={`mk-btn mk-btn--ghost mk-btn--icon ${styles.mobileMenuBtn}`}
              aria-label="Open navigation menu"
              onClick={() => setMobileOpen(true)}
            >
              <Menu size={18} />
            </button>

            {pathname === "/" ? (
              <div className={styles.shortcuts}>
                <span>
                  <kbd className="mk-kbd">⌘K</kbd> Jump to any of {TOTAL_TOOLS} tools
                </span>
                <span>
                  <kbd className="mk-kbd">Ctrl+V</kbd> Paste a file or screenshot
                </span>
              </div>
            ) : (
              <div className={styles.breadcrumb}>
                <Link href="/">Desk</Link>
                <span>/</span>
                {activeCategoryId && (
                  <>
                    <Link href={`/${activeCategoryId}`}>
                      {CATEGORIES.find((c) => c.id === activeCategoryId)?.name}
                    </Link>
                    {activeTool && (
                      <>
                        <span>/</span>
                        <span style={{ color: "var(--fg-primary)", fontWeight: 600 }}>
                          {activeTool.name}
                        </span>
                      </>
                    )}
                  </>
                )}
                {!activeCategoryId && (
                  <span style={{ color: "var(--fg-primary)", fontWeight: 600 }}>
                    {pathname.replace("/", "").toUpperCase()}
                  </span>
                )}
              </div>
            )}
          </div>

          <div className={styles.topbarRight}>
            <span
              className="mk-pill mk-pill--local"
              title="All files stay strictly inside your browser"
            >
              <span className="mk-dot" />
              100% Local · Free
            </span>
            <button
              type="button"
              className="mk-btn mk-btn--ghost mk-btn--icon"
              onClick={toggleTheme}
              aria-label="Toggle light or dark study mode"
              title={
                settings.theme === "dark"
                  ? "Switch to Day Notebook mode"
                  : "Switch to Late-Night Study mode"
              }
            >
              {settings.theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
            </button>
          </div>
        </header>

        <main id="main" className={styles.content}>
          {children}
        </main>

        {trayFiles.length > 0 && (
          <div className={styles.tray} aria-label="Local File Tray">
            <span className={styles.trayLabel}>
              <Layers size={14} />
              Backpack Tray ({trayFiles.length})
            </span>
            <div className={styles.trayItems}>
              {trayFiles.slice(0, 5).map((item) => (
                <div key={item.id} className={styles.trayChip}>
                  <span style={{ maxWidth: 150, overflow: "hidden", textOverflow: "ellipsis" }}>
                    {item.name}
                  </span>
                  <span className={styles.traySize}>{formatBytes(item.size)}</span>
                  <button
                    type="button"
                    className={styles.trayAction}
                    onClick={() => handleChainFile(item.id)}
                    title="Send directly to the next compatible tool"
                  >
                    Next tool <ArrowRight size={11} />
                  </button>
                  <button
                    type="button"
                    aria-label={`Download ${item.name}`}
                    onClick={() => downloadBlob(item.blob, item.name)}
                    style={{ color: "var(--fg-secondary)", display: "inline-flex" }}
                  >
                    <Download size={12} />
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove ${item.name}`}
                    onClick={() => void removeTrayFile(item.id)}
                    style={{ color: "var(--fg-muted)", display: "inline-flex" }}
                  >
                    <X size={12} />
                  </button>
                </div>
              ))}
            </div>
            <button
              type="button"
              className="mk-btn mk-btn--ghost mk-btn--sm"
              onClick={() => void clearTray()}
            >
              Clear
            </button>
          </div>
        )}

        <footer className={styles.statusBar}>
          <div className={styles.statusLeft}>
            <span className="mk-dot" />
            <span>{statusText}</span>
          </div>
          <div className={styles.statusRight}>
            Saved locally on your device · No sign-ups · Zero uploads
          </div>
        </footer>
      </div>

      <CommandPalette />
    </div>
  );
}
