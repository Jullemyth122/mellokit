"use client";

import React, { useEffect, useRef, useState } from "react";
import { PDFDocument, StandardFonts, degrees, rgb } from "pdf-lib";
import JSZip from "jszip";
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Download,
  FilePlus2,
  Highlighter,
  MousePointer2,
  Pen,
  RotateCw,
  Square,
  Trash2,
  Type as TypeIcon,
  Undo2,
  Upload,
} from "lucide-react";
import type { ToolDefinition } from "@/types/tool";
import { useMellokit } from "@/context/MellokitContext";
import { downloadBlob, downloadText, formatBytes } from "@/lib/storage";
import styles from "./EngineWorkspace.module.scss";

type EditorTool = "select" | "text" | "highlight" | "draw" | "redact";

interface TextAnnotation {
  kind: "text";
  x: number; // normalized 0..1
  y: number;
  text: string;
  size: number;
  color: string;
}

interface BoxAnnotation {
  kind: "redact" | "highlight-box";
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
}

interface StrokeAnnotation {
  kind: "draw" | "highlight";
  color: string;
  width: number;
  points: { x: number; y: number }[];
}

type PageAnnotation = TextAnnotation | BoxAnnotation | StrokeAnnotation;

interface VisualPageState {
  origIndex: number; // 0-based page index in source PDF
  rotation: number; // extra degrees 0/90/180/270
  thumbUrl: string;
  annotations: PageAnnotation[];
}

function parsePageList(spec: string, maxPage: number): number[] {
  const out: number[] = [];
  for (const part of spec.split(",")) {
    const t = part.trim();
    if (!t) continue;
    if (t.includes("-")) {
      const [a, b] = t.split("-").map(Number);
      for (let i = Math.max(1, a); i <= Math.min(maxPage, b); i++) out.push(i - 1);
    } else {
      const p = Number(t);
      if (p >= 1 && p <= maxPage) out.push(p - 1);
    }
  }
  return [...new Set(out)];
}

async function getPdfJs() {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/workers/pdf.worker.min.mjs";
  return pdfjs;
}

