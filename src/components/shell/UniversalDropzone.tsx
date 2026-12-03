"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, FileUp, Sparkles, X } from "lucide-react";
import { suggestToolsForFile } from "@/data/tools";
import { useMellokit } from "@/context/MellokitContext";
import { formatBytes } from "@/lib/storage";
import styles from "./UniversalDropzone.module.scss";

const SUPPORTED_TAGS: { label: string; cat: string }[] = [
  { label: "PDF", cat: "pdf" },
  { label: "DOCX", cat: "student" },
  { label: "PPTX", cat: "utilities" },
  { label: "PNG / JPG", cat: "images" },
  { label: "WEBP / SVG", cat: "design" },
  { label: "CSV", cat: "data" },
  { label: "JSON", cat: "developer" },
  { label: "ZIP", cat: "files" },
  { label: "MP3 / WAV", cat: "media" },
  { label: "MP4", cat: "social" },
];

export function UniversalDropzone() {
  const [dragging, setDragging] = useState(false);
  const [pickedFile, setPickedFile] = useState<File | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const { setPendingFile, addTrayFile, notify } = useMellokit();

  const acceptFile = (file: File) => {
    setPickedFile(file);
    void addTrayFile(file, file.name, "universal-drop");
  };

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      const files = e.clipboardData?.files;
      if (files && files.length > 0) {
        acceptFile(files[0]);
        notify(`Pasted "${files[0].name}" locally`);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, []);

  const suggestions = pickedFile
    ? suggestToolsForFile({ name: pickedFile.name, type: pickedFile.type })
    : [];

  const openWithTool = (slug: string, name: string) => {
    if (!pickedFile) return;
    setPendingFile(pickedFile);
    notify(`Opened "${pickedFile.name}" in ${name}`);
    router.push(`/tools/${slug}`);
  };

  return (
    <div
      className={styles.dropCard}
      data-dragging={dragging}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        const f = e.dataTransfer.files?.[0];
        if (f) acceptFile(f);
      }}
    >
      <input
        ref={inputRef}
        type="file"
        className="sr-only"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) acceptFile(f);
        }}
      />

      <div className={styles.dropTop}>
        <div className={styles.dropIntro}>
          <div className={styles.dropIcon}>
            <Sparkles size={22} strokeWidth={2} />
          </div>
          <div>
            <div className={styles.dropTitle}>
              Drop homework, slides, photos, or code right here
            </div>
            <div className={styles.dropSub}>
              We auto-detect the file locally and open the exact tools you need in 1 click.
            </div>
          </div>
        </div>

        <div className={styles.dropActions}>
          <span className={styles.handHint}>or Ctrl+V!</span>
          <button
            type="button"
            className="mk-btn mk-btn--primary mk-btn--lg"
            onClick={() => inputRef.current?.click()}
          >
            <FileUp size={15} />
            Pick a file
          </button>
        </div>
      </div>

      <div className={styles.formats}>
        {SUPPORTED_TAGS.map((tag) => (
          <span
            key={tag.label}
            className={styles.formatTag}
            style={{
              background: `var(--cat-${tag.cat}-bg)`,
              color: `var(--cat-${tag.cat}-fg)`,
            }}
          >
            {tag.label}
          </span>
        ))}
      </div>

      {pickedFile && (
        <div className={styles.loadedBox}>
          <div className={styles.loadedHeader}>
            <div className={styles.fileMeta}>
              <span>{pickedFile.name}</span>
              <span className={styles.fileSize}>
                {formatBytes(pickedFile.size)} · {pickedFile.type || "local file"}
              </span>
            </div>
            <button
              type="button"
              className="mk-btn mk-btn--ghost mk-btn--sm"
              onClick={() => setPickedFile(null)}
            >
              <X size={13} /> Clear
            </button>
          </div>
          <div className={styles.suggestGrid}>
            {suggestions.map((tool) => (
              <button
                key={tool.slug}
                type="button"
                className={styles.suggestBtn}
                onClick={() => openWithTool(tool.slug, tool.name)}
              >
                <div style={{ minWidth: 0 }}>
                  <div className={styles.suggestName}>{tool.name}</div>
                  <div className={styles.suggestDesc}>{tool.shortDesc}</div>
                </div>
                <ArrowRight size={14} style={{ flexShrink: 0, color: "var(--accent-brand)" }} />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
