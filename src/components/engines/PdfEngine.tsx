"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { PDFDocument, StandardFonts, degrees, rgb } from "pdf-lib";
import JSZip from "jszip";
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Eraser,
  FilePlus2,
  Highlighter,
  Image as ImageIcon,
  Minus,
  MousePointer2,
  MoveRight,
  Pen,
  PenTool,
  Plus,
  Redo2,
  RotateCw,
  Square,
  Trash2,
  Type as TypeIcon,
  Undo2,
  Upload,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { ToolDefinition } from "@/types/tool";
import { useMellokit } from "@/context/MellokitContext";
import { downloadBlob, downloadText, formatBytes } from "@/lib/storage";
import styles from "./EngineWorkspace.module.scss";
import ed from "./PdfEditorWorkspace.module.scss";
import { VisualPdfEditor } from "./VisualPdfEditor";

type EditorTool =
  | "edit-text"
  | "select"
  | "highlight"
  | "draw"
  | "rect"
  | "arrow"
  | "check"
  | "redact"
  | "signature";

interface ExtractedTextLine {
  id: string;
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
  baselineY: number;
  fontSizePt: number;
  isBold: boolean;
}

interface BaseAnn {
  id: string;
  opacity?: number;
}

interface TextAnn extends BaseAnn {
  kind: "text";
  x: number;
  y: number; // normalized baseline Y (0..1)
  text: string;
  size: number; // PDF points
  color: string;
  whiteout?: boolean;
  fontWeight?: "normal" | "bold";
  sourceLineId?: string;
  replaceRect?: { x: number; y: number; w: number; h: number };
}

interface BoxAnn extends BaseAnn {
  kind: "redact" | "rect" | "highlight-rect";
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  lineWidth?: number;
}

interface ArrowAnn extends BaseAnn {
  kind: "arrow";
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  width: number;
}

interface StampAnn extends BaseAnn {
  kind: "check" | "image";
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  dataUrl?: string;
}

interface StrokeAnn extends BaseAnn {
  kind: "draw" | "highlight";
  color: string;
  width: number;
  points: { x: number; y: number }[];
}

type PageAnnotation = TextAnn | BoxAnn | ArrowAnn | StampAnn | StrokeAnn;

interface VisualPageState {
  origIndex: number; // -1 means newly inserted blank page
  rotation: number;
  thumbUrl: string;
  pageWidthPt: number;
  pageHeightPt: number;
  annotations: PageAnnotation[];
}

const TOOL_HINTS: Record<EditorTool, string> = {
  "edit-text": "Click ANY existing text on the PDF to edit or erase it directly — or click blank space to add new text.",
  select: "Click any edit to select it, drag to move, double-click text to re-edit, or press Delete to remove.",
  highlight: "Click and drag across lines to highlight important passages.",
  draw: "Draw freehand notes, circles, or underlines directly on the page.",
  rect: "Click and drag to draw a crisp callout border box.",
  arrow: "Click and drag to draw a directional pointer arrow.",
  check: "Click anywhere on a form or checklist to stamp a checkmark.",
  redact: "Click and drag to permanently cover sensitive text with a solid black bar.",
  signature: "Draw your signature in the right panel, then click the page to stamp it.",
};

const QUICK_COLORS = ["#1c1917", "#4f46e5", "#dc2626", "#059669", "#d97706", "#2563eb"];

function uid() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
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

// Extract clickable, grouped text lines from a PDF page for direct click-to-edit
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function extractEditableTextLines(pdfjs: any, page: any, extraRotation: number, pageKey: string): Promise<ExtractedTextLine[]> {
  const vp = page.getViewport({ scale: 1, rotation: (page.rotate + extraRotation) % 360 });
  const content = await page.getTextContent();
  const stylesMap = content.styles || {};

  interface RawChunk {
    str: string;
    xPx: number;
    rightPx: number;
    baselinePx: number;
    topPx: number;
    heightPx: number;
    fontSizePt: number;
    isBold: boolean;
  }

  const chunks: RawChunk[] = [];
  for (const raw of content.items) {
    if (!raw || typeof raw.str !== "string" || !raw.str.trim()) continue;
    const tx = pdfjs.Util.transform(vp.transform, raw.transform);
    const fontH = Math.max(6, Math.hypot(tx[2], tx[3]) || Math.hypot(tx[0], tx[1]) || 10);
    const xPx = tx[4];
    const baselinePx = tx[5];
    const wPx = Math.max(raw.width || 0, raw.str.length * fontH * 0.42);
    const styleFamily = String(stylesMap[raw.fontName]?.fontFamily || "");
    const isBold = /bold|black|heavy|demi|semi|medi|bd$/i.test(`${raw.fontName || ""} ${styleFamily}`);
    chunks.push({
      str: raw.str,
      xPx,
      rightPx: xPx + wPx,
      baselinePx,
      topPx: baselinePx - fontH * 0.88,
      heightPx: fontH * 1.18,
      fontSizePt: Math.max(7, Math.min(48, Math.round(fontH * 10) / 10)),
      isBold,
    });
  }

  // Sort top-to-bottom, then left-to-right
  chunks.sort((a, b) => {
    if (Math.abs(a.baselinePx - b.baselinePx) > Math.min(a.fontSizePt, b.fontSizePt) * 0.45) {
      return a.baselinePx - b.baselinePx;
    }
    return a.xPx - b.xPx;
  });

  // Merge adjacent runs on the same baseline into natural editable lines
  const merged: RawChunk[] = [];
  for (const ch of chunks) {
    const prev = merged[merged.length - 1];
    const sameBaseline = prev && Math.abs(prev.baselinePx - ch.baselinePx) <= Math.max(prev.fontSizePt, ch.fontSizePt) * 0.45;
    const gap = prev ? ch.xPx - prev.rightPx : Infinity;
    const closeHoriz = prev && gap > -ch.fontSizePt * 1.5 && gap <= Math.max(prev.fontSizePt, ch.fontSizePt) * 2.4;
    if (prev && sameBaseline && closeHoriz) {
      const needsSpace = gap > prev.fontSizePt * 0.16 && !prev.str.endsWith(" ") && !ch.str.startsWith(" ");
      prev.str = prev.str + (needsSpace ? " " : "") + ch.str;
      prev.rightPx = Math.max(prev.rightPx, ch.rightPx);
      prev.topPx = Math.min(prev.topPx, ch.topPx);
      prev.heightPx = Math.max(prev.heightPx, ch.heightPx);
      prev.fontSizePt = Math.max(prev.fontSizePt, ch.fontSizePt);
    } else {
      merged.push({ ...ch });
    }
  }

  return merged.map((m, idx) => ({
    id: `${pageKey}-line-${idx}`,
    text: m.str.trim(),
    x: Math.max(0, m.xPx / vp.width),
    y: Math.max(0, m.topPx / vp.height),
    w: Math.min(1, Math.max(0.02, (m.rightPx - m.xPx) / vp.width)),
    h: Math.min(1, Math.max(0.012, m.heightPx / vp.height)),
    baselineY: Math.max(0, Math.min(1, m.baselinePx / vp.height)),
    fontSizePt: m.fontSizePt,
    isBold: m.isBold,
  }));
}