function hexToRgb01(hex: string): [number, number, number] {
  const c = hex.replace("#", "");
  const n = parseInt(c.length === 3 ? c.split("").map((x) => x + x).join("") : c, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export function PdfEngine({ tool }: { tool: ToolDefinition }) {
  const { notify, addTrayFile, consumePendingFile, setStatusText } = useMellokit();
  const [files, setFiles] = useState<File[]>([]);
  const [pageCounts, setPageCounts] = useState<number[]>([]);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);

  // Visual Editor / PDF.js state
  const [sourceBytes, setSourceBytes] = useState<Uint8Array | null>(null);
  const [visualPages, setVisualPages] = useState<VisualPageState[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const [editorTool, setEditorTool] = useState<EditorTool>(
    (tool.config?.initialTool as EditorTool) || "text"
  );
  const [inkColor, setInkColor] = useState("#4f46e5");
  const [textDraft, setTextDraft] = useState("Approved · Study Note");
  const [textSize, setTextSize] = useState(16);
  const [zoom, setZoom] = useState(1.25);

  const pageCanvasRef = useRef<HTMLCanvasElement>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement>(null);
  const activeStrokeRef = useRef<StrokeAnnotation | null>(null);
  const boxStartRef = useRef<{ x: number; y: number } | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const pdfJsDocRef = useRef<any>(null);

  // PDF to Images & PDF to Text states
  const [renderedImages, setRenderedImages] = useState<{ page: number; url: string; blob: Blob }[]>([]);
  const [imgFormat, setImgFormat] = useState((tool.config?.imgFormat as string) || "image/png");
  const [extractedPages, setExtractedPages] = useState<string[]>([]);

  // Standard PDF options
  const [angle, setAngle] = useState(Number(tool.config?.angle ?? 90));
  const [rangeSpec, setRangeSpec] = useState("1-3");
  const [watermarkText, setWatermarkText] = useState((tool.config?.defaultText as string) || "MELLOKIT");
  const [headerText, setHeaderText] = useState(
    tool.config?.dateStamp ? `Date: ${new Date().toLocaleDateString()}` : "Course Notes · Mellokit"
  );
  const [batesPrefix, setBatesPrefix] = useState("CASE-");
  const [plainText, setPlainText] = useState(
    "# Study Summary\n\nPaste your essay, syllabus notes, or Markdown here to export a crisp local PDF.\n\nEverything is generated inside your browser using pdf-lib."
  );
  const [metaTitle, setMetaTitle] = useState("");
  const [metaAuthor, setMetaAuthor] = useState("");
  const [metaInfo, setMetaInfo] = useState<Record<string, string>>({});
  const [coverTitle, setCoverTitle] = useState("Semester Research Paper");
  const [coverSub, setCoverSub] = useState("Prepared with Mellokit");

  const sigRef = useRef<HTMLCanvasElement>(null);
  const drawingSigRef = useRef(false);

  const initVisualPdf = async (bytes: Uint8Array, name: string) => {
    setBusy(true);
    try {
      const pdfjs = await getPdfJs();
      const doc = await pdfjs.getDocument({ data: bytes.slice() }).promise;
      pdfJsDocRef.current = doc;
      setSourceBytes(bytes);

      if (tool.mode === "pdf-to-text") {
        const texts: string[] = [];
        for (let i = 1; i <= doc.numPages; i++) {
          const page = await doc.getPage(i);
          const content = await page.getTextContent();
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const str = content.items.map((it: any) => it.str || "").join(" ");
          texts.push(str);
        }
        setExtractedPages(texts);
        setStatusText(`Extracted text from ${doc.numPages} page(s) in ${name}`);
        return;
      }

      if (tool.mode === "pdf-to-images") {
        const imgs: { page: number; url: string; blob: Blob }[] = [];
        const fmt = imgFormat;
        const limit = Math.min(doc.numPages, 40);
        for (let i = 1; i <= limit; i++) {
          const page = await doc.getPage(i);
          const vp = page.getViewport({ scale: 1.6 });
          const c = document.createElement("canvas");
          c.width = vp.width;
          c.height = vp.height;
          await page.render({ canvas: c, canvasContext: c.getContext("2d")!, viewport: vp }).promise;
          const blob = await new Promise<Blob>((res) =>
            c.toBlob((b) => res(b!), fmt, 0.92)
          );
          imgs.push({ page: i, url: URL.createObjectURL(blob), blob });
        }
        setRenderedImages(imgs);
        setStatusText(`Rendered ${imgs.length} page(s) as images locally`);
        return;
      }

      // Build thumbnails for Visual PDF Editor
      const thumbs: VisualPageState[] = [];
      const maxThumbs = Math.min(doc.numPages, 50);
      for (let i = 1; i <= maxThumbs; i++) {
        const page = await doc.getPage(i);
        const vp = page.getViewport({ scale: 0.28 });
        const c = document.createElement("canvas");
        c.width = vp.width;
        c.height = vp.height;
        await page.render({ canvas: c, canvasContext: c.getContext("2d")!, viewport: vp }).promise;
        thumbs.push({
          origIndex: i - 1,
          rotation: 0,
          thumbUrl: c.toDataURL("image/jpeg", 0.75),
          annotations: [],
        });
      }
      setVisualPages(thumbs);
      setActiveIdx(0);
      setStatusText(`Opened ${name} (${doc.numPages} pages) in Visual PDF Editor`);
    } catch (e) {
      notify(`Could not render PDF: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const createSamplePdfAndLoad = async () => {
    const doc = await PDFDocument.create();
    const bold = await doc.embedFont(StandardFonts.HelveticaBold);
    const font = await doc.embedFont(StandardFonts.Helvetica);

    const p1 = doc.addPage([595, 842]);
    p1.drawText("MELLOKIT VISUAL PDF EDITOR — SAMPLE LECTURE NOTES", { x: 48, y: 760, size: 15, font: bold, color: rgb(0.31, 0.27, 0.9) });
    p1.drawText("1. Click 'Add Text' above and click anywhere on this page to write.", { x: 48, y: 710, size: 12, font, color: rgb(0.15, 0.15, 0.17) });
    p1.drawText("2. Use 'Highlight' or 'Draw' to mark up equations and key paragraphs.", { x: 48, y: 682, size: 12, font, color: rgb(0.15, 0.15, 0.17) });
    p1.drawText("3. Use 'Redact' to permanently cover sensitive text with black bars.", { x: 48, y: 654, size: 12, font, color: rgb(0.15, 0.15, 0.17) });
    p1.drawText("4. Reorder, rotate, or delete pages from the thumbnail rail on the left.", { x: 48, y: 626, size: 12, font, color: rgb(0.15, 0.15, 0.17) });
    p1.drawRectangle({ x: 48, y: 470, width: 499, height: 110, borderColor: rgb(0.85, 0.84, 0.8), borderWidth: 1.5, color: rgb(0.98, 0.98, 0.96) });
    p1.drawText("Student Name: _________________________   Date: _______________", { x: 66, y: 530, size: 12, font, color: rgb(0.25, 0.25, 0.28) });
    p1.drawText("Signature:    _________________________", { x: 66, y: 494, size: 12, font, color: rgb(0.25, 0.25, 0.28) });

    const p2 = doc.addPage([595, 842]);
    p2.drawText("PAGE 2 — PRACTICE REORDERING & ROTATING", { x: 48, y: 760, size: 15, font: bold, color: rgb(0.1, 0.1, 0.12) });
    p2.drawText("Everything stays 100% inside your browser. Zero server uploads.", { x: 48, y: 715, size: 12, font, color: rgb(0.3, 0.3, 0.35) });

    const bytes = await doc.save();
    const f = new File([bytes as unknown as BlobPart], "sample-study-notes.pdf", { type: "application/pdf" });
    setFiles([f]);
    setPageCounts([2]);
    await initVisualPdf(bytes, f.name);
  };

  const loadFiles = async (list: FileList | File[]) => {
    const arr = Array.from(list);
    if (!arr.length) return;
    const isMulti = ["merge", "images-to-pdf", "page-counter", "interleave"].includes(tool.mode);
    setFiles((prev) => (isMulti ? [...prev, ...arr] : [arr[0]]));

    const first = arr[0];
    if (["visual-editor", "pdf-to-images", "pdf-to-text"].includes(tool.mode)) {
      const bytes = new Uint8Array(await first.arrayBuffer());
      await initVisualPdf(bytes, first.name);
      return;
    }

    const counts: number[] = [];
    for (const f of arr) {
      if (f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf")) {
        try {
          const doc = await PDFDocument.load(await f.arrayBuffer(), { ignoreEncryption: true });
          counts.push(doc.getPageCount());
          if (arr[0] === f) {
            setMetaTitle(doc.getTitle() || "");
            setMetaAuthor(doc.getAuthor() || "");
            const p0 = doc.getPage(0);
            setMetaInfo({
              Pages: String(doc.getPageCount()),
              Title: doc.getTitle() || "—",
              Author: doc.getAuthor() || "—",
              Producer: doc.getProducer() || "—",
              FirstPageSize: `${Math.round(p0.getWidth())} × ${Math.round(p0.getHeight())} pt`,
            });
          }
        } catch {
          counts.push(0);
        }
      } else {
        counts.push(1);
      }
    }
    setPageCounts((prev) => (isMulti ? [...prev, ...counts] : counts));
    setStatusText(`Loaded ${arr.length} file(s) locally`);
  };

  useEffect(() => {
    const f = consumePendingFile();
    if (f) void loadFiles([f]);
  }, [consumePendingFile]);

  // Render active page in Visual PDF Editor
  useEffect(() => {
    if (tool.mode !== "visual-editor" || !pdfJsDocRef.current || !visualPages[activeIdx]) return;
    let cancelled = false;
    (async () => {
      const vpState = visualPages[activeIdx];
      const page = await pdfJsDocRef.current.getPage(vpState.origIndex + 1);
      const viewport = page.getViewport({ scale: zoom, rotation: (page.rotate + vpState.rotation) % 360 });
      const canvas = pageCanvasRef.current;
      const overlay = overlayCanvasRef.current;
      if (!canvas || !overlay || cancelled) return;
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      overlay.width = viewport.width;
      overlay.height = viewport.height;
      await page.render({ canvas, canvasContext: canvas.getContext("2d")!, viewport }).promise;
      if (!cancelled) redrawOverlay(overlay, vpState.annotations);
    })();
    return () => { cancelled = true; };
  }, [visualPages, activeIdx, zoom, tool.mode]);

  const redrawOverlay = (canvas: HTMLCanvasElement, anns: PageAnnotation[]) => {
    const ctx = canvas.getContext("2d")!;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const a of anns) {
      if (a.kind === "text") {
        ctx.save();
        ctx.fillStyle = a.color;
        ctx.font = `600 ${Math.round(a.size * zoom)}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(a.text, a.x * canvas.width, a.y * canvas.height);
        ctx.restore();
      } else if (a.kind === "redact") {
        ctx.fillStyle = "#0a0a0a";
        ctx.fillRect(a.x * canvas.width, a.y * canvas.height, a.w * canvas.width, a.h * canvas.height);
      } else if (a.kind === "draw" || a.kind === "highlight") {
        if (a.points.length < 2) continue;
        ctx.save();
        ctx.strokeStyle = a.kind === "highlight" ? "rgba(250, 204, 21, 0.45)" : a.color;
        ctx.lineWidth = a.kind === "highlight" ? 18 * zoom : a.width * zoom;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.beginPath();
        ctx.moveTo(a.points[0].x * canvas.width, a.points[0].y * canvas.height);
        for (const pt of a.points.slice(1)) ctx.lineTo(pt.x * canvas.width, pt.y * canvas.height);
        ctx.stroke();
        ctx.restore();
      }
    }
  };

  const getNormPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) / rect.width,
      y: (e.clientY - rect.top) / rect.height,
    };
  };

  const addAnnotationToActive = (ann: PageAnnotation) => {
    setVisualPages((prev) =>
      prev.map((p, i) => (i === activeIdx ? { ...p, annotations: [...p.annotations, ann] } : p))
    );
  };

  const onOverlayDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pos = getNormPos(e);
    if (editorTool === "text") {
      if (!textDraft.trim()) return;
      addAnnotationToActive({ kind: "text", x: pos.x, y: pos.y, text: textDraft, size: textSize, color: inkColor });
      notify("Added text to PDF page");
    } else if (editorTool === "draw" || editorTool === "highlight") {
      e.currentTarget.setPointerCapture(e.pointerId);
      activeStrokeRef.current = {
        kind: editorTool,
        color: editorTool === "highlight" ? "#facc15" : inkColor,
        width: editorTool === "highlight" ? 18 : 2.8,
        points: [pos],
      };
    } else if (editorTool === "redact") {
      e.currentTarget.setPointerCapture(e.pointerId);
      boxStartRef.current = pos;
    }
  };

  const onOverlayMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const overlay = overlayCanvasRef.current;
    if (!overlay || !visualPages[activeIdx]) return;
    const pos = getNormPos(e);
    if (activeStrokeRef.current) {
      activeStrokeRef.current.points.push(pos);
      redrawOverlay(overlay, [...visualPages[activeIdx].annotations, activeStrokeRef.current]);
    } else if (boxStartRef.current) {
      const s = boxStartRef.current;
      const previewBox: BoxAnnotation = {
        kind: "redact",
        x: Math.min(s.x, pos.x),
        y: Math.min(s.y, pos.y),
        w: Math.abs(pos.x - s.x),
        h: Math.abs(pos.y - s.y),
        color: "#000000",
      };
      redrawOverlay(overlay, [...visualPages[activeIdx].annotations, previewBox]);
    }
  };

  const onOverlayUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activeStrokeRef.current) {
      addAnnotationToActive(activeStrokeRef.current);
      activeStrokeRef.current = null;
    } else if (boxStartRef.current) {
      const pos = getNormPos(e);
      const s = boxStartRef.current;
      if (Math.abs(pos.x - s.x) > 0.005 && Math.abs(pos.y - s.y) > 0.005) {
        addAnnotationToActive({
          kind: "redact",
          x: Math.min(s.x, pos.x),
          y: Math.min(s.y, pos.y),
          w: Math.abs(pos.x - s.x),
          h: Math.abs(pos.y - s.y),
          color: "#000000",
        });
      }
      boxStartRef.current = null;
    }
  };

  const finishPdf = async (bytes: Uint8Array, filename: string) => {
    const blob = new Blob([bytes as unknown as BlobPart], { type: "application/pdf" });
    await addTrayFile(blob, filename, tool.slug);
    downloadBlob(blob, filename);
    notify(`Exported ${filename} (${formatBytes(blob.size)})`);
  };

  const saveVisualEditedPdf = async () => {
    if (!sourceBytes || !visualPages.length) return;
    setBusy(true);
    try {
      const src = await PDFDocument.load(sourceBytes, { ignoreEncryption: true });
      const out = await PDFDocument.create();
      const font = await out.embedFont(StandardFonts.HelveticaBold);

      for (const vp of visualPages) {
        const [copied] = await out.copyPages(src, [vp.origIndex]);
        if (vp.rotation) {
          copied.setRotation(degrees((copied.getRotation().angle + vp.rotation) % 360));
        }
        const pw = copied.getWidth();
        const ph = copied.getHeight();

        for (const ann of vp.annotations) {
          if (ann.kind === "text") {
            const [r, g, b] = hexToRgb01(ann.color);
            copied.drawText(ann.text, {
              x: ann.x * pw,
              y: ph - ann.y * ph,
              size: ann.size,
              font,
              color: rgb(r, g, b),
            });
          } else if (ann.kind === "redact") {
            copied.drawRectangle({
              x: ann.x * pw,
              y: ph - (ann.y + ann.h) * ph,
              width: ann.w * pw,
              height: ann.h * ph,
              color: rgb(0, 0, 0),
            });
          } else if (ann.kind === "draw" || ann.kind === "highlight") {
            const [r, g, b] = ann.kind === "highlight" ? [0.98, 0.8, 0.08] : hexToRgb01(ann.color);
            for (let i = 1; i < ann.points.length; i++) {
              const p1 = ann.points[i - 1];
              const p2 = ann.points[i];
              copied.drawLine({
                start: { x: p1.x * pw, y: ph - p1.y * ph },
                end: { x: p2.x * pw, y: ph - p2.y * ph },
                thickness: ann.kind === "highlight" ? 14 : ann.width,
                color: rgb(r, g, b),
                opacity: ann.kind === "highlight" ? 0.38 : 1,
              });
            }
          }
        }
        out.addPage(copied);
      }
      const baseName = (files[0]?.name || "edited").replace(/\.pdf$/i, "");
      await finishPdf(await out.save({ useObjectStreams: true }), `${baseName}-edited.pdf`);
    } catch (e) {
      notify(`Save failed: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  // ======================== MODE: VISUAL PDF EDITOR ========================
  if (tool.mode === "visual-editor") {
    if (!visualPages.length) {
      return (
        <div className={styles.dropCenter}>
          <div
            className={styles.dropBox}
            data-dragging={dragging}
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => { e.preventDefault(); setDragging(false); void loadFiles(e.dataTransfer.files); }}
          >
            <Upload size={28} style={{ color: "var(--accent-brand)" }} />
            <div className={styles.dropBoxTitle}>Open a PDF in Visual Editor</div>
            <div className={styles.dropBoxSub}>
              View every page live, add text, highlight lecture notes, draw signatures, redact info, reorder thumbnails &amp; save locally.
            </div>
            <div className={styles.toolbarGroup}>
              <label className="mk-btn mk-btn--primary mk-btn--lg" style={{ cursor: "pointer" }}>
                <Upload size={15} /> Choose PDF
                <input type="file" accept="application/pdf,.pdf" className="sr-only" onChange={(e) => e.target.files && void loadFiles(e.target.files)} />
              </label>
              <button type="button" className="mk-btn mk-btn--lg" onClick={createSamplePdfAndLoad}>
                <FilePlus2 size={15} /> Try Sample PDF
              </button>
            </div>
          </div>
        </div>
      );
    }

    const activePage = visualPages[activeIdx];

    return (
      <div>
        <div className={styles.toolbar}>
          <div className={styles.toolbarGroup}>
            {(
              [
                ["select", "View", MousePointer2],
                ["text", "Add Text", TypeIcon],
                ["highlight", "Highlight", Highlighter],
                ["draw", "Draw / Sign", Pen],
                ["redact", "Redact", Square],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                className={`mk-btn mk-btn--sm ${editorTool === id ? "mk-btn--primary" : ""}`}
                onClick={() => setEditorTool(id)}
              >
                <Icon size={13} /> {label}
              </button>
            ))}
            <input
              type="color"
              value={inkColor}
              onChange={(e) => setInkColor(e.target.value)}
              title="Ink / text color"
              style={{ width: 30, height: 30, border: "1px solid var(--border-default)", borderRadius: 6 }}
            />
            <button
              type="button"
              className="mk-btn mk-btn--sm"
              disabled={!activePage?.annotations.length}
              onClick={() =>
                setVisualPages((prev) =>
                  prev.map((p, i) => (i === activeIdx ? { ...p, annotations: p.annotations.slice(0, -1) } : p))
                )
              }
            >
              <Undo2 size={13} /> Undo
            </button>
          </div>

          <div className={styles.toolbarGroup}>
            <select className="mk-select" style={{ width: 92, height: 30 }} value={zoom} onChange={(e) => setZoom(Number(e.target.value))}>
              <option value={0.85}>85%</option>
              <option value={1.1}>110%</option>
              <option value={1.25}>125%</option>
              <option value={1.5}>150%</option>
            </select>
            <button type="button" className="mk-btn mk-btn--primary mk-btn--sm" disabled={busy} onClick={saveVisualEditedPdf}>
              <Download size={13} /> {busy ? "Saving..." : "Save Edited PDF"}
            </button>
          </div>
        </div>

        {editorTool === "text" && (
          <div className={styles.toolbar} style={{ background: "var(--accent-brand-soft)" }}>
            <div className={styles.toolbarGroup} style={{ width: "100%" }}>
              <span style={{ fontSize: 12.5, fontWeight: 600, color: "var(--accent-brand)" }}>Text to place (click anywhere on page):</span>
              <input className="mk-input" style={{ maxWidth: 320, height: 32 }} value={textDraft} onChange={(e) => setTextDraft(e.target.value)} />
              <input type="number" className="mk-input" style={{ width: 74, height: 32 }} min={8} max={48} value={textSize} onChange={(e) => setTextSize(Number(e.target.value) || 14)} />
            </div>
          </div>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "184px minmax(0, 1fr)", minHeight: 580 }}>
          <div style={{ borderRight: "1px solid var(--border-default)", background: "var(--bg-subtle)", padding: 10, overflowY: "auto", maxHeight: 720, display: "flex", flexDirection: "column", gap: 10 }}>
            <div className="mk-section-title">Pages ({visualPages.length})</div>
            {visualPages.map((pg, idx) => (
              <div
                key={`${pg.origIndex}-${idx}`}
                style={{
                  border: idx === activeIdx ? "2px solid var(--accent-brand)" : "1px solid var(--border-default)",
                  borderRadius: 10,
                  background: "var(--bg-elevated)",
                  padding: 6,
                  cursor: "pointer",
                }}
                onClick={() => setActiveIdx(idx)}
              >
                <img src={pg.thumbUrl} alt={`Page ${idx + 1}`} style={{ width: "100%", borderRadius: 5, transform: `rotate(${pg.rotation}deg)` }} />
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 6, fontSize: 11 }}>
                  <strong>Pg {idx + 1}</strong>
                  <div style={{ display: "flex", gap: 2 }}>
                    <button type="button" title="Move up" disabled={idx === 0} onClick={(e) => { e.stopPropagation(); setVisualPages((p) => { const n = [...p]; [n[idx - 1], n[idx]] = [n[idx], n[idx - 1]]; return n; }); setActiveIdx(idx - 1); }}><ArrowUp size={12} /></button>
                    <button type="button" title="Move down" disabled={idx === visualPages.length - 1} onClick={(e) => { e.stopPropagation(); setVisualPages((p) => { const n = [...p]; [n[idx + 1], n[idx]] = [n[idx], n[idx + 1]]; return n; }); setActiveIdx(idx + 1); }}><ArrowDown size={12} /></button>
                    <button type="button" title="Rotate 90°" onClick={(e) => { e.stopPropagation(); setVisualPages((p) => p.map((x, i) => (i === idx ? { ...x, rotation: (x.rotation + 90) % 360 } : x))); }}><RotateCw size={12} /></button>
                    <button type="button" title="Delete page" disabled={visualPages.length <= 1} onClick={(e) => { e.stopPropagation(); setVisualPages((p) => p.filter((_, i) => i !== idx)); setActiveIdx(Math.max(0, idx - 1)); }}><Trash2 size={12} /></button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div style={{ padding: 24, overflow: "auto", display: "flex", justifyContent: "center", alignItems: "flex-start", background: "var(--bg-muted)" }}>
            <div style={{ position: "relative", boxShadow: "var(--shadow-md)", borderRadius: 4, overflow: "hidden", background: "#fff" }}>
              <canvas ref={pageCanvasRef} style={{ display: "block" }} />
              <canvas
                ref={overlayCanvasRef}
                style={{
                  position: "absolute",
                  inset: 0,
                  cursor: editorTool === "select" ? "default" : "crosshair",
                  touchAction: "none",
                }}
                onPointerDown={onOverlayDown}
                onPointerMove={onOverlayMove}
                onPointerUp={onOverlayUp}
              />
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ======================== MODE: PDF TO IMAGES ========================
  if (tool.mode === "pdf-to-images") {
    if (!renderedImages.length) {
      return (
        <div className={styles.dropCenter}>
          <label className={styles.dropBox} style={{ cursor: "pointer" }}>
            <Upload size={28} style={{ color: "var(--accent-brand)" }} />
            <div className={styles.dropBoxTitle}>Drop a PDF to export every page as images</div>
            <div className={styles.dropBoxSub}>Rendered locally at crisp DPI using Mozilla pdf.js. Export individual PNG/JPG/WebP or a full ZIP.</div>
            <select className="mk-select" style={{ maxWidth: 180 }} value={imgFormat} onChange={(e) => setImgFormat(e.target.value)}>
              <option value="image/png">PNG (Lossless)</option>
              <option value="image/jpeg">JPG (Compact)</option>
              <option value="image/webp">WebP (Smallest)</option>
            </select>
            <span className="mk-btn mk-btn--primary">{busy ? "Rendering..." : "Choose PDF"}</span>
            <input type="file" accept="application/pdf,.pdf" className="sr-only" onChange={(e) => e.target.files && void loadFiles(e.target.files)} />
          </label>
        </div>
      );
    }
    const ext = imgFormat === "image/jpeg" ? "jpg" : imgFormat === "image/webp" ? "webp" : "png";
    const downloadAllZip = async () => {
      const zip = new JSZip();
      renderedImages.forEach((im) => zip.file(`page-${im.page}.${ext}`, im.blob));
      const z = await zip.generateAsync({ type: "blob" });
      await addTrayFile(z, `pdf-pages-${ext}.zip`, tool.slug);
      downloadBlob(z, `pdf-pages-${ext}.zip`);
    };
    return (
      <div className={styles.pane}>
        <div className={styles.toolbarGroup}>
          <button type="button" className="mk-btn mk-btn--primary" onClick={downloadAllZip}><Download size={14} /> Download All {renderedImages.length} Pages (ZIP)</button>
          <button type="button" className="mk-btn" onClick={() => setRenderedImages([])}>Open Another PDF</button>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(210px, 1fr))", gap: 14 }}>
          {renderedImages.map((im) => (
            <div key={im.page} className={styles.panelCard} style={{ padding: 10 }}>
              <img src={im.url} alt={`Page ${im.page}`} style={{ width: "100%", borderRadius: 6, border: "1px solid var(--border-subtle)" }} />
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: 12, fontWeight: 600 }}>Page {im.page}</span>
                <button type="button" className="mk-btn mk-btn--sm" onClick={() => downloadBlob(im.blob, `page-${im.page}.${ext}`)}>
                  <Download size={12} /> .{ext}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // ======================== MODE: PDF TO TEXT / HTML / WORD COUNT ========================
  if (tool.mode === "pdf-to-text") {
    if (!extractedPages.length) {
      return (
        <div className={styles.dropCenter}>
          <label className={styles.dropBox} style={{ cursor: "pointer" }}>
            <Upload size={28} style={{ color: "var(--accent-brand)" }} />
            <div className={styles.dropBoxTitle}>Drop a PDF to extract text &amp; count words</div>
            <div className={styles.dropBoxSub}>Parses every page locally with pdf.js — great for checking thesis word counts or copying notes.</div>
            <span className="mk-btn mk-btn--primary">{busy ? "Extracting..." : "Choose PDF"}</span>
            <input type="file" accept="application/pdf,.pdf" className="sr-only" onChange={(e) => e.target.files && void loadFiles(e.target.files)} />
          </label>
        </div>
      );
    }
    const fullText = tool.config?.asHtml
      ? extractedPages.map((t, i) => `<section data-page="${i + 1}">\n  <p>${t.replace(/</g, "&lt;")}</p>\n</section>`).join("\n\n")
      : extractedPages.map((t, i) => `--- Page ${i + 1} ---\n${t}`).join("\n\n");
    const words = extractedPages.join(" ").trim().split(/\s+/).filter(Boolean).length;
    const chars = extractedPages.join(" ").length;
    return (
      <div className={styles.pane}>
        <div className="mk-stat-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))" }}>
          <div className="mk-stat-box"><div className="mk-stat-box__label">Pages</div><div className="mk-stat-box__value">{extractedPages.length}</div></div>
          <div className="mk-stat-box"><div className="mk-stat-box__label">Total Words</div><div className="mk-stat-box__value">{words.toLocaleString()}</div></div>
          <div className="mk-stat-box"><div className="mk-stat-box__label">Characters</div><div className="mk-stat-box__value">{chars.toLocaleString()}</div></div>
          <div className="mk-stat-box"><div className="mk-stat-box__label">Reading Time</div><div className="mk-stat-box__value">{Math.max(1, Math.ceil(words / 230))} min</div></div>
        </div>
        <div className={styles.toolbarGroup}>
          <button type="button" className="mk-btn mk-btn--primary mk-btn--sm" onClick={async () => { await navigator.clipboard.writeText(fullText); notify("Copied extracted text"); }}><Copy size={13} /> Copy All</button>
          <button type="button" className="mk-btn mk-btn--sm" onClick={() => downloadText(fullText, tool.config?.asHtml ? "extracted.html" : "extracted.txt")}><Download size={13} /> Save File</button>
          <button type="button" className="mk-btn mk-btn--ghost mk-btn--sm" onClick={() => setExtractedPages([])}>Open Another PDF</button>
        </div>
        <textarea className={styles.editorArea} readOnly value={fullText} />
      </div>
    );
  }

  // ======================== MODE: TEXT / MARKDOWN TO PDF ========================
  if (tool.mode === "text-to-pdf") {
    const exportTextPdf = async () => {
      setBusy(true);
      try {
        const doc = await PDFDocument.create();
        const font = await doc.embedFont(StandardFonts.Helvetica);
        const bold = await doc.embedFont(StandardFonts.HelveticaBold);
        let page = doc.addPage([595, 842]);
        let y = 790;
        for (const raw of plainText.split("\n")) {
          const isH = raw.startsWith("#");
          const clean = raw.replace(/^#+\s*/, "");
          const size = isH ? 16 : 11;
          const usedFont = isH ? bold : font;
          const words = clean.split(/\s+/);
          let line = "";
          const emit = (txt: string) => {
            if (y < 54) { page = doc.addPage([595, 842]); y = 790; }
            page.drawText(txt, { x: 52, y, size, font: usedFont, color: rgb(0.08, 0.08, 0.1) });
            y -= size + 7;
          };
          for (const w of words) {
            if ((line + " " + w).length > 82) { emit(line.trim()); line = w; }
            else line = (line + " " + w).trim();
          }
          emit(line);
        }
        await finishPdf(await doc.save(), "mellokit-document.pdf");
      } finally {
        setBusy(false);
      }
    };
    return (
      <div className={styles.pane}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span className="mk-section-title">Text / Markdown Content</span>
          <button type="button" className="mk-btn mk-btn--primary" disabled={busy} onClick={exportTextPdf}>
            <Download size={13} /> Export PDF
          </button>
        </div>
        <textarea className={styles.editorArea} value={plainText} onChange={(e) => setPlainText(e.target.value)} />
      </div>
    );
  }

  // ======================== STANDARD PDF UTILITY MODES ========================
  const runPdfAction = async () => {
    if (!files.length) return;
    setBusy(true);
    try {
      if (tool.mode === "images-to-pdf") {
        const out = await PDFDocument.create();
        for (const f of files) {
          const img = await new Promise<HTMLImageElement>((res, rej) => {
            const u = URL.createObjectURL(f);
            const i = new Image();
            i.onload = () => { URL.revokeObjectURL(u); res(i); };
            i.onerror = rej;
            i.src = u;
          });
          const c = document.createElement("canvas");
          c.width = img.naturalWidth; c.height = img.naturalHeight;
          c.getContext("2d")!.drawImage(img, 0, 0);
          const pngBytes = await new Promise<ArrayBuffer>((res) => c.toBlob((b) => void b!.arrayBuffer().then(res), "image/png"));
          const embedded = await out.embedPng(pngBytes);
          const page = out.addPage([embedded.width, embedded.height]);
          page.drawImage(embedded, { x: 0, y: 0, width: embedded.width, height: embedded.height });
        }
        await finishPdf(await out.save(), "mellokit-images.pdf");
        return;
      }

      if (tool.mode === "merge" || tool.mode === "interleave") {
        const out = await PDFDocument.create();
        const docs = await Promise.all(files.map(async (f) => PDFDocument.load(await f.arrayBuffer(), { ignoreEncryption: true })));
        if (tool.mode === "interleave" && docs.length >= 2) {
          const maxP = Math.max(docs[0].getPageCount(), docs[1].getPageCount());
          for (let i = 0; i < maxP; i++) {
            if (i < docs[0].getPageCount()) { const [p] = await out.copyPages(docs[0], [i]); out.addPage(p); }
            if (i < docs[1].getPageCount()) { const [p] = await out.copyPages(docs[1], [i]); out.addPage(p); }
          }
        } else {
          for (const d of docs) (await out.copyPages(d, d.getPageIndices())).forEach((p) => out.addPage(p));
        }
        await finishPdf(await out.save(), "mellokit-merged.pdf");
        return;
      }

      const src = await PDFDocument.load(await files[0].arrayBuffer(), { ignoreEncryption: true });
      const total = src.getPageCount();
      const baseName = files[0].name.replace(/\.pdf$/i, "");

      if (tool.mode === "burst-zip") {
        const zip = new JSZip();
        for (let i = 0; i < total; i++) {
          const single = await PDFDocument.create();
          const [p] = await single.copyPages(src, [i]);
          single.addPage(p);
          zip.file(`${baseName}-page-${i + 1}.pdf`, await single.save());
        }
        const z = await zip.generateAsync({ type: "blob" });
        await addTrayFile(z, `${baseName}-pages.zip`, tool.slug);
        downloadBlob(z, `${baseName}-pages.zip`);
        notify(`Split ${total} pages into ZIP`);
        return;
      }

      if (tool.mode === "nup") {
        const nup = Number(tool.config?.nup ?? 2);
        const out = await PDFDocument.create();
        const cols = nup === 4 ? 2 : 1;
        const rows = 2;
        const sheetW = 595, sheetH = 842;
        const embeddedPages = await out.embedPages(src.getPages());
        for (let i = 0; i < embeddedPages.length; i += nup) {
          const sheet = out.addPage([sheetW, sheetH]);
          const cellW = (sheetW - 48) / cols;
          const cellH = (sheetH - 48) / rows;
          for (let j = 0; j < nup && i + j < embeddedPages.length; j++) {
            const ep = embeddedPages[i + j];
            const scale = Math.min((cellW - 12) / ep.width, (cellH - 12) / ep.height);
            const col = j % cols;
            const row = Math.floor(j / cols);
            const x = 24 + col * cellW + (cellW - ep.width * scale) / 2;
            const y = sheetH - 24 - (row + 1) * cellH + (cellH - ep.height * scale) / 2;
            sheet.drawPage(ep, { x, y, width: ep.width * scale, height: ep.height * scale });
          }
        }
        await finishPdf(await out.save(), `${baseName}-${nup}up-handout.pdf`);
        return;
      }

      if (tool.mode === "rotate") {
        src.getPages().forEach((p) => p.setRotation(degrees((p.getRotation().angle + angle) % 360)));
      } else if (tool.mode === "reverse") {
        const out = await PDFDocument.create();
        (await out.copyPages(src, [...src.getPageIndices()].reverse())).forEach((p) => out.addPage(p));
        await finishPdf(await out.save(), `${baseName}-reversed.pdf`);
        return;
      } else if (tool.mode === "odd-even") {
        const wantOdd = tool.config?.parity !== "even";
        const indices = src.getPageIndices().filter((i) => (wantOdd ? i % 2 === 0 : i % 2 === 1));
        const out = await PDFDocument.create();
        (await out.copyPages(src, indices)).forEach((p) => out.addPage(p));
        await finishPdf(await out.save(), `${baseName}-${wantOdd ? "odd" : "even"}.pdf`);
        return;
      } else if (tool.mode === "extract-pages" || tool.mode === "split") {
        const indices = parsePageList(rangeSpec, total);
        const out = await PDFDocument.create();
        (await out.copyPages(src, indices.length ? indices : [0])).forEach((p) => out.addPage(p));
        await finishPdf(await out.save(), `${baseName}-extracted.pdf`);
        return;
      } else if (tool.mode === "delete-pages") {
        const toDel = new Set(parsePageList(rangeSpec, total));
        const keep = src.getPageIndices().filter((i) => !toDel.has(i));
        const out = await PDFDocument.create();
        (await out.copyPages(src, keep.length ? keep : [0])).forEach((p) => out.addPage(p));
        await finishPdf(await out.save(), `${baseName}-trimmed.pdf`);
        return;
      } else if (tool.mode === "duplicate") {
        const out = await PDFDocument.create();
        (await out.copyPages(src, src.getPageIndices().flatMap((i) => [i, i]))).forEach((p) => out.addPage(p));
        await finishPdf(await out.save(), `${baseName}-duplicated.pdf`);
        return;
      } else if (tool.mode === "page-numbers" || tool.mode === "header-footer" || tool.mode === "bates") {
        const font = await src.embedFont(StandardFonts.Helvetica);
        src.getPages().forEach((p, i) => {
          const label =
            tool.mode === "bates"
              ? `${batesPrefix}${String(i + 1).padStart(4, "0")}`
              : tool.mode === "page-numbers"
              ? `${i + 1} / ${total}`
              : `${headerText} — ${i + 1}`;
          p.drawText(label, { x: p.getWidth() / 2 - label.length * 3, y: 20, size: 10, font, color: rgb(0.35, 0.35, 0.4) });
        });
      } else if (tool.mode === "watermark") {
        const font = await src.embedFont(StandardFonts.HelveticaBold);
        src.getPages().forEach((p) => {
          p.drawText(watermarkText || "MELLOKIT", {
            x: p.getWidth() * 0.2, y: p.getHeight() * 0.45, size: 46, font,
            rotate: degrees(35), color: rgb(0.55, 0.55, 0.6), opacity: 0.28,
          });
        });
      } else if (tool.mode === "strip-metadata") {
        src.setTitle(""); src.setAuthor(""); src.setSubject(""); src.setKeywords([]); src.setProducer(""); src.setCreator("");
      } else if (tool.mode === "metadata") {
        src.setTitle(metaTitle); src.setAuthor(metaAuthor);
      } else if (tool.mode === "blank-page") {
        src.addPage([595, 842]);
      } else if (tool.mode === "resize") {
        const dims: [number, number] = tool.config?.size === "Letter" ? [612, 792] : [595, 842];
        src.getPages().forEach((p) => p.setSize(dims[0], dims[1]));
      } else if (tool.mode === "margins") {
        src.getPages().forEach((p) => p.setSize(p.getWidth() + 72, p.getHeight() + 72));
      } else if (tool.mode === "crop") {
        src.getPages().forEach((p) => p.setCropBox(24, 24, Math.max(100, p.getWidth() - 48), Math.max(100, p.getHeight() - 48)));
      } else if (tool.mode === "cover-page") {
        const font = await src.embedFont(StandardFonts.HelveticaBold);
        const subFont = await src.embedFont(StandardFonts.Helvetica);
        const cover = src.insertPage(0, [595, 842]);
        cover.drawText(coverTitle, { x: 64, y: 520, size: 28, font, color: rgb(0.06, 0.06, 0.08) });
        cover.drawText(coverSub, { x: 64, y: 484, size: 14, font: subFont, color: rgb(0.4, 0.4, 0.45) });
      } else if (tool.mode === "sign" && sigRef.current) {
        const pngBytes = await new Promise<ArrayBuffer>((res) => sigRef.current!.toBlob((b) => void b!.arrayBuffer().then(res), "image/png"));
        const sigImg = await src.embedPng(pngBytes);
        const lastPage = src.getPage(total - 1);
        lastPage.drawImage(sigImg, { x: lastPage.getWidth() - 210, y: 48, width: 160, height: 64 });
      }

      const outBytes = await src.save({ useObjectStreams: true });
      await finishPdf(outBytes, `${baseName}-${tool.slug}.pdf`);
    } catch (e) {
      notify(`PDF error: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  if (!files.length) {
    return (
      <div className={styles.dropCenter}>
        <label
          className={styles.dropBox}
          data-dragging={dragging}
          style={{ cursor: "pointer" }}
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => { e.preventDefault(); setDragging(false); void loadFiles(e.dataTransfer.files); }}
        >
          <Upload size={26} style={{ color: "var(--accent-brand)" }} />
          <div className={styles.dropBoxTitle}>
            Drop {tool.mode === "images-to-pdf" ? "images (PNG / JPG / WebP)" : "PDF file(s)"} here
          </div>
          <div className={styles.dropBoxSub}>
            Processed 100% locally in browser memory. Your documents never leave your device.
          </div>
          <span className="mk-btn mk-btn--primary">Choose File(s)</span>
          <input
            type="file"
            accept={tool.mode === "images-to-pdf" ? "image/*" : "application/pdf,.pdf"}
            multiple
            className="sr-only"
            onChange={(e) => e.target.files && void loadFiles(e.target.files)}
          />
        </label>
      </div>
    );
  }

  return (
    <div className={styles.splitLayout}>
      <div className={styles.pane}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span className="mk-section-title">Loaded Files ({files.length}) · {pageCounts.reduce((a, b) => a + b, 0)} total pages</span>
          <label className="mk-btn mk-btn--sm" style={{ cursor: "pointer" }}>
            <Upload size={12} /> Add More
            <input type="file" accept={tool.mode === "images-to-pdf" ? "image/*" : "application/pdf,.pdf"} multiple className="sr-only" onChange={(e) => e.target.files && void loadFiles(e.target.files)} />
          </label>
        </div>

        <div className={styles.fieldStack}>
          {files.map((f, idx) => (
            <div key={`${f.name}-${idx}`} className={styles.listCard}>
              <div>
                <strong>{f.name}</strong>
                <div style={{ fontSize: 12, color: "var(--fg-tertiary)" }}>
                  {formatBytes(f.size)} · {pageCounts[idx] ?? 1} page(s)
                </div>
              </div>
              <button type="button" className="mk-btn mk-btn--ghost mk-btn--icon" onClick={() => { setFiles((p) => p.filter((_, i) => i !== idx)); setPageCounts((p) => p.filter((_, i) => i !== idx)); }}>
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>

        {tool.mode === "sign" && (
          <div className={styles.panelCard}>
            <div className="mk-section-title">Draw Your Signature (stamped on last page)</div>
            <canvas
              ref={sigRef}
              width={480}
              height={160}
              style={{ border: "1px solid var(--border-default)", borderRadius: 8, background: "#ffffff", cursor: "crosshair", width: "100%" }}
              onPointerDown={(e) => {
                drawingSigRef.current = true;
                const ctx = sigRef.current!.getContext("2d")!;
                const rect = sigRef.current!.getBoundingClientRect();
                ctx.strokeStyle = "#0a0a0a"; ctx.lineWidth = 2.5; ctx.lineCap = "round";
                ctx.beginPath();
                ctx.moveTo(((e.clientX - rect.left) * 480) / rect.width, ((e.clientY - rect.top) * 160) / rect.height);
              }}
              onPointerMove={(e) => {
                if (!drawingSigRef.current) return;
                const ctx = sigRef.current!.getContext("2d")!;
                const rect = sigRef.current!.getBoundingClientRect();
                ctx.lineTo(((e.clientX - rect.left) * 480) / rect.width, ((e.clientY - rect.top) * 160) / rect.height);
                ctx.stroke();
              }}
              onPointerUp={() => { drawingSigRef.current = false; }}
            />
          </div>
        )}

        {Object.keys(metaInfo).length > 0 && (
          <div className={styles.panelCard}>
            <div className="mk-section-title">Document Properties</div>
            {Object.entries(metaInfo).map(([k, v]) => (
              <div key={k} style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5 }}>
                <span style={{ color: "var(--fg-tertiary)" }}>{k}</span>
                <span style={{ fontFamily: "var(--font-mono)" }}>{v}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <aside className={styles.inspector}>
        <div className="mk-section-title">Options</div>
        {tool.mode === "rotate" && (
          <div>
            <label className="mk-label">Rotation Angle</label>
            <select className="mk-select" value={angle} onChange={(e) => setAngle(Number(e.target.value))}>
              <option value={90}>90° Clockwise</option>
              <option value={180}>180° Flip</option>
              <option value={270}>270° Counter-Clockwise</option>
            </select>
          </div>
        )}
        {(tool.mode === "extract-pages" || tool.mode === "delete-pages" || tool.mode === "split") && (
          <div><label className="mk-label">Page Range (e.g. 1-3, 5)</label><input className="mk-input" value={rangeSpec} onChange={(e) => setRangeSpec(e.target.value)} /></div>
        )}
        {tool.mode === "watermark" && (
          <div><label className="mk-label">Watermark Text</label><input className="mk-input" value={watermarkText} onChange={(e) => setWatermarkText(e.target.value)} /></div>
        )}
        {tool.mode === "header-footer" && (
          <div><label className="mk-label">Footer / Date Stamp</label><input className="mk-input" value={headerText} onChange={(e) => setHeaderText(e.target.value)} /></div>
        )}
        {tool.mode === "bates" && (
          <div><label className="mk-label">Bates Prefix</label><input className="mk-input" value={batesPrefix} onChange={(e) => setBatesPrefix(e.target.value)} /></div>
        )}
        {tool.mode === "metadata" && (
          <>
            <div><label className="mk-label">Title</label><input className="mk-input" value={metaTitle} onChange={(e) => setMetaTitle(e.target.value)} /></div>
            <div><label className="mk-label">Author</label><input className="mk-input" value={metaAuthor} onChange={(e) => setMetaAuthor(e.target.value)} /></div>
          </>
        )}
        {tool.mode === "cover-page" && (
          <>
            <div><label className="mk-label">Cover Title</label><input className="mk-input" value={coverTitle} onChange={(e) => setCoverTitle(e.target.value)} /></div>
            <div><label className="mk-label">Subtitle / Author</label><input className="mk-input" value={coverSub} onChange={(e) => setCoverSub(e.target.value)} /></div>
          </>
        )}
        <button type="button" className="mk-btn mk-btn--primary" disabled={busy} onClick={runPdfAction}>
          <Download size={14} /> {busy ? "Processing..." : `Run ${tool.name}`}
        </button>
      </aside>
    </div>
  );
}