function hexToRgb01(hex: string): [number, number, number] {
  const c = hex.replace("#", "");
  const full = c.length === 3 ? c.split("").map((x) => x + x).join("") : c.padEnd(6, "0");
  const n = parseInt(full.slice(0, 6), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function hitTestAnnotation(ann: PageAnnotation, x: number, y: number): boolean {
  if (ann.kind === "text") {
    const estW = Math.max(0.12, ann.text.length * 0.011);
    return x >= ann.x - 0.02 && x <= ann.x + estW && y >= ann.y - 0.035 && y <= ann.y + 0.02;
  }
  if (ann.kind === "redact" || ann.kind === "rect" || ann.kind === "highlight-rect" || ann.kind === "check" || ann.kind === "image") {
    return x >= ann.x && x <= ann.x + ann.w && y >= ann.y && y <= ann.y + ann.h;
  }
  if (ann.kind === "arrow") {
    const minX = Math.min(ann.x1, ann.x2) - 0.02;
    const maxX = Math.max(ann.x1, ann.x2) + 0.02;
    const minY = Math.min(ann.y1, ann.y2) - 0.02;
    const maxY = Math.max(ann.y1, ann.y2) + 0.02;
    return x >= minX && x <= maxX && y >= minY && y <= maxY;
  }
  if (ann.kind === "draw" || ann.kind === "highlight") {
    return ann.points.some((p) => Math.hypot(p.x - x, p.y - y) < 0.025);
  }
  return false;
}

function moveAnnotation(ann: PageAnnotation, dx: number, dy: number): PageAnnotation {
  switch (ann.kind) {
    case "text":
    case "redact":
    case "rect":
    case "highlight-rect":
    case "check":
    case "image":
      return { ...ann, x: ann.x + dx, y: ann.y + dy };
    case "arrow":
      return { ...ann, x1: ann.x1 + dx, y1: ann.y1 + dy, x2: ann.x2 + dx, y2: ann.y2 + dy };
    case "draw":
    case "highlight":
      return { ...ann, points: ann.points.map((p) => ({ x: p.x + dx, y: p.y + dy })) };
  }
}

export function PdfEngine({ tool }: { tool: ToolDefinition }) {
  if (tool.mode === "visual-editor") {
    return <VisualPdfEditor tool={tool} />;
  }
  return <PdfUtilityEngine tool={tool} />;
}

function PdfUtilityEngine({ tool }: { tool: ToolDefinition }) {
  const { notify, addTrayFile, consumePendingFile, setStatusText } = useMellokit();
  const [files, setFiles] = useState<File[]>([]);
  const [pageCounts, setPageCounts] = useState<number[]>([]);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);

  // Visual Editor state
  const [sourceBytes, setSourceBytes] = useState<Uint8Array | null>(null);
  const [visualPages, setVisualPages] = useState<VisualPageState[]>([]);
  const [redoStack, setRedoStack] = useState<PageAnnotation[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const [editorTool, setEditorTool] = useState<EditorTool>(() => {
    const init = tool.config?.initialTool as string | undefined;
    if (init === "highlight" || init === "redact" || init === "select") return init;
    return "edit-text";
  });
  const [selectedAnnId, setSelectedAnnId] = useState<string | null>(null);
  const [inkColor, setInkColor] = useState("#1c1917");
  const [strokeWidth, setStrokeWidth] = useState(2.6);
  const [textSize, setTextSize] = useState(12);
  const [zoom, setZoom] = useState(1.15);
  const [pageTextLines, setPageTextLines] = useState<ExtractedTextLine[]>([]);

  // Inline floating text editor (works for both direct-clicking existing PDF text & adding new text)
  const [inlineBox, setInlineBox] = useState<{
    x: number;
    y: number; // baseline Y (0..1)
    topY: number; // top Y for positioning input box (0..1)
    minW: number; // normalized min width (0..1)
    text: string;
    size: number;
    bold: boolean;
    color: string;
    sourceLineId?: string;
    editingAnnId?: string;
    replaceRect?: { x: number; y: number; w: number; h: number };
  } | null>(null);

  // Saved drawn signature DataURL for 1-click stamping
  const [sigDataUrl, setSigDataUrl] = useState<string>("");
  const inlineInputRef = useRef<HTMLInputElement>(null);
  const pageCanvasRef = useRef<HTMLCanvasElement>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement>(null);
  const imgCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const activeStrokeRef = useRef<StrokeAnn | null>(null);
  const boxStartRef = useRef<{ x: number; y: number } | null>(null);
  const dragMoveRef = useRef<{ id: string; lastX: number; lastY: number } | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const pdfJsDocRef = useRef<any>(null);

  // PDF to Images & PDF to Text states
  const [renderedImages, setRenderedImages] = useState<{ page: number; url: string; blob: Blob }[]>([]);
  const [imgFormat, setImgFormat] = useState((tool.config?.imgFormat as string) || "image/png");
  const [extractedPages, setExtractedPages] = useState<string[]>([]);

  // Standard PDF utility options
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
          texts.push(content.items.map((it: any) => it.str || "").join(" "));
        }
        setExtractedPages(texts);
        setStatusText(`Extracted text from ${doc.numPages} page(s) in ${name}`);
        return;
      }

      if (tool.mode === "pdf-to-images") {
        const imgs: { page: number; url: string; blob: Blob }[] = [];
        const limit = Math.min(doc.numPages, 40);
        for (let i = 1; i <= limit; i++) {
          const page = await doc.getPage(i);
          const vp = page.getViewport({ scale: 1.6 });
          const c = document.createElement("canvas");
          c.width = vp.width;
          c.height = vp.height;
          await page.render({ canvas: c, canvasContext: c.getContext("2d")!, viewport: vp }).promise;
          const blob = await new Promise<Blob>((res) => c.toBlob((b) => res(b!), imgFormat, 0.92));
          imgs.push({ page: i, url: URL.createObjectURL(blob), blob });
        }
        setRenderedImages(imgs);
        setStatusText(`Rendered ${imgs.length} page(s) as images locally`);
        return;
      }

      const thumbs: VisualPageState[] = [];
      const maxThumbs = Math.min(doc.numPages, 50);
      for (let i = 1; i <= maxThumbs; i++) {
        const page = await doc.getPage(i);
        const vp1 = page.getViewport({ scale: 1 });
        const vp = page.getViewport({ scale: 0.28 });
        const c = document.createElement("canvas");
        c.width = vp.width;
        c.height = vp.height;
        await page.render({ canvas: c, canvasContext: c.getContext("2d")!, viewport: vp }).promise;
        thumbs.push({
          origIndex: i - 1,
          rotation: 0,
          thumbUrl: c.toDataURL("image/jpeg", 0.78),
          pageWidthPt: vp1.width,
          pageHeightPt: vp1.height,
          annotations: [],
        });
      }
      setVisualPages(thumbs);
      setActiveIdx(0);
      setSelectedAnnId(null);
      setRedoStack([]);
      setStatusText(`Opened ${name} (${doc.numPages} pages) · 100% Local PDF Editor`);
    } catch (e) {
      notify(`Could not open PDF: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const createSamplePdfAndLoad = async () => {
    const doc = await PDFDocument.create();
    const bold = await doc.embedFont(StandardFonts.HelveticaBold);
    const font = await doc.embedFont(StandardFonts.Helvetica);

    const p1 = doc.addPage([595, 842]);
    p1.drawText("MELLOKIT PDF EDITOR — INTERACTIVE SAMPLE", { x: 48, y: 765, size: 16, font: bold, color: rgb(0.31, 0.27, 0.9) });
    p1.drawText("Click directly on ANY line of text below to edit or erase it:", { x: 48, y: 728, size: 12, font: bold, color: rgb(0.12, 0.12, 0.14) });
    p1.drawText("Full-Stack Developer — Click this line to replace the title directly.", { x: 48, y: 700, size: 11.5, font, color: rgb(0.2, 0.2, 0.24) });
    p1.drawText("Hover any text on your PDF to see clickable blue edit boxes.", { x: 48, y: 676, size: 11.5, font, color: rgb(0.2, 0.2, 0.24) });
    p1.drawText("You can also highlight, draw, redact, stamp signatures, or reorder pages.", { x: 48, y: 652, size: 11.5, font, color: rgb(0.2, 0.2, 0.24) });
    p1.drawRectangle({ x: 48, y: 470, width: 499, height: 120, borderColor: rgb(0.84, 0.82, 0.78), borderWidth: 1.5, color: rgb(0.99, 0.98, 0.96) });
    p1.drawText("Applicant Name:  Alex Rivera (click here to change name)", { x: 66, y: 552, size: 12, font, color: rgb(0.15, 0.15, 0.18) });
    p1.drawText("Checklist:   [  ] Reviewed   [  ] Approved   [  ] Submitted", { x: 66, y: 520, size: 12, font, color: rgb(0.3, 0.3, 0.35) });
    p1.drawText("Signature:   _________________________________", { x: 66, y: 488, size: 12, font, color: rgb(0.3, 0.3, 0.35) });

    const p2 = doc.addPage([595, 842]);
    p2.drawText("PAGE 2 — ORGANIZE, ROTATE OR DELETE PAGES", { x: 48, y: 765, size: 15, font: bold, color: rgb(0.12, 0.12, 0.15) });
    p2.drawText("Use the thumbnail rail on the left to reorder, rotate, add blank pages, or remove pages.", { x: 48, y: 725, size: 12, font, color: rgb(0.3, 0.3, 0.35) });

    const bytes = await doc.save();
    const f = new File([bytes as unknown as BlobPart], "sample-document.pdf", { type: "application/pdf" });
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

  const redrawOverlay = useCallback(
    (canvas: HTMLCanvasElement, anns: PageAnnotation[], selectedId: string | null, pageWidthPt = 595) => {
      const ctx = canvas.getContext("2d")!;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const ptScale = canvas.width / Math.max(1, pageWidthPt);

      for (const a of anns) {
        const isSel = a.id === selectedId;
        if (a.kind === "text") {
          ctx.save();
          const pxSize = Math.max(7, a.size * ptScale);
          ctx.font = `${a.fontWeight === "bold" ? "700" : "400"} ${pxSize}px Helvetica, Arial, sans-serif`;
          const tw = ctx.measureText(a.text).width;
          const th = pxSize * 1.2;
          const px = a.x * canvas.width;
          const py = a.y * canvas.height;
          if (a.replaceRect) {
            const padX = Math.max(3, 2 * ptScale);
            const padY = Math.max(2, 1.5 * ptScale);
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(
              a.replaceRect.x * canvas.width - padX,
              a.replaceRect.y * canvas.height - padY,
              a.replaceRect.w * canvas.width + padX * 2,
              a.replaceRect.h * canvas.height + padY * 2
            );
          } else if (a.whiteout) {
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(px - 4, py - th + 4, Math.max(tw + 10, 40), th + 4);
          }
          if (a.text) {
            ctx.fillStyle = a.color;
            ctx.fillText(a.text, px, py);
          }
          if (isSel) {
            ctx.strokeStyle = "#4f46e5";
            ctx.lineWidth = 1.5;
            ctx.setLineDash([4, 3]);
            const boxX = a.replaceRect ? a.replaceRect.x * canvas.width - 2 : px - 4;
            const boxY = a.replaceRect ? a.replaceRect.y * canvas.height - 2 : py - th + 2;
            const boxW = Math.max(tw + 8, a.replaceRect ? a.replaceRect.w * canvas.width + 4 : 36);
            const boxH = a.replaceRect ? a.replaceRect.h * canvas.height + 4 : th + 4;
            ctx.strokeRect(boxX, boxY, boxW, boxH);
          }
          ctx.restore();
        } else if (a.kind === "redact") {
          ctx.fillStyle = "#0a0a0a";
          ctx.fillRect(a.x * canvas.width, a.y * canvas.height, a.w * canvas.width, a.h * canvas.height);
          if (isSel) {
            ctx.strokeStyle = "#4f46e5";
            ctx.lineWidth = 2;
            ctx.strokeRect(a.x * canvas.width - 2, a.y * canvas.height - 2, a.w * canvas.width + 4, a.h * canvas.height + 4);
          }
        } else if (a.kind === "rect") {
          ctx.save();
          ctx.strokeStyle = a.color;
          ctx.lineWidth = (a.lineWidth || 2.5) * zoom;
          ctx.strokeRect(a.x * canvas.width, a.y * canvas.height, a.w * canvas.width, a.h * canvas.height);
          ctx.restore();
        } else if (a.kind === "arrow") {
          const x1 = a.x1 * canvas.width, y1 = a.y1 * canvas.height;
          const x2 = a.x2 * canvas.width, y2 = a.y2 * canvas.height;
          const ang = Math.atan2(y2 - y1, x2 - x1);
          const head = 12 * zoom;
          ctx.save();
          ctx.strokeStyle = a.color;
          ctx.fillStyle = a.color;
          ctx.lineWidth = a.width * zoom;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(x2, y2);
          ctx.lineTo(x2 - head * Math.cos(ang - Math.PI / 6), y2 - head * Math.sin(ang - Math.PI / 6));
          ctx.lineTo(x2 - head * Math.cos(ang + Math.PI / 6), y2 - head * Math.sin(ang + Math.PI / 6));
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        } else if (a.kind === "check") {
          const x = a.x * canvas.width, y = a.y * canvas.height, w = a.w * canvas.width, h = a.h * canvas.height;
          ctx.save();
          ctx.strokeStyle = a.color;
          ctx.lineWidth = 3 * zoom;
          ctx.lineCap = "round";
          ctx.lineJoin = "round";
          ctx.beginPath();
          ctx.moveTo(x + w * 0.15, y + h * 0.55);
          ctx.lineTo(x + w * 0.42, y + h * 0.85);
          ctx.lineTo(x + w * 0.88, y + h * 0.18);
          ctx.stroke();
          if (isSel) {
            ctx.strokeStyle = "#4f46e5";
            ctx.lineWidth = 1.5;
            ctx.setLineDash([3, 3]);
            ctx.strokeRect(x - 2, y - 2, w + 4, h + 4);
          }
          ctx.restore();
        } else if (a.kind === "image" && a.dataUrl) {
          const drawImg = (im: HTMLImageElement) => {
            ctx.drawImage(im, a.x * canvas.width, a.y * canvas.height, a.w * canvas.width, a.h * canvas.height);
            if (isSel) {
              ctx.save();
              ctx.strokeStyle = "#4f46e5";
              ctx.lineWidth = 1.5;
              ctx.setLineDash([4, 3]);
              ctx.strokeRect(a.x * canvas.width - 2, a.y * canvas.height - 2, a.w * canvas.width + 4, a.h * canvas.height + 4);
              ctx.restore();
            }
          };
          const cached = imgCacheRef.current.get(a.dataUrl);
          if (cached?.complete) drawImg(cached);
          else {
            const im = new Image();
            im.onload = () => {
              imgCacheRef.current.set(a.dataUrl!, im);
              redrawOverlay(canvas, anns, selectedId);
            };
            im.src = a.dataUrl;
          }
        } else if (a.kind === "draw" || a.kind === "highlight") {
          if (a.points.length < 2) continue;
          ctx.save();
          ctx.strokeStyle = a.kind === "highlight" ? "rgba(250, 204, 21, 0.46)" : a.color;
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
    },
    [zoom]
  );

  // Render active PDF page onto canvas
  useEffect(() => {
    if (tool.mode !== "visual-editor" || !visualPages[activeIdx]) return;
    let cancelled = false;
    (async () => {
      const vpState = visualPages[activeIdx];
      const canvas = pageCanvasRef.current;
      const overlay = overlayCanvasRef.current;
      if (!canvas || !overlay) return;

      if (vpState.origIndex === -1) {
        canvas.width = Math.round(595 * zoom);
        canvas.height = Math.round(842 * zoom);
        overlay.width = canvas.width;
        overlay.height = canvas.height;
        const ctx = canvas.getContext("2d")!;
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        setPageTextLines([]);
        redrawOverlay(overlay, vpState.annotations, selectedAnnId, 595);
        return;
      }

      if (!pdfJsDocRef.current) return;
      const pdfjs = await getPdfJs();
      const page = await pdfJsDocRef.current.getPage(vpState.origIndex + 1);
      const viewport = page.getViewport({ scale: zoom, rotation: (page.rotate + vpState.rotation) % 360 });
      if (cancelled) return;
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      overlay.width = viewport.width;
      overlay.height = viewport.height;
      await page.render({ canvas, canvasContext: canvas.getContext("2d")!, viewport }).promise;
      if (cancelled) return;
      redrawOverlay(overlay, vpState.annotations, selectedAnnId, vpState.pageWidthPt);
      const extracted = await extractEditableTextLines(pdfjs, page, vpState.rotation, `p${vpState.origIndex}-r${vpState.rotation}`);
      if (!cancelled) setPageTextLines(extracted);
    })();
    return () => { cancelled = true; };
  }, [visualPages, activeIdx, zoom, tool.mode, selectedAnnId, redrawOverlay]);

  // Keyboard shortcuts (Delete selected annotation, Ctrl+Z undo, Ctrl+Y redo, Esc)
  useEffect(() => {
    if (tool.mode !== "visual-editor" || !visualPages.length) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if ((e.key === "Delete" || e.key === "Backspace") && selectedAnnId) {
        e.preventDefault();
        setVisualPages((prev) =>
          prev.map((p, i) => (i === activeIdx ? { ...p, annotations: p.annotations.filter((a) => a.id !== selectedAnnId) } : p))
        );
        setSelectedAnnId(null);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        handleUndo();
      } else if (e.key === "Escape") {
        setInlineBox(null);
        setSelectedAnnId(null);
        setEditorTool("select");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tool.mode, visualPages.length, selectedAnnId, activeIdx]);

  const addAnnotationToActive = (ann: PageAnnotation) => {
    setVisualPages((prev) =>
      prev.map((p, i) => (i === activeIdx ? { ...p, annotations: [...p.annotations, ann] } : p))
    );
    setSelectedAnnId(ann.id);
    setRedoStack([]);
  };

  const handleUndo = () => {
    setVisualPages((prev) =>
      prev.map((p, i) => {
        if (i !== activeIdx || !p.annotations.length) return p;
        const last = p.annotations[p.annotations.length - 1];
        setRedoStack((r) => [...r, last]);
        return { ...p, annotations: p.annotations.slice(0, -1) };
      })
    );
  };

  const handleRedo = () => {
    if (!redoStack.length) return;
    const item = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setVisualPages((prev) =>
      prev.map((p, i) => (i === activeIdx ? { ...p, annotations: [...p.annotations, item] } : p))
    );
  };

  const openLineForEdit = (line: ExtractedTextLine) => {
    const activePage = visualPages[activeIdx];
    const existing = activePage?.annotations.find(
      (a): a is TextAnn => a.kind === "text" && a.sourceLineId === line.id
    );
    setInlineBox({
      x: existing ? existing.x : line.x,
      y: existing ? existing.y : line.baselineY,
      topY: line.y,
      minW: Math.max(line.w, 0.16),
      text: existing ? existing.text : line.text,
      size: existing ? existing.size : line.fontSizePt,
      bold: existing ? existing.fontWeight === "bold" : line.isBold,
      color: existing ? existing.color : inkColor,
      sourceLineId: line.id,
      editingAnnId: existing?.id,
      replaceRect: existing?.replaceRect || { x: line.x, y: line.y, w: line.w, h: line.h },
    });
    setTimeout(() => {
      inlineInputRef.current?.focus();
      inlineInputRef.current?.select();
    }, 10);
  };

  const commitInlineText = (forceErase = false) => {
    if (!inlineBox) return;
    const nextText = forceErase ? "" : inlineBox.text;
    const isReplacingExisting = Boolean(inlineBox.replaceRect);
    const activePage = visualPages[activeIdx];

    if (inlineBox.editingAnnId) {
      if (!nextText.trim() && !isReplacingExisting) {
        setVisualPages((prev) =>
          prev.map((p, i) => (i === activeIdx ? { ...p, annotations: p.annotations.filter((a) => a.id !== inlineBox.editingAnnId) } : p))
        );
      } else {
        setVisualPages((prev) =>
          prev.map((p, i) =>
            i === activeIdx
              ? {
                  ...p,
                  annotations: p.annotations.map((a) =>
                    a.id === inlineBox.editingAnnId && a.kind === "text"
                      ? { ...a, text: nextText, size: inlineBox.size, fontWeight: inlineBox.bold ? "bold" : "normal", color: inlineBox.color }
                      : a
                  ),
                }
              : p
          )
        );
      }
      setInlineBox(null);
      return;
    }

    // Check if user left an existing PDF line completely unchanged
    if (inlineBox.sourceLineId && !forceErase) {
      const origLine = pageTextLines.find((l) => l.id === inlineBox.sourceLineId);
      if (origLine && origLine.text === nextText && Math.abs(origLine.fontSizePt - inlineBox.size) < 0.2 && origLine.isBold === inlineBox.bold) {
        setInlineBox(null);
        return;
      }
    }

    if (nextText.trim() || isReplacingExisting) {
      const newAnn: TextAnn = {
        id: uid(),
        kind: "text",
        x: inlineBox.x,
        y: inlineBox.y,
        text: nextText,
        size: inlineBox.size,
        color: inlineBox.color,
        whiteout: isReplacingExisting,
        fontWeight: inlineBox.bold ? "bold" : "normal",
        sourceLineId: inlineBox.sourceLineId,
        replaceRect: inlineBox.replaceRect,
      };
      if (activePage) addAnnotationToActive(newAnn);
    }
    setInlineBox(null);
  };

  const getNormPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: (e.clientX - rect.left) / rect.width, y: (e.clientY - rect.top) / rect.height };
  };

  const onOverlayDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (inlineBox) commitInlineText();
    const pos = getNormPos(e);
    const activePage = visualPages[activeIdx];
    if (!activePage) return;

    if (editorTool === "select") {
      const hit = [...activePage.annotations].reverse().find((a) => hitTestAnnotation(a, pos.x, pos.y));
      if (hit) {
        setSelectedAnnId(hit.id);
        e.currentTarget.setPointerCapture(e.pointerId);
        dragMoveRef.current = { id: hit.id, lastX: pos.x, lastY: pos.y };
      } else {
        setSelectedAnnId(null);
      }
      return;
    }

    if (editorTool === "edit-text") {
      // Check if user clicked on an already-added text annotation first
      const hitText = [...activePage.annotations]
        .reverse()
        .find((a): a is TextAnn => a.kind === "text" && hitTestAnnotation(a, pos.x, pos.y));
      if (hitText) {
        setInlineBox({
          x: hitText.x,
          y: hitText.y,
          topY: hitText.replaceRect ? hitText.replaceRect.y : Math.max(0, hitText.y - 0.018),
          minW: hitText.replaceRect ? Math.max(hitText.replaceRect.w, 0.16) : 0.22,
          text: hitText.text,
          size: hitText.size,
          bold: hitText.fontWeight === "bold",
          color: hitText.color,
          sourceLineId: hitText.sourceLineId,
          editingAnnId: hitText.id,
          replaceRect: hitText.replaceRect,
        });
      } else {
        setInlineBox({
          x: pos.x,
          y: pos.y,
          topY: Math.max(0, pos.y - 0.016),
          minW: 0.22,
          text: "",
          size: textSize,
          bold: false,
          color: inkColor,
        });
      }
      setTimeout(() => inlineInputRef.current?.focus(), 10);
      return;
    }

    if (editorTool === "check") {
      addAnnotationToActive({
        id: uid(),
        kind: "check",
        x: pos.x - 0.015,
        y: pos.y - 0.015,
        w: 0.032,
        h: 0.025,
        color: inkColor === "#1c1917" ? "#059669" : inkColor,
      });
      return;
    }

    if (editorTool === "signature") {
      if (!sigDataUrl) {
        notify("Draw your signature in the right panel first, then click the page to stamp it.");
        return;
      }
      addAnnotationToActive({
        id: uid(),
        kind: "image",
        x: pos.x - 0.12,
        y: pos.y - 0.04,
        w: 0.24,
        h: 0.075,
        color: "#000",
        dataUrl: sigDataUrl,
      });
      notify("Signature stamped on page");
      return;
    }

    if (editorTool === "draw" || editorTool === "highlight") {
      e.currentTarget.setPointerCapture(e.pointerId);
      activeStrokeRef.current = {
        id: uid(),
        kind: editorTool,
        color: editorTool === "highlight" ? "#facc15" : inkColor,
        width: editorTool === "highlight" ? 18 : strokeWidth,
        points: [pos],
      };
    } else if (editorTool === "redact" || editorTool === "rect" || editorTool === "arrow") {
      e.currentTarget.setPointerCapture(e.pointerId);
      boxStartRef.current = pos;
    }
  };

  const onOverlayMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const overlay = overlayCanvasRef.current;
    const activePage = visualPages[activeIdx];
    if (!overlay || !activePage) return;
    const pos = getNormPos(e);

    if (dragMoveRef.current) {
      const dx = pos.x - dragMoveRef.current.lastX;
      const dy = pos.y - dragMoveRef.current.lastY;
      dragMoveRef.current.lastX = pos.x;
      dragMoveRef.current.lastY = pos.y;
      const targetId = dragMoveRef.current.id;
      setVisualPages((prev) =>
        prev.map((p, i) =>
          i === activeIdx
            ? { ...p, annotations: p.annotations.map((a) => (a.id === targetId ? moveAnnotation(a, dx, dy) : a)) }
            : p
        )
      );
      return;
    }

    if (activeStrokeRef.current) {
      activeStrokeRef.current.points.push(pos);
      redrawOverlay(overlay, [...activePage.annotations, activeStrokeRef.current], selectedAnnId, activePage.pageWidthPt);
    } else if (boxStartRef.current) {
      const s = boxStartRef.current;
      const preview: PageAnnotation =
        editorTool === "arrow"
          ? { id: "tmp", kind: "arrow", x1: s.x, y1: s.y, x2: pos.x, y2: pos.y, color: inkColor, width: strokeWidth }
          : {
              id: "tmp",
              kind: editorTool === "rect" ? "rect" : "redact",
              x: Math.min(s.x, pos.x),
              y: Math.min(s.y, pos.y),
              w: Math.abs(pos.x - s.x),
              h: Math.abs(pos.y - s.y),
              color: editorTool === "rect" ? inkColor : "#000000",
              lineWidth: strokeWidth,
            };
      redrawOverlay(overlay, [...activePage.annotations, preview], selectedAnnId, activePage.pageWidthPt);
    }
  };

  const onOverlayUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragMoveRef.current) {
      dragMoveRef.current = null;
      return;
    }
    if (activeStrokeRef.current) {
      if (activeStrokeRef.current.points.length > 1) addAnnotationToActive(activeStrokeRef.current);
      activeStrokeRef.current = null;
    } else if (boxStartRef.current) {
      const pos = getNormPos(e);
      const s = boxStartRef.current;
      if (Math.hypot(pos.x - s.x, pos.y - s.y) > 0.008) {
        if (editorTool === "arrow") {
          addAnnotationToActive({
            id: uid(),
            kind: "arrow",
            x1: s.x,
            y1: s.y,
            x2: pos.x,
            y2: pos.y,
            color: inkColor,
            width: strokeWidth,
          });
        } else {
          addAnnotationToActive({
            id: uid(),
            kind: editorTool === "rect" ? "rect" : "redact",
            x: Math.min(s.x, pos.x),
            y: Math.min(s.y, pos.y),
            w: Math.abs(pos.x - s.x),
            h: Math.abs(pos.y - s.y),
            color: editorTool === "rect" ? inkColor : "#000000",
            lineWidth: strokeWidth,
          });
        }
      }
      boxStartRef.current = null;
    }
  };

  const insertImageStamp = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      addAnnotationToActive({
        id: uid(),
        kind: "image",
        x: 0.35,
        y: 0.35,
        w: 0.28,
        h: 0.16,
        color: "#000",
        dataUrl: String(reader.result || ""),
      });
      setEditorTool("select");
      notify(`Inserted ${file.name} — drag to position`);
    };
    reader.readAsDataURL(file);
  };

  const addBlankPage = () => {
    setVisualPages((prev) => [
      ...prev,
      {
        origIndex: -1,
        rotation: 0,
        thumbUrl: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='120' height='160'><rect width='100%25' height='100%25' fill='white'/></svg>",
        pageWidthPt: 595,
        pageHeightPt: 842,
        annotations: [],
      },
    ]);
    setActiveIdx(visualPages.length);
    notify("Added blank page");
  };

  const finishPdf = async (bytes: Uint8Array, filename: string) => {
    const blob = new Blob([bytes as unknown as BlobPart], { type: "application/pdf" });
    await addTrayFile(blob, filename, tool.slug);
    downloadBlob(blob, filename);
    notify(`Exported ${filename} (${formatBytes(blob.size)})`);
  };

  const saveVisualEditedPdf = async () => {
    if (!visualPages.length) return;
    if (inlineBox) commitInlineText();
    setBusy(true);
    try {
      const src = sourceBytes ? await PDFDocument.load(sourceBytes, { ignoreEncryption: true }) : null;
      const out = await PDFDocument.create();
      const font = await out.embedFont(StandardFonts.Helvetica);
      const bold = await out.embedFont(StandardFonts.HelveticaBold);

      for (const vp of visualPages) {
        const page =
          vp.origIndex === -1 || !src
            ? out.addPage([595, 842])
            : out.addPage((await out.copyPages(src, [vp.origIndex]))[0]);

        if (vp.rotation) {
          page.setRotation(degrees((page.getRotation().angle + vp.rotation) % 360));
        }
        const pw = page.getWidth();
        const ph = page.getHeight();

        for (const ann of vp.annotations) {
          if (ann.kind === "text") {
            const [r, g, b] = hexToRgb01(ann.color);
            const usedFont = ann.fontWeight === "bold" ? bold : font;
            const px = ann.x * pw;
            const py = ph - ann.y * ph;
            if (ann.replaceRect) {
              page.drawRectangle({
                x: Math.max(0, ann.replaceRect.x * pw - 2),
                y: Math.max(0, ph - (ann.replaceRect.y + ann.replaceRect.h) * ph - 1.5),
                width: ann.replaceRect.w * pw + 4,
                height: ann.replaceRect.h * ph + 3,
                color: rgb(1, 1, 1),
              });
            } else if (ann.whiteout) {
              const tw = usedFont.widthOfTextAtSize(ann.text || " ", ann.size);
              page.drawRectangle({ x: px - 3, y: py - 3, width: tw + 8, height: ann.size * 1.3, color: rgb(1, 1, 1) });
            }
            if (ann.text) {
              page.drawText(ann.text.replace(/[^\x20-\x7E]/g, " "), { x: px, y: py, size: ann.size, font: usedFont, color: rgb(r, g, b) });
            }
          } else if (ann.kind === "redact") {
            page.drawRectangle({ x: ann.x * pw, y: ph - (ann.y + ann.h) * ph, width: ann.w * pw, height: ann.h * ph, color: rgb(0, 0, 0) });
          } else if (ann.kind === "rect") {
            const [r, g, b] = hexToRgb01(ann.color);
            page.drawRectangle({ x: ann.x * pw, y: ph - (ann.y + ann.h) * ph, width: ann.w * pw, height: ann.h * ph, borderColor: rgb(r, g, b), borderWidth: ann.lineWidth || 2 });
          } else if (ann.kind === "arrow") {
            const [r, g, b] = hexToRgb01(ann.color);
            page.drawLine({ start: { x: ann.x1 * pw, y: ph - ann.y1 * ph }, end: { x: ann.x2 * pw, y: ph - ann.y2 * ph }, thickness: ann.width, color: rgb(r, g, b) });
          } else if (ann.kind === "check") {
            const [r, g, b] = hexToRgb01(ann.color);
            const x = ann.x * pw, y = ph - (ann.y + ann.h) * ph, w = ann.w * pw, h = ann.h * ph;
            page.drawLine({ start: { x: x + w * 0.15, y: y + h * 0.45 }, end: { x: x + w * 0.42, y: y + h * 0.15 }, thickness: 2.5, color: rgb(r, g, b) });
            page.drawLine({ start: { x: x + w * 0.42, y: y + h * 0.15 }, end: { x: x + w * 0.88, y: y + h * 0.82 }, thickness: 2.5, color: rgb(r, g, b) });
          } else if (ann.kind === "image" && ann.dataUrl) {
            const res = await fetch(ann.dataUrl);
            const ab = await res.arrayBuffer();
            const embedded = ann.dataUrl.includes("image/jpeg") ? await out.embedJpg(ab) : await out.embedPng(ab);
            page.drawImage(embedded, { x: ann.x * pw, y: ph - (ann.y + ann.h) * ph, width: ann.w * pw, height: ann.h * ph });
          } else if (ann.kind === "draw" || ann.kind === "highlight") {
            const [r, g, b] = ann.kind === "highlight" ? [0.98, 0.8, 0.08] : hexToRgb01(ann.color);
            for (let i = 1; i < ann.points.length; i++) {
              const p1 = ann.points[i - 1], p2 = ann.points[i];
              page.drawLine({
                start: { x: p1.x * pw, y: ph - p1.y * ph },
                end: { x: p2.x * pw, y: ph - p2.y * ph },
                thickness: ann.kind === "highlight" ? 14 : ann.width,
                color: rgb(r, g, b),
                opacity: ann.kind === "highlight" ? 0.38 : 1,
              });
            }
          }
        }
      }
      const baseName = (files[0]?.name || "document").replace(/\.pdf$/i, "");
      await finishPdf(await out.save({ useObjectStreams: true }), `${baseName}-edited.pdf`);
    } catch (e) {
      notify(`Save failed: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  // ======================== MODE: PRO VISUAL PDF EDITOR ========================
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
            <Upload size={30} style={{ color: "var(--accent-brand)" }} />
            <div className={styles.dropBoxTitle}>Open any PDF to edit visually</div>
            <div className={styles.dropBoxSub}>
              Click anywhere to type text, whiteout &amp; replace old text, highlight notes, draw shapes/arrows/checkmarks, stamp signatures, redact, or organize pages — 100% locally.
            </div>
            <div className={styles.toolbarGroup}>
              <label className="mk-btn mk-btn--primary mk-btn--lg" style={{ cursor: "pointer" }}>
                <Upload size={15} /> Open PDF File
                <input type="file" accept="application/pdf,.pdf" className="sr-only" onChange={(e) => e.target.files && void loadFiles(e.target.files)} />
              </label>
              <button type="button" className="mk-btn mk-btn--lg" onClick={createSamplePdfAndLoad}>
                <FilePlus2 size={15} /> Try Interactive Sample
              </button>
            </div>
          </div>
        </div>
      );
    }

    const activePage = visualPages[activeIdx];
    const selectedAnn = activePage?.annotations.find((a) => a.id === selectedAnnId) || null;

    return (
      <div className={ed.studio}>
        <div className={ed.topBar} role="toolbar" aria-label="PDF Editing Tools">
          <div className={ed.toolCluster}>
            {(
              [
                ["edit-text", "Edit Text", TypeIcon],
                ["select", "Move", MousePointer2],
                ["highlight", "Highlight", Highlighter],
                ["draw", "Pen", Pen],
                ["rect", "Box", Square],
                ["arrow", "Arrow", MoveRight],
                ["check", "Check", Check],
                ["redact", "Redact", Minus],
                ["signature", "Sign", PenTool],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                className={ed.toolBtn}
                aria-pressed={editorTool === id}
                title={TOOL_HINTS[id]}
                onClick={() => {
                  if (inlineBox) commitInlineText();
                  setEditorTool(id);
                }}
              >
                <Icon size={14} />
                <span>{label}</span>
              </button>
            ))}

            <div className={ed.sep} />

            <label className={ed.toolBtn} style={{ cursor: "pointer" }} title="Insert an image or logo onto this page">
              <ImageIcon size={14} />
              <span>Image</span>
              <input type="file" accept="image/*" className="sr-only" onChange={(e) => e.target.files?.[0] && insertImageStamp(e.target.files[0])} />
            </label>

            <div className={ed.sep} />

            <button type="button" className={ed.toolBtn} aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!activePage?.annotations.length} onClick={handleUndo}>
              <Undo2 size={14} />
            </button>
            <button type="button" className={ed.toolBtn} aria-label="Redo" title="Redo" disabled={!redoStack.length} onClick={handleRedo}>
              <Redo2 size={14} />
            </button>
          </div>

          <div className={ed.toolCluster}>
            <button type="button" className={ed.toolBtn} aria-label="Zoom out" onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.15).toFixed(2)))}>
              <ZoomOut size={14} />
            </button>
            <span style={{ fontSize: 12, fontWeight: 700, minWidth: 42, textAlign: "center" }}>{Math.round(zoom * 100)}%</span>
            <button type="button" className={ed.toolBtn} aria-label="Zoom in" onClick={() => setZoom((z) => Math.min(2.2, +(z + 0.15).toFixed(2)))}>
              <ZoomIn size={14} />
            </button>
            <div className={ed.sep} />
            <label className="mk-btn mk-btn--sm" style={{ cursor: "pointer" }} title="Open a different PDF">
              <Upload size={13} /> Open
              <input type="file" accept="application/pdf,.pdf" className="sr-only" onChange={(e) => e.target.files && void loadFiles(e.target.files)} />
            </label>
            <button type="button" className="mk-btn mk-btn--primary mk-btn--sm" disabled={busy} onClick={saveVisualEditedPdf}>
              <Download size={13} /> {busy ? "Exporting..." : "Export PDF"}
            </button>
          </div>
        </div>

        <div className={ed.hintBar} role="status" aria-live="polite">
          <span>
            {TOOL_HINTS[editorTool]}
            {editorTool === "edit-text" && pageTextLines.length > 0 && (
              <strong style={{ marginLeft: 8 }}>({pageTextLines.length} clickable text lines ready)</strong>
            )}
          </span>
          <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <button type="button" className="mk-btn mk-btn--ghost mk-btn--sm" disabled={activeIdx === 0} onClick={() => setActiveIdx((i) => Math.max(0, i - 1))} aria-label="Previous page">
              <ChevronLeft size={14} />
            </button>
            <span>Page {activeIdx + 1} of {visualPages.length}</span>
            <button type="button" className="mk-btn mk-btn--ghost mk-btn--sm" disabled={activeIdx >= visualPages.length - 1} onClick={() => setActiveIdx((i) => Math.min(visualPages.length - 1, i + 1))} aria-label="Next page">
              <ChevronRight size={14} />
            </button>
          </div>
        </div>

        <div className={ed.workspace}>
          <aside className={ed.thumbRail} aria-label="PDF Page Thumbnails">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span className="mk-section-title">Pages ({visualPages.length})</span>
              <button type="button" className="mk-btn mk-btn--ghost mk-btn--sm" title="Insert blank page" onClick={addBlankPage}>
                <Plus size={13} />
              </button>
            </div>
            {visualPages.map((pg, idx) => (
              <div
                key={`${pg.origIndex}-${idx}`}
                className={ed.thumbCard}
                data-active={idx === activeIdx}
                role="button"
                tabIndex={0}
                aria-label={`Select page ${idx + 1}`}
                onClick={() => { setActiveIdx(idx); setSelectedAnnId(null); }}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") setActiveIdx(idx); }}
              >
                <div className={ed.thumbImgWrap}>
                  <img src={pg.thumbUrl} alt={`Page ${idx + 1} preview`} style={{ transform: `rotate(${pg.rotation}deg)` }} />
                </div>
                <div className={ed.thumbMeta}>
                  <strong>{idx + 1}</strong>
                  <div className={ed.thumbActions}>
                    <button type="button" aria-label="Move page up" disabled={idx === 0} onClick={(e) => { e.stopPropagation(); setVisualPages((p) => { const n = [...p]; [n[idx - 1], n[idx]] = [n[idx], n[idx - 1]]; return n; }); setActiveIdx(idx - 1); }}><ArrowUp size={12} /></button>
                    <button type="button" aria-label="Move page down" disabled={idx === visualPages.length - 1} onClick={(e) => { e.stopPropagation(); setVisualPages((p) => { const n = [...p]; [n[idx + 1], n[idx]] = [n[idx], n[idx + 1]]; return n; }); setActiveIdx(idx + 1); }}><ArrowDown size={12} /></button>
                    <button type="button" aria-label="Rotate page 90 degrees" onClick={(e) => { e.stopPropagation(); setVisualPages((p) => p.map((x, i) => (i === idx ? { ...x, rotation: (x.rotation + 90) % 360 } : x))); }}><RotateCw size={12} /></button>
                    <button type="button" aria-label="Delete page" disabled={visualPages.length <= 1} onClick={(e) => { e.stopPropagation(); setVisualPages((p) => p.filter((_, i) => i !== idx)); setActiveIdx(Math.max(0, idx - 1)); }}><Trash2 size={12} /></button>
                  </div>
                </div>
              </div>
            ))}
          </aside>

          <div className={ed.canvasStage}>
            <div className={ed.pageFrame}>
              <canvas ref={pageCanvasRef} style={{ display: "block" }} />
              <canvas
                ref={overlayCanvasRef}
                style={{
                  position: "absolute",
                  inset: 0,
                  cursor: editorTool === "select" ? "default" : editorTool === "edit-text" ? "text" : "crosshair",
                  touchAction: "none",
                }}
                onPointerDown={onOverlayDown}
                onPointerMove={onOverlayMove}
                onPointerUp={onOverlayUp}
              />

              {/* Direct Click-to-Edit Existing PDF Text Layer */}
              {editorTool === "edit-text" && pageTextLines.length > 0 && (
                <div className={ed.textLayer} aria-label="Editable PDF text lines">
                  {pageTextLines.map((line) => {
                    const isCurrentlyEditing = inlineBox?.sourceLineId === line.id;
                    if (isCurrentlyEditing) return null;
                    const editedAnn = activePage?.annotations.find(
                      (a): a is TextAnn => a.kind === "text" && a.sourceLineId === line.id
                    );
                    return (
                      <button
                        key={line.id}
                        type="button"
                        className={ed.textLineHit}
                        data-edited={Boolean(editedAnn)}
                        title={editedAnn ? `Edited: "${editedAnn.text || "(erased)"}" — click to edit again` : `Click to edit: "${line.text}"`}
                        aria-label={`Edit PDF text: ${line.text}`}
                        style={{
                          left: `${Math.max(0, line.x * 100 - 0.3)}%`,
                          top: `${Math.max(0, line.y * 100 - 0.2)}%`,
                          width: `${Math.min(100, line.w * 100 + 0.8)}%`,
                          height: `${Math.min(100, line.h * 100 + 0.5)}%`,
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (inlineBox) commitInlineText();
                          openLineForEdit(line);
                        }}
                      />
                    );
                  })}
                </div>
              )}

              {/* Floating Inline Text Editor (matches exact PDF line position & font) */}
              {inlineBox && (
                <div
                  className={ed.inlineEditWrap}
                  style={{
                    left: `${inlineBox.x * 100}%`,
                    top: `${Math.max(0, inlineBox.topY * 100 - 0.2)}%`,
                    minWidth: `${Math.max(inlineBox.minW * 100, 18)}%`,
                    maxWidth: `${Math.max(25, 98 - inlineBox.x * 100)}%`,
                  }}
                >
                  <div
                    className={ed.inlineMiniBar}
                    onMouseDown={(e) => e.preventDefault()}
                  >
                    <button
                      type="button"
                      data-active={inlineBox.bold}
                      title="Toggle Bold"
                      onClick={() => setInlineBox((b) => (b ? { ...b, bold: !b.bold } : null))}
                    >
                      B
                    </button>
                    <button
                      type="button"
                      title="Smaller font"
                      onClick={() => setInlineBox((b) => (b ? { ...b, size: Math.max(7, +(b.size - 1).toFixed(1)) } : null))}
                    >
                      A-
                    </button>
                    <span style={{ fontSize: 10.5, padding: "0 3px", opacity: 0.85 }}>{Math.round(inlineBox.size)}pt</span>
                    <button
                      type="button"
                      title="Larger font"
                      onClick={() => setInlineBox((b) => (b ? { ...b, size: Math.min(48, +(b.size + 1).toFixed(1)) } : null))}
                    >
                      A+
                    </button>
                    {inlineBox.replaceRect && (
                      <button
                        type="button"
                        title="Erase this line from the PDF"
                        onClick={() => commitInlineText(true)}
                      >
                        <Eraser size={11} /> Erase
                      </button>
                    )}
                    <button
                      type="button"
                      data-active="true"
                      title="Save edit (Enter)"
                      onClick={() => commitInlineText(false)}
                    >
                      <Check size={11} /> Done
                    </button>
                  </div>
                  <input
                    ref={inlineInputRef}
                    className={ed.inlineEditor}
                    value={inlineBox.text}
                    placeholder="Type text & press Enter"
                    style={{
                      width: `${Math.max(12, inlineBox.text.length + 2)}ch`,
                      maxWidth: "100%",
                      fontSize: Math.max(9, inlineBox.size * zoom),
                      fontWeight: inlineBox.bold ? 700 : 400,
                      color: inlineBox.color,
                    }}
                    onChange={(e) => setInlineBox((b) => (b ? { ...b, text: e.target.value } : null))}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") { e.preventDefault(); commitInlineText(false); }
                      else if (e.key === "Escape") setInlineBox(null);
                    }}
                    onBlur={() => commitInlineText(false)}
                  />
                </div>
              )}
            </div>
          </div>

          <aside className={ed.propPanel} aria-label="Tool Properties and Layers">
            <div className={ed.propCard}>
              <div className="mk-section-title">Style &amp; Color</div>
              <div className={ed.colorSwatches}>
                {QUICK_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className={ed.colorDot}
                    style={{ background: c }}
                    data-active={inkColor === c}
                    aria-label={`Select color ${c}`}
                    onClick={() => setInkColor(c)}
                  />
                ))}
                <input type="color" value={inkColor} onChange={(e) => setInkColor(e.target.value)} aria-label="Custom ink color" style={{ width: 26, height: 26, border: 0, background: "transparent", cursor: "pointer" }} />
              </div>

              <div>
                <label className="mk-label" htmlFor="pdf-font-size">Text Size: {textSize}pt</label>
                <input id="pdf-font-size" type="range" className="mk-range" min={9} max={42} value={textSize} onChange={(e) => setTextSize(Number(e.target.value))} />
              </div>
              <div>
                <label className="mk-label" htmlFor="pdf-stroke-w">Stroke Width: {strokeWidth}px</label>
                <input id="pdf-stroke-w" type="range" className="mk-range" min={1} max={10} step={0.5} value={strokeWidth} onChange={(e) => setStrokeWidth(Number(e.target.value))} />
              </div>
            </div>

            {editorTool === "signature" && (
              <div className={ed.propCard}>
                <div className="mk-section-title">Draw Signature Stamp</div>
                <canvas
                  ref={sigRef}
                  width={320}
                  height={110}
                  className={ed.sigPad}
                  onPointerDown={(e) => {
                    drawingSigRef.current = true;
                    const ctx = sigRef.current!.getContext("2d")!;
                    const rect = sigRef.current!.getBoundingClientRect();
                    ctx.strokeStyle = "#1c1917"; ctx.lineWidth = 2.5; ctx.lineCap = "round";
                    ctx.beginPath();
                    ctx.moveTo(((e.clientX - rect.left) * 320) / rect.width, ((e.clientY - rect.top) * 110) / rect.height);
                  }}
                  onPointerMove={(e) => {
                    if (!drawingSigRef.current) return;
                    const ctx = sigRef.current!.getContext("2d")!;
                    const rect = sigRef.current!.getBoundingClientRect();
                    ctx.lineTo(((e.clientX - rect.left) * 320) / rect.width, ((e.clientY - rect.top) * 110) / rect.height);
                    ctx.stroke();
                  }}
                  onPointerUp={() => {
                    drawingSigRef.current = false;
                    if (sigRef.current) setSigDataUrl(sigRef.current.toDataURL("image/png"));
                  }}
                />
                <div className={styles.toolbarGroup}>
                  <button type="button" className="mk-btn mk-btn--sm" onClick={() => { sigRef.current?.getContext("2d")?.clearRect(0, 0, 320, 110); setSigDataUrl(""); }}>Clear</button>
                  <span style={{ fontSize: 11.5, color: "var(--fg-tertiary)" }}>{sigDataUrl ? "Ready — click PDF to place" : "Sign above"}</span>
                </div>
              </div>
            )}

            {selectedAnn && (
              <div className={ed.propCard}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span className="mk-section-title">Selected Item</span>
                  <button
                    type="button"
                    className="mk-btn mk-btn--danger mk-btn--sm"
                    onClick={() => {
                      setVisualPages((prev) =>
                        prev.map((p, i) => (i === activeIdx ? { ...p, annotations: p.annotations.filter((a) => a.id !== selectedAnn.id) } : p))
                      );
                      setSelectedAnnId(null);
                    }}
                  >
                    <Trash2 size={12} /> Delete
                  </button>
                </div>
                {selectedAnn.kind === "text" && (
                  <input
                    className="mk-input"
                    value={selectedAnn.text}
                    aria-label="Edit selected text"
                    onChange={(e) =>
                      setVisualPages((prev) =>
                        prev.map((p, i) =>
                          i === activeIdx
                            ? { ...p, annotations: p.annotations.map((a) => (a.id === selectedAnn.id && a.kind === "text" ? { ...a, text: e.target.value } : a)) }
                            : p
                        )
                      )
                    }
                  />
                )}
              </div>
            )}

            <div className={ed.propCard}>
              <div className="mk-section-title">Page {activeIdx + 1} Edits ({activePage?.annotations.length || 0})</div>
              {!activePage?.annotations.length ? (
                <p style={{ fontSize: 12, color: "var(--fg-tertiary)", lineHeight: 1.5 }}>
                  Click any existing text on the PDF page to edit or erase it directly, or pick a markup tool above.
                </p>
              ) : (
                <div className={styles.fieldStack} style={{ gap: 6 }}>
                  {activePage.annotations.map((a, idx) => (
                    <div
                      key={a.id}
                      className={ed.annItem}
                      data-selected={a.id === selectedAnnId}
                      onClick={() => setSelectedAnnId(a.id)}
                    >
                      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {idx + 1}. {a.kind === "text" ? (a.text ? `"${a.text}"` : "Erased line") : a.kind.toUpperCase()}
                      </span>
                      <button
                        type="button"
                        aria-label="Delete edit"
                        onClick={(e) => {
                          e.stopPropagation();
                          setVisualPages((prev) =>
                            prev.map((p, i) => (i === activeIdx ? { ...p, annotations: p.annotations.filter((x) => x.id !== a.id) } : p))
                          );
                        }}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </aside>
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
            <select className="mk-select" style={{ maxWidth: 180 }} value={imgFormat} onChange={(e) => setImgFormat(e.target.value)} aria-label="Output image format">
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
        <textarea className={styles.editorArea} readOnly value={fullText} aria-label="Extracted PDF text" />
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
            page.drawText(txt.replace(/[^\x20-\x7E]/g, " "), { x: 52, y, size, font: usedFont, color: rgb(0.08, 0.08, 0.1) });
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
        <textarea className={styles.editorArea} value={plainText} onChange={(e) => setPlainText(e.target.value)} aria-label="Text or Markdown source" />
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

      // compress / optimize / default save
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
              <button type="button" className="mk-btn mk-btn--ghost mk-btn--icon" aria-label={`Remove ${f.name}`} onClick={() => { setFiles((p) => p.filter((_, i) => i !== idx)); setPageCounts((p) => p.filter((_, i) => i !== idx)); }}>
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
