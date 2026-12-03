"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { PDFDocument, StandardFonts, degrees, rgb } from "pdf-lib";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Bold,
  Check,
  Circle,
  Copy,
  Download,
  FilePlus2,
  FileUp,
  Highlighter,
  Image as ImageIcon,
  Italic,
  Lightbulb,
  Maximize2,
  Minus,
  MousePointer2,
  MoveRight,
  Pen,
  PenTool,
  Redo2,
  RotateCcw,
  RotateCw,
  Square,
  Strikethrough,
  Trash2,
  Type as TypeIcon,
  Underline,
  Undo2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { ToolDefinition } from "@/types/tool";
import { useMellokit } from "@/context/MellokitContext";
import { downloadBlob, formatBytes } from "@/lib/storage";
import styles from "./EngineWorkspace.module.scss";
import ed from "./PdfEditorWorkspace.module.scss";

type EditorTool =
  | "select"
  | "edit-text"
  | "add-text"
  | "highlight"
  | "draw"
  | "underline"
  | "strike"
  | "rect"
  | "ellipse"
  | "arrow"
  | "check"
  | "redact"
  | "signature";

type PdfFontKey = "Helvetica" | "Times" | "Courier";

interface ExtractedTextBlock {
  id: string;
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
  baselineY: number;
  fontSizePt: number;
  isBold: boolean;
  isItalic: boolean;
  fontFamily: PdfFontKey;
}

interface BaseAnn {
  id: string;
}

interface TextAnn extends BaseAnn {
  kind: "text";
  x: number;
  y: number; // baseline Y (0..1)
  text: string;
  origText?: string;
  fontFamily: PdfFontKey;
  size: number;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  align: "left" | "center" | "right";
  color: string;
  lineHeight: number;
  letterSpacing: number;
  hasBg: boolean;
  bgColor: string;
  sourceBlockId?: string;
  replaceRect?: { x: number; y: number; w: number; h: number };
}

interface BoxAnn extends BaseAnn {
  kind: "redact" | "rect" | "ellipse";
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  lineWidth: number;
}

interface LineAnn extends BaseAnn {
  kind: "arrow" | "underline" | "strike";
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

type PageAnnotation = TextAnn | BoxAnn | LineAnn | StampAnn | StrokeAnn;

interface SourceDocEntry {
  id: string;
  name: string;
  bytes: Uint8Array;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  pdfJsDoc: any;
}

interface VisualPageState {
  pageUid: string;
  sourceDocId: string | null; // null = blank page
  origIndex: number; // -1 = blank page
  rotation: number;
  thumbUrl: string;
  pageWidthPt: number;
  pageHeightPt: number;
  annotations: PageAnnotation[];
}

const MODE_LABELS: Record<EditorTool, { name: string; hint: string }> = {
  select: { name: "Select & Move", hint: "Click any edit to select, drag to reposition, or press Delete to remove" },
  "edit-text": { name: "Edit existing text", hint: "Click a word or line on the page to replace it" },
  "add-text": { name: "Add new text", hint: "Click anywhere on the page to place a new text box" },
  highlight: { name: "Highlight", hint: "Drag across text to highlight passages" },
  draw: { name: "Freehand pen", hint: "Draw notes, circles, or arrows directly on the page" },
  underline: { name: "Underline", hint: "Click and drag under text to add a crisp underline" },
  strike: { name: "Strikethrough", hint: "Click and drag across text to strike through" },
  rect: { name: "Rectangle", hint: "Click and drag to draw a callout box" },
  ellipse: { name: "Circle / Ellipse", hint: "Click and drag to draw a circle or oval" },
  arrow: { name: "Arrow", hint: "Click and drag to draw a pointer arrow" },
  check: { name: "Checkmark", hint: "Click anywhere on a form to stamp a checkmark" },
  redact: { name: "Permanent Redact", hint: "Drag over sensitive text — redacted pages flatten into images on export" },
  signature: { name: "Signature", hint: "Draw your signature in the right panel, then click the page to stamp" },
};

const QUICK_COLORS = ["#18181b", "#003399", "#4f46e5", "#dc2626", "#059669", "#d97706"];

function uid() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

async function getPdfJs() {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/workers/pdf.worker.min.mjs";
  return pdfjs;
}

function rgbToHex(r: number, g: number, b: number): string {
  return (
    "#" +
    [r, g, b]
      .map((n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase()
  );
}

function hexToRgb01(hex: string): [number, number, number] {
  const c = (hex || "#18181b").replace("#", "").trim();
  const full = c.length === 3 ? c.split("").map((x) => x + x).join("") : c.padEnd(6, "0");
  const n = parseInt(full.slice(0, 6), 16);
  if (Number.isNaN(n)) return [0.1, 0.1, 0.11];
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function cssFontFamily(f: PdfFontKey): string {
  if (f === "Times") return '"Times New Roman", Times, Georgia, serif';
  if (f === "Courier") return '"Courier New", Courier, monospace';
  return 'Helvetica, Arial, "Plus Jakarta Sans", sans-serif';
}

// Auto-sample exact background & ink color around a text block directly from the rendered PDF canvas
function sampleColorsFromCanvas(
  canvas: HTMLCanvasElement | null,
  box: { x: number; y: number; w: number; h: number }
): { bgHex: string; inkHex: string } {
  if (!canvas || !canvas.width || !canvas.height) return { bgHex: "#FFFFFF", inkHex: "#18181B" };
  try {
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return { bgHex: "#FFFFFF", inkHex: "#18181B" };
    const x0 = Math.max(0, Math.floor(box.x * canvas.width) - 2);
    const y0 = Math.max(0, Math.floor(box.y * canvas.height) - 2);
    const w = Math.max(4, Math.min(canvas.width - x0, Math.ceil(box.w * canvas.width) + 4));
    const h = Math.max(4, Math.min(canvas.height - y0, Math.ceil(box.h * canvas.height) + 4));
    const data = ctx.getImageData(x0, y0, w, h).data;

    // 1. Sample perimeter pixels for background color (brightest common perimeter color)
    let bgR = 255, bgG = 255, bgB = 255;
    const perim: [number, number, number][] = [];
    for (let px = 0; px < w; px += Math.max(1, Math.floor(w / 14))) {
      for (const py of [0, h - 1]) {
        const i = (py * w + px) * 4;
        perim.push([data[i], data[i + 1], data[i + 2]]);
      }
    }
    if (perim.length) {
      perim.sort((a, b) => a[0] + a[1] + a[2] - (b[0] + b[1] + b[2]));
      const pick = perim[Math.floor(perim.length * 0.8)];
      [bgR, bgG, bgB] = pick;
    }

    // 2. Sample interior pixels to find the strongest contrasting ink pixel
    let bestDist = -1;
    let inkR = 24, inkG = 24, inkB = 27;
    const stepX = Math.max(1, Math.floor(w / 28));
    const stepY = Math.max(1, Math.floor(h / 12));
    for (let py = 1; py < h - 1; py += stepY) {
      for (let px = 1; px < w - 1; px += stepX) {
        const i = (py * w + px) * 4;
        const r = data[i], g = data[i + 1], b = data[i + 2];
        const dist = Math.hypot(r - bgR, g - bgG, b - bgB);
        if (dist > bestDist) {
          bestDist = dist;
          inkR = r; inkG = g; inkB = b;
        }
      }
    }

    return {
      bgHex: rgbToHex(bgR, bgG, bgB),
      inkHex: bestDist > 35 ? rgbToHex(inkR, inkG, inkB) : "#18181B",
    };
  } catch {
    return { bgHex: "#FFFFFF", inkHex: "#18181B" };
  }
}

// Extract clickable text blocks from a PDF page (preserving natural lines/phrases & style)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function extractEditableBlocks(pdfjs: any, page: any, extraRotation: number, pageKey: string): Promise<ExtractedTextBlock[]> {
  const vp = page.getViewport({ scale: 1, rotation: (page.rotate + extraRotation) % 360 });
  const content = await page.getTextContent();
  const stylesMap = content.styles || {};

  interface RawRun {
    str: string;
    xPx: number;
    rightPx: number;
    baselinePx: number;
    topPx: number;
    heightPx: number;
    fontSizePt: number;
    fontName: string;
    isBold: boolean;
    isItalic: boolean;
    fontFamily: PdfFontKey;
  }

  const runs: RawRun[] = [];
  for (const raw of content.items) {
    if (!raw || typeof raw.str !== "string" || !raw.str.trim()) continue;
    const tx = pdfjs.Util.transform(vp.transform, raw.transform);
    const fontH = Math.max(6, Math.hypot(tx[2], tx[3]) || Math.hypot(tx[0], tx[1]) || 10);
    const xPx = tx[4];
    const baselinePx = tx[5];
    const wPx = Math.max(raw.width || 0, raw.str.length * fontH * 0.42);
    const styleFamily = String(stylesMap[raw.fontName]?.fontFamily || "");
    let objFontName = "";
    try {
      objFontName = String(page.commonObjs?.get?.(raw.fontName)?.name || "");
    } catch {
      // font object not cached yet
    }
    const metaStr = `${raw.fontName || ""} ${objFontName} ${styleFamily}`.toLowerCase();
    const isBold = /bold|black|heavy|demi|semi|medi|bd$/.test(metaStr);
    const isItalic = /italic|oblique|slant/.test(metaStr);
    const fontFamily: PdfFontKey = /courier|mono|consolas|code/.test(metaStr)
      ? "Courier"
      : /times|serif|georgia|garamond|cambria/.test(metaStr) && !/sans/.test(metaStr)
      ? "Times"
      : "Helvetica";

    runs.push({
      str: raw.str,
      xPx,
      rightPx: xPx + wPx,
      baselinePx,
      topPx: baselinePx - fontH * 0.86,
      heightPx: fontH * 1.18,
      fontSizePt: Math.max(6.5, Math.min(48, Math.round(fontH * 2) / 2)),
      fontName: raw.fontName || "",
      isBold,
      isItalic,
      fontFamily,
    });
  }

  runs.sort((a, b) => {
    if (Math.abs(a.baselinePx - b.baselinePx) > Math.min(a.fontSizePt, b.fontSizePt) * 0.45) {
      return a.baselinePx - b.baselinePx;
    }
    return a.xPx - b.xPx;
  });

  // Merge contiguous chunks with matching style & tight spacing into crisp editable runs/lines
  const merged: RawRun[] = [];
  for (const ch of runs) {
    const prev = merged[merged.length - 1];
    const sameBaseline = prev && Math.abs(prev.baselinePx - ch.baselinePx) <= Math.max(prev.fontSizePt, ch.fontSizePt) * 0.4;
    const sameStyle = prev && prev.isBold === ch.isBold && prev.isItalic === ch.isItalic && Math.abs(prev.fontSizePt - ch.fontSizePt) < 1.2;
    const gap = prev ? ch.xPx - prev.rightPx : Infinity;
    const closeHoriz = prev && gap > -ch.fontSizePt * 1.1 && gap <= Math.max(prev.fontSizePt, ch.fontSizePt) * 1.05;
    if (prev && sameBaseline && sameStyle && closeHoriz) {
      const needsSpace = gap > prev.fontSizePt * 0.14 && !prev.str.endsWith(" ") && !ch.str.startsWith(" ");
      prev.str = prev.str + (needsSpace ? " " : "") + ch.str;
      prev.rightPx = Math.max(prev.rightPx, ch.rightPx);
      prev.topPx = Math.min(prev.topPx, ch.topPx);
      prev.heightPx = Math.max(prev.heightPx, ch.heightPx);
    } else {
      merged.push({ ...ch });
    }
  }

  return merged.map((m, idx) => ({
    id: `${pageKey}-b${idx}`,
    text: m.str.trim(),
    x: Math.max(0, m.xPx / vp.width),
    y: Math.max(0, m.topPx / vp.height),
    w: Math.min(1, Math.max(0.015, (m.rightPx - m.xPx) / vp.width)),
    h: Math.min(1, Math.max(0.011, m.heightPx / vp.height)),
    baselineY: Math.max(0, Math.min(1, m.baselinePx / vp.height)),
    fontSizePt: m.fontSizePt,
    isBold: m.isBold,
    isItalic: m.isItalic,
    fontFamily: m.fontFamily,
  }));
}

function getAnnBounds(ann: PageAnnotation, pageWidthPt = 595, pageHeightPt = 842): { x: number; y: number; w: number; h: number } | null {
  if (ann.kind === "text") {
    const lines = (ann.text || " ").split("\n");
    const maxLen = Math.max(1, ...lines.map((l) => l.length));
    const charW = ann.size * (ann.fontFamily === "Courier" ? 0.6 : ann.bold ? 0.56 : 0.52) + ann.letterSpacing;
    const estW = Math.min(0.95, (maxLen * charW) / Math.max(1, pageWidthPt));
    const estH = Math.max(0.014, (lines.length * ann.size * ann.lineHeight) / Math.max(1, pageHeightPt));
    if (ann.replaceRect) {
      return {
        x: ann.replaceRect.x,
        y: ann.replaceRect.y,
        w: Math.max(ann.replaceRect.w, estW),
        h: Math.max(ann.replaceRect.h, estH),
      };
    }
    return { x: ann.x, y: Math.max(0, ann.y - (ann.size * 0.88) / Math.max(1, pageHeightPt)), w: Math.max(0.06, estW), h: estH };
  }
  if (ann.kind === "redact" || ann.kind === "rect" || ann.kind === "ellipse" || ann.kind === "check" || ann.kind === "image") {
    return { x: ann.x, y: ann.y, w: ann.w, h: ann.h };
  }
  if (ann.kind === "arrow" || ann.kind === "underline" || ann.kind === "strike") {
    const x = Math.min(ann.x1, ann.x2), y = Math.min(ann.y1, ann.y2);
    return { x, y, w: Math.max(0.01, Math.abs(ann.x2 - ann.x1)), h: Math.max(0.01, Math.abs(ann.y2 - ann.y1)) };
  }
  return null;
}

function hitTestAnnotation(ann: PageAnnotation, x: number, y: number): boolean {
  if (ann.kind === "draw" || ann.kind === "highlight") {
    return ann.points.some((p) => Math.hypot(p.x - x, p.y - y) < 0.022);
  }
  const b = getAnnBounds(ann);
  if (!b) return false;
  return x >= b.x - 0.01 && x <= b.x + b.w + 0.01 && y >= b.y - 0.01 && y <= b.y + b.h + 0.01;
}

function moveAnnotation(ann: PageAnnotation, dx: number, dy: number): PageAnnotation {
  switch (ann.kind) {
    case "text":
      return {
        ...ann,
        x: ann.x + dx,
        y: ann.y + dy,
        replaceRect: ann.replaceRect ? { ...ann.replaceRect, x: ann.replaceRect.x + dx, y: ann.replaceRect.y + dy } : undefined,
      };
    case "redact":
    case "rect":
    case "ellipse":
    case "check":
    case "image":
      return { ...ann, x: ann.x + dx, y: ann.y + dy };
    case "arrow":
    case "underline":
    case "strike":
      return { ...ann, x1: ann.x1 + dx, y1: ann.y1 + dy, x2: ann.x2 + dx, y2: ann.y2 + dy };
    case "draw":
    case "highlight":
      return { ...ann, points: ann.points.map((p) => ({ x: p.x + dx, y: p.y + dy })) };
  }
}

function drawTextWithSpacing(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, letterSpacingPx: number) {
  if (!letterSpacingPx || Math.abs(letterSpacingPx) < 0.05) {
    ctx.fillText(text, x, y);
    return ctx.measureText(text).width;
  }
  let cx = x;
  for (const ch of text) {
    ctx.fillText(ch, cx, y);
    cx += ctx.measureText(ch).width + letterSpacingPx;
  }
  return cx - x;
}

export function VisualPdfEditor({ tool }: { tool: ToolDefinition }) {
  const { notify, addTrayFile, consumePendingFile, setStatusText } = useMellokit();

  const [docName, setDocName] = useState("document");
  const [visualPages, setVisualPages] = useState<VisualPageState[]>([]);
  const [redoStack, setRedoStack] = useState<PageAnnotation[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const [editorTool, setEditorTool] = useState<EditorTool>(() => {
    const init = tool.config?.initialTool as string | undefined;
    if (init === "highlight" || init === "redact" || init === "select") return init;
    return "edit-text";
  });
  const [selectedAnnId, setSelectedAnnId] = useState<string | null>(null);
  const [showNotice, setShowNotice] = useState(true);
  const [showTextBoxes, setShowTextBoxes] = useState(true);
  const [openMenu, setOpenMenu] = useState<"file" | "edit" | "view" | "page" | null>(null);

  const [inkColor, setInkColor] = useState("#18181b");
  const [strokeWidth, setStrokeWidth] = useState(2.2);
  const [zoom, setZoom] = useState(1.15);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [hasUnsaved, setHasUnsaved] = useState(false);
  const [sigDataUrl, setSigDataUrl] = useState("");
  const [pageBlocks, setPageBlocks] = useState<ExtractedTextBlock[]>([]);

  const sourceDocsRef = useRef<Map<string, SourceDocEntry>>(new Map());
  const pageCanvasRef = useRef<HTMLCanvasElement>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement>(null);
  const textAreaRef = useRef<HTMLTextAreaElement>(null);
  const sigRef = useRef<HTMLCanvasElement>(null);
  const drawingSigRef = useRef(false);
  const imgCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const activeStrokeRef = useRef<StrokeAnn | null>(null);
  const dragBoxRef = useRef<{ x: number; y: number } | null>(null);
  const dragMoveRef = useRef<{ id: string; lastX: number; lastY: number } | null>(null);

  // Render annotations cleanly onto any 2D canvas (reused for live preview AND 2× redaction flattening!)
  const drawAnnotationsToCanvas = useCallback(
    (ctx: CanvasRenderingContext2D, width: number, height: number, anns: PageAnnotation[], pageWidthPt: number) => {
      const ptScale = width / Math.max(1, pageWidthPt);

      for (const a of anns) {
        if (a.kind === "text") {
          ctx.save();
          const pxSize = Math.max(6, a.size * ptScale);
          const lsPx = a.letterSpacing * ptScale;
          ctx.font = `${a.italic ? "italic " : ""}${a.bold ? "700 " : "400 "}${pxSize}px ${cssFontFamily(a.fontFamily)}`;
          const lines = a.text.split("\n");
          const lineStep = pxSize * a.lineHeight;
          const px = a.x * width;
          const py = a.y * height;

          // Measure widest rendered line for bg box & alignment
          const measuredWidths = lines.map((ln) => ctx.measureText(ln).width + Math.max(0, ln.length - 1) * lsPx);
          const maxLineW = Math.max(...measuredWidths, 10);

          if (a.hasBg) {
            ctx.fillStyle = a.bgColor || "#ffffff";
            if (a.replaceRect) {
              const padX = Math.max(2, 1.8 * ptScale);
              const padY = Math.max(1.5, 1.4 * ptScale);
              ctx.fillRect(
                a.replaceRect.x * width - padX,
                a.replaceRect.y * height - padY,
                Math.max(a.replaceRect.w * width, maxLineW) + padX * 2,
                Math.max(a.replaceRect.h * height, lines.length * lineStep) + padY * 2
              );
            } else {
              ctx.fillRect(px - 3, py - pxSize * 0.9, maxLineW + 6, lines.length * lineStep + 4);
            }
          }

          ctx.fillStyle = a.color || "#18181b";
          lines.forEach((ln, idx) => {
            const lw = measuredWidths[idx];
            const boxW = a.replaceRect ? Math.max(a.replaceRect.w * width, maxLineW) : maxLineW;
            const drawX =
              a.align === "center" ? px + (boxW - lw) / 2 : a.align === "right" ? px + (boxW - lw) : px;
            const drawY = py + idx * lineStep;
            drawTextWithSpacing(ctx, ln, drawX, drawY, lsPx);
            if (a.underline && ln.trim()) {
              ctx.fillRect(drawX, drawY + Math.max(1, pxSize * 0.1), lw, Math.max(1, pxSize * 0.07));
            }
            if (a.strike && ln.trim()) {
              ctx.fillRect(drawX, drawY - pxSize * 0.3, lw, Math.max(1, pxSize * 0.07));
            }
          });
          ctx.restore();
        } else if (a.kind === "redact") {
          ctx.fillStyle = "#09090b";
          ctx.fillRect(a.x * width, a.y * height, a.w * width, a.h * height);
        } else if (a.kind === "rect") {
          ctx.save();
          ctx.strokeStyle = a.color;
          ctx.lineWidth = a.lineWidth * ptScale;
          ctx.strokeRect(a.x * width, a.y * height, a.w * width, a.h * height);
          ctx.restore();
        } else if (a.kind === "ellipse") {
          ctx.save();
          ctx.strokeStyle = a.color;
          ctx.lineWidth = a.lineWidth * ptScale;
          ctx.beginPath();
          ctx.ellipse(
            (a.x + a.w / 2) * width,
            (a.y + a.h / 2) * height,
            Math.max(1, (a.w / 2) * width),
            Math.max(1, (a.h / 2) * height),
            0,
            0,
            Math.PI * 2
          );
          ctx.stroke();
          ctx.restore();
        } else if (a.kind === "arrow" || a.kind === "underline" || a.kind === "strike") {
          const x1 = a.x1 * width, y1 = a.y1 * height;
          const x2 = a.x2 * width, y2 = a.kind === "arrow" ? a.y2 * height : y1;
          ctx.save();
          ctx.strokeStyle = a.color;
          ctx.fillStyle = a.color;
          ctx.lineWidth = a.width * ptScale;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
          if (a.kind === "arrow") {
            const ang = Math.atan2(y2 - y1, x2 - x1);
            const head = 10 * ptScale;
            ctx.beginPath();
            ctx.moveTo(x2, y2);
            ctx.lineTo(x2 - head * Math.cos(ang - Math.PI / 6), y2 - head * Math.sin(ang - Math.PI / 6));
            ctx.lineTo(x2 - head * Math.cos(ang + Math.PI / 6), y2 - head * Math.sin(ang + Math.PI / 6));
            ctx.closePath();
            ctx.fill();
          }
          ctx.restore();
        } else if (a.kind === "check") {
          const x = a.x * width, y = a.y * height, w = a.w * width, h = a.h * height;
          ctx.save();
          ctx.strokeStyle = a.color;
          ctx.lineWidth = 2.6 * ptScale;
          ctx.lineCap = "round";
          ctx.lineJoin = "round";
          ctx.beginPath();
          ctx.moveTo(x + w * 0.15, y + h * 0.55);
          ctx.lineTo(x + w * 0.42, y + h * 0.85);
          ctx.lineTo(x + w * 0.88, y + h * 0.18);
          ctx.stroke();
          ctx.restore();
        } else if (a.kind === "image" && a.dataUrl) {
          const cached = imgCacheRef.current.get(a.dataUrl);
          if (cached?.complete) {
            ctx.drawImage(cached, a.x * width, a.y * height, a.w * width, a.h * height);
          } else {
            const im = new Image();
            im.onload = () => {
              imgCacheRef.current.set(a.dataUrl!, im);
              const ov = overlayCanvasRef.current;
              const pg = visualPages[activeIdx];
              if (ov && pg) {
                const c = ov.getContext("2d")!;
                c.clearRect(0, 0, ov.width, ov.height);
                drawAnnotationsToCanvas(c, ov.width, ov.height, pg.annotations, pg.pageWidthPt);
              }
            };
            im.src = a.dataUrl;
          }
        } else if (a.kind === "draw" || a.kind === "highlight") {
          if (a.points.length < 2) continue;
          ctx.save();
          ctx.strokeStyle = a.kind === "highlight" ? "rgba(250, 204, 21, 0.44)" : a.color;
          ctx.lineWidth = (a.kind === "highlight" ? 14 : a.width) * ptScale;
          ctx.lineCap = "round";
          ctx.lineJoin = "round";
          ctx.beginPath();
          ctx.moveTo(a.points[0].x * width, a.points[0].y * height);
          for (const pt of a.points.slice(1)) ctx.lineTo(pt.x * width, pt.y * height);
          ctx.stroke();
          ctx.restore();
        }
      }
    },
    [activeIdx, visualPages]
  );

  const loadPdfBytes = useCallback(
    async (bytes: Uint8Array, filename: string, append = false) => {
      setBusy(true);
      try {
        const pdfjs = await getPdfJs();
        const pdfJsDoc = await pdfjs.getDocument({ data: bytes.slice() }).promise;
        const docId = uid();
        sourceDocsRef.current.set(docId, { id: docId, name: filename, bytes, pdfJsDoc });

        const builtPages: VisualPageState[] = [];
        const maxPages = Math.min(pdfJsDoc.numPages, 60);
        for (let i = 1; i <= maxPages; i++) {
          const page = await pdfJsDoc.getPage(i);
          const vp1 = page.getViewport({ scale: 1 });
          const vpThumb = page.getViewport({ scale: 0.28 });
          const c = document.createElement("canvas");
          c.width = vpThumb.width;
          c.height = vpThumb.height;
          await page.render({ canvas: c, canvasContext: c.getContext("2d")!, viewport: vpThumb }).promise;
          builtPages.push({
            pageUid: uid(),
            sourceDocId: docId,
            origIndex: i - 1,
            rotation: 0,
            thumbUrl: c.toDataURL("image/jpeg", 0.78),
            pageWidthPt: vp1.width,
            pageHeightPt: vp1.height,
            annotations: [],
          });
        }

        if (append) {
          setVisualPages((prev) => [...prev, ...builtPages]);
          setHasUnsaved(true);
          notify(`Added ${builtPages.length} page(s) from ${filename}`);
        } else {
          setDocName(filename.replace(/\.pdf$/i, ""));
          setVisualPages(builtPages);
          setActiveIdx(0);
          setSelectedAnnId(null);
          setRedoStack([]);
          setHasUnsaved(false);
          if (typeof window !== "undefined" && window.innerWidth < 640 && builtPages[0]) {
            const fit = Math.max(0.48, Math.min(0.85, (window.innerWidth - 28) / Math.max(300, builtPages[0].pageWidthPt)));
            setZoom(Number(fit.toFixed(2)));
          }
          setStatusText(`${builtPages.length} pages · Runs in this browser · nothing uploaded`);
        }
      } catch (e) {
        notify(`Could not open PDF: ${(e as Error).message}`);
      } finally {
        setBusy(false);
      }
    },
    [notify, setStatusText]
  );

  const loadSampleResearchPdf = async () => {
    const doc = await PDFDocument.create();
    const bold = await doc.embedFont(StandardFonts.HelveticaBold);
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const italic = await doc.embedFont(StandardFonts.HelveticaOblique);

    const p1 = doc.addPage([595, 842]);
    p1.drawText("Research Paper", { x: 210, y: 765, size: 22, font: bold, color: rgb(0.05, 0.22, 0.62) });
    p1.drawText("A look at local-first browser utilities for modern students", { x: 112, y: 730, size: 13.5, font: bold, color: rgb(0.05, 0.22, 0.62) });
    p1.drawText("Alex Rivera — Department of Computer Science", { x: 175, y: 706, size: 10.5, font: italic, color: rgb(0.32, 0.34, 0.4) });
    p1.drawText("Abstract", { x: 56, y: 662, size: 12, font: bold, color: rgb(0.05, 0.22, 0.62) });
    p1.drawText("This paper examines how students edit PDFs, resumes, and lab reports locally in the browser.", { x: 56, y: 642, size: 10.5, font, color: rgb(0.14, 0.14, 0.17) });
    p1.drawText("Click ANY outlined word or line on this page to replace it cleanly using the Text panel on the right.", { x: 56, y: 625, size: 10.5, font, color: rgb(0.14, 0.14, 0.17) });
    p1.drawText("Pages with black redactions are automatically flattened into images on export so hidden text is gone.", { x: 56, y: 608, size: 10.5, font, color: rgb(0.14, 0.14, 0.17) });
    p1.drawText("1. Introduction", { x: 56, y: 566, size: 12, font: bold, color: rgb(0.05, 0.22, 0.62) });
    p1.drawText("Mellokit runs 100% locally with zero uploads, auto-matching your document font, size, and color.", { x: 56, y: 546, size: 10.5, font, color: rgb(0.14, 0.14, 0.17) });

    const p2 = doc.addPage([595, 842]);
    p2.drawText("2. Page Organization & Export", { x: 56, y: 765, size: 14, font: bold, color: rgb(0.05, 0.22, 0.62) });
    p2.drawText("Use the left sidebar to rotate, reorder, insert blank pages, or merge pages from another PDF.", { x: 56, y: 735, size: 10.5, font, color: rgb(0.14, 0.14, 0.17) });

    const bytes = await doc.save();
    await loadPdfBytes(bytes, "research-paper-sample.pdf", false);
  };

  useEffect(() => {
    const f = consumePendingFile();
    if (f) {
      void f.arrayBuffer().then((ab) => loadPdfBytes(new Uint8Array(ab), f.name, false));
    }
  }, [consumePendingFile, loadPdfBytes]);

  // Render active PDF page + extract visible editable text blocks
  useEffect(() => {
    const pg = visualPages[activeIdx];
    if (!pg) return;
    let cancelled = false;
    (async () => {
      const canvas = pageCanvasRef.current;
      const overlay = overlayCanvasRef.current;
      if (!canvas || !overlay) return;

      if (!pg.sourceDocId || pg.origIndex === -1) {
        canvas.width = Math.round(pg.pageWidthPt * zoom);
        canvas.height = Math.round(pg.pageHeightPt * zoom);
        overlay.width = canvas.width;
        overlay.height = canvas.height;
        const ctx = canvas.getContext("2d")!;
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        setPageBlocks([]);
        const ovCtx = overlay.getContext("2d")!;
        ovCtx.clearRect(0, 0, overlay.width, overlay.height);
        drawAnnotationsToCanvas(ovCtx, overlay.width, overlay.height, pg.annotations, pg.pageWidthPt);
        return;
      }

      const entry = sourceDocsRef.current.get(pg.sourceDocId);
      if (!entry) return;
      const pdfjs = await getPdfJs();
      const page = await entry.pdfJsDoc.getPage(pg.origIndex + 1);
      const viewport = page.getViewport({ scale: zoom, rotation: (page.rotate + pg.rotation) % 360 });
      if (cancelled) return;
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      overlay.width = viewport.width;
      overlay.height = viewport.height;
      await page.render({ canvas, canvasContext: canvas.getContext("2d")!, viewport }).promise;
      if (cancelled) return;

      const ovCtx = overlay.getContext("2d")!;
      ovCtx.clearRect(0, 0, overlay.width, overlay.height);
      drawAnnotationsToCanvas(ovCtx, overlay.width, overlay.height, pg.annotations, pg.pageWidthPt);

      const blocks = await extractEditableBlocks(pdfjs, page, pg.rotation, `${pg.pageUid}-r${pg.rotation}`);
      if (!cancelled) setPageBlocks(blocks);
    })();
    return () => {
      cancelled = true;
    };
  }, [visualPages, activeIdx, zoom, drawAnnotationsToCanvas]);

  // Fast overlay-only redraw when annotations mutate (zero PDF re-render flicker!)
  useEffect(() => {
    const pg = visualPages[activeIdx];
    const overlay = overlayCanvasRef.current;
    if (!pg || !overlay || !overlay.width) return;
    const ctx = overlay.getContext("2d")!;
    ctx.clearRect(0, 0, overlay.width, overlay.height);
    drawAnnotationsToCanvas(ctx, overlay.width, overlay.height, pg.annotations, pg.pageWidthPt);
  }, [visualPages, activeIdx, drawAnnotationsToCanvas]);

  const mutateActivePage = useCallback(
    (updater: (p: VisualPageState) => VisualPageState) => {
      setVisualPages((prev) => prev.map((p, i) => (i === activeIdx ? updater(p) : p)));
      setHasUnsaved(true);
    },
    [activeIdx]
  );

  const addAnn = useCallback(
    (ann: PageAnnotation) => {
      mutateActivePage((p) => ({ ...p, annotations: [...p.annotations, ann] }));
      setSelectedAnnId(ann.id);
      setRedoStack([]);
    },
    [mutateActivePage]
  );

  const updateSelectedText = (patch: Partial<TextAnn>) => {
    if (!selectedAnnId) return;
    mutateActivePage((p) => ({
      ...p,
      annotations: p.annotations.map((a) => (a.id === selectedAnnId && a.kind === "text" ? { ...a, ...patch } : a)),
    }));
  };

  const deleteSelected = useCallback(() => {
    if (!selectedAnnId) return;
    mutateActivePage((p) => ({ ...p, annotations: p.annotations.filter((a) => a.id !== selectedAnnId) }));
    setSelectedAnnId(null);
  }, [mutateActivePage, selectedAnnId]);

  const duplicateSelected = () => {
    const pg = visualPages[activeIdx];
    const target = pg?.annotations.find((a) => a.id === selectedAnnId);
    if (!target) return;
    const clone = { ...moveAnnotation(target, 0.02, 0.02), id: uid() };
    if (clone.kind === "text") {
      delete clone.sourceBlockId;
      delete clone.origText;
    }
    addAnn(clone);
  };

  const shiftLayer = (dir: 1 | -1) => {
    if (!selectedAnnId) return;
    mutateActivePage((p) => {
      const idx = p.annotations.findIndex((a) => a.id === selectedAnnId);
      const next = idx + dir;
      if (idx < 0 || next < 0 || next >= p.annotations.length) return p;
      const arr = [...p.annotations];
      [arr[idx], arr[next]] = [arr[next], arr[idx]];
      return { ...p, annotations: arr };
    });
  };

  const handleUndo = useCallback(() => {
    setVisualPages((prev) =>
      prev.map((p, i) => {
        if (i !== activeIdx || !p.annotations.length) return p;
        const last = p.annotations[p.annotations.length - 1];
        setRedoStack((r) => [...r, last]);
        return { ...p, annotations: p.annotations.slice(0, -1) };
      })
    );
    setSelectedAnnId(null);
  }, [activeIdx]);

  const handleRedo = () => {
    if (!redoStack.length) return;
    const item = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    mutateActivePage((p) => ({ ...p, annotations: [...p.annotations, item] }));
  };

  // Keyboard shortcuts
  useEffect(() => {
    if (!visualPages.length) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if ((e.key === "Delete" || e.key === "Backspace") && selectedAnnId) {
        e.preventDefault();
        deleteSelected();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        handleUndo();
      } else if (e.key === "Escape") {
        setSelectedAnnId(null);
        setOpenMenu(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [visualPages.length, selectedAnnId, deleteSelected, handleUndo]);

  // Click an existing outlined PDF text block -> auto-sample colors & open right TEXT inspector!
  const selectExistingBlock = (block: ExtractedTextBlock) => {
    const pg = visualPages[activeIdx];
    if (!pg) return;
    const existing = pg.annotations.find((a): a is TextAnn => a.kind === "text" && a.sourceBlockId === block.id);
    if (existing) {
      setSelectedAnnId(existing.id);
      setTimeout(() => textAreaRef.current?.focus(), 10);
      return;
    }

    const sampled = sampleColorsFromCanvas(pageCanvasRef.current, block);
    const ann: TextAnn = {
      id: uid(),
      kind: "text",
      x: block.x,
      y: block.baselineY,
      text: block.text,
      origText: block.text,
      fontFamily: block.fontFamily,
      size: block.fontSizePt,
      bold: block.isBold,
      italic: block.isItalic,
      underline: false,
      strike: false,
      align: "left",
      color: sampled.inkHex,
      lineHeight: 1.2,
      letterSpacing: 0,
      hasBg: true,
      bgColor: sampled.bgHex,
      sourceBlockId: block.id,
      replaceRect: { x: block.x, y: block.y, w: block.w, h: block.h },
    };
    addAnn(ann);
    setTimeout(() => {
      textAreaRef.current?.focus();
      textAreaRef.current?.select();
    }, 10);
  };

  const getNormPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: (e.clientX - rect.left) / rect.width, y: (e.clientY - rect.top) / rect.height };
  };

  const onOverlayDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    setOpenMenu(null);
    const pos = getNormPos(e);
    const pg = visualPages[activeIdx];
    if (!pg) return;

    if (editorTool === "select") {
      const hit = [...pg.annotations].reverse().find((a) => hitTestAnnotation(a, pos.x, pos.y));
      if (hit) {
        setSelectedAnnId(hit.id);
        e.currentTarget.setPointerCapture(e.pointerId);
        dragMoveRef.current = { id: hit.id, lastX: pos.x, lastY: pos.y };
      } else {
        setSelectedAnnId(null);
      }
      return;
    }

    if (editorTool === "add-text" || editorTool === "edit-text") {
      const hit = [...pg.annotations].reverse().find((a) => a.kind === "text" && hitTestAnnotation(a, pos.x, pos.y));
      if (hit) {
        setSelectedAnnId(hit.id);
        setTimeout(() => textAreaRef.current?.focus(), 10);
        return;
      }
      if (editorTool === "add-text") {
        const ann: TextAnn = {
          id: uid(),
          kind: "text",
          x: pos.x,
          y: pos.y,
          text: "New text",
          fontFamily: "Helvetica",
          size: 12,
          bold: false,
          italic: false,
          underline: false,
          strike: false,
          align: "left",
          color: inkColor,
          lineHeight: 1.2,
          letterSpacing: 0,
          hasBg: false,
          bgColor: "#FFFFFF",
        };
        addAnn(ann);
        setTimeout(() => {
          textAreaRef.current?.focus();
          textAreaRef.current?.select();
        }, 10);
      } else {
        setSelectedAnnId(null);
      }
      return;
    }

    if (editorTool === "check") {
      addAnn({
        id: uid(),
        kind: "check",
        x: pos.x - 0.014,
        y: pos.y - 0.014,
        w: 0.028,
        h: 0.024,
        color: inkColor === "#18181b" ? "#059669" : inkColor,
      });
      return;
    }

    if (editorTool === "signature") {
      if (!sigDataUrl) {
        notify("Draw your signature in the right panel first, then click the page to place it.");
        return;
      }
      addAnn({
        id: uid(),
        kind: "image",
        x: pos.x - 0.11,
        y: pos.y - 0.035,
        w: 0.22,
        h: 0.07,
        color: "#000000",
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
        width: editorTool === "highlight" ? 14 : strokeWidth,
        points: [pos],
      };
    } else if (["redact", "rect", "ellipse", "arrow", "underline", "strike"].includes(editorTool)) {
      e.currentTarget.setPointerCapture(e.pointerId);
      dragBoxRef.current = pos;
    }
  };

  const onOverlayMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const overlay = overlayCanvasRef.current;
    const pg = visualPages[activeIdx];
    if (!overlay || !pg) return;
    const pos = getNormPos(e);

    if (dragMoveRef.current) {
      const dx = pos.x - dragMoveRef.current.lastX;
      const dy = pos.y - dragMoveRef.current.lastY;
      dragMoveRef.current.lastX = pos.x;
      dragMoveRef.current.lastY = pos.y;
      const targetId = dragMoveRef.current.id;
      mutateActivePage((p) => ({
        ...p,
        annotations: p.annotations.map((a) => (a.id === targetId ? moveAnnotation(a, dx, dy) : a)),
      }));
      return;
    }

    if (activeStrokeRef.current) {
      activeStrokeRef.current.points.push(pos);
      const ctx = overlay.getContext("2d")!;
      ctx.clearRect(0, 0, overlay.width, overlay.height);
      drawAnnotationsToCanvas(ctx, overlay.width, overlay.height, [...pg.annotations, activeStrokeRef.current], pg.pageWidthPt);
    } else if (dragBoxRef.current) {
      const s = dragBoxRef.current;
      let preview: PageAnnotation;
      if (editorTool === "arrow" || editorTool === "underline" || editorTool === "strike") {
        preview = { id: "tmp", kind: editorTool, x1: s.x, y1: s.y, x2: pos.x, y2: pos.y, color: inkColor, width: strokeWidth };
      } else {
        preview = {
          id: "tmp",
          kind: editorTool === "rect" ? "rect" : editorTool === "ellipse" ? "ellipse" : "redact",
          x: Math.min(s.x, pos.x),
          y: Math.min(s.y, pos.y),
          w: Math.abs(pos.x - s.x),
          h: Math.abs(pos.y - s.y),
          color: editorTool === "redact" ? "#09090b" : inkColor,
          lineWidth: strokeWidth,
        };
      }
      const ctx = overlay.getContext("2d")!;
      ctx.clearRect(0, 0, overlay.width, overlay.height);
      drawAnnotationsToCanvas(ctx, overlay.width, overlay.height, [...pg.annotations, preview], pg.pageWidthPt);
    }
  };

  const onOverlayUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragMoveRef.current) {
      dragMoveRef.current = null;
      return;
    }
    if (activeStrokeRef.current) {
      if (activeStrokeRef.current.points.length > 1) addAnn(activeStrokeRef.current);
      activeStrokeRef.current = null;
    } else if (dragBoxRef.current) {
      const pos = getNormPos(e);
      const s = dragBoxRef.current;
      if (Math.hypot(pos.x - s.x, pos.y - s.y) > 0.008) {
        if (editorTool === "arrow" || editorTool === "underline" || editorTool === "strike") {
          addAnn({ id: uid(), kind: editorTool, x1: s.x, y1: s.y, x2: pos.x, y2: pos.y, color: inkColor, width: strokeWidth });
        } else {
          addAnn({
            id: uid(),
            kind: editorTool === "rect" ? "rect" : editorTool === "ellipse" ? "ellipse" : "redact",
            x: Math.min(s.x, pos.x),
            y: Math.min(s.y, pos.y),
            w: Math.abs(pos.x - s.x),
            h: Math.abs(pos.y - s.y),
            color: editorTool === "redact" ? "#09090b" : inkColor,
            lineWidth: strokeWidth,
          });
        }
      }
      dragBoxRef.current = null;
    }
  };

  const insertImageStamp = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      addAnn({
        id: uid(),
        kind: "image",
        x: 0.34,
        y: 0.34,
        w: 0.28,
        h: 0.16,
        color: "#000000",
        dataUrl: String(reader.result || ""),
      });
      setEditorTool("select");
      notify(`Inserted ${file.name} — drag to position`);
    };
    reader.readAsDataURL(file);
  };

  const insertBlankPage = () => {
    const blank: VisualPageState = {
      pageUid: uid(),
      sourceDocId: null,
      origIndex: -1,
      rotation: 0,
      thumbUrl: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='120' height='160'><rect width='100%25' height='100%25' fill='white'/></svg>",
      pageWidthPt: 595,
      pageHeightPt: 842,
      annotations: [],
    };
    setVisualPages((prev) => [...prev, blank]);
    setActiveIdx(visualPages.length);
    setHasUnsaved(true);
    notify("Inserted blank page");
  };

  const rotateActivePage = (delta: number) => {
    mutateActivePage((p) => ({ ...p, rotation: (p.rotation + delta + 360) % 360 }));
  };

  const deletePageAt = (idx: number) => {
    if (visualPages.length <= 1) return;
    setVisualPages((prev) => prev.filter((_, i) => i !== idx));
    setActiveIdx((cur) => Math.max(0, cur >= idx ? cur - 1 : cur));
    setSelectedAnnId(null);
    setHasUnsaved(true);
  };

  // Export PDF — permanently flattens any page with redactions into a 2x raster image!
  const exportEditedPdf = async () => {
    if (!visualPages.length) return;
    setBusy(true);
    try {
      const out = await PDFDocument.create();
      const loadedSrcCache = new Map<string, PDFDocument>();
      const fonts = {
        Helvetica: {
          reg: await out.embedFont(StandardFonts.Helvetica),
          bold: await out.embedFont(StandardFonts.HelveticaBold),
          italic: await out.embedFont(StandardFonts.HelveticaOblique),
          boldItalic: await out.embedFont(StandardFonts.HelveticaBoldOblique),
        },
        Times: {
          reg: await out.embedFont(StandardFonts.TimesRoman),
          bold: await out.embedFont(StandardFonts.TimesRomanBold),
          italic: await out.embedFont(StandardFonts.TimesRomanItalic),
          boldItalic: await out.embedFont(StandardFonts.TimesRomanBoldItalic),
        },
        Courier: {
          reg: await out.embedFont(StandardFonts.Courier),
          bold: await out.embedFont(StandardFonts.CourierBold),
          italic: await out.embedFont(StandardFonts.CourierOblique),
          boldItalic: await out.embedFont(StandardFonts.CourierBoldOblique),
        },
      };

      for (const vp of visualPages) {
        const hasRedaction = vp.annotations.some((a) => a.kind === "redact");

        // PERMANENT FLATTENING for pages containing redactions so underlying text is 100% destroyed!
        if (hasRedaction) {
          const flatCanvas = document.createElement("canvas");
          const scale = 2;
          if (vp.sourceDocId && vp.origIndex !== -1) {
            const entry = sourceDocsRef.current.get(vp.sourceDocId);
            if (entry) {
              const p = await entry.pdfJsDoc.getPage(vp.origIndex + 1);
              const viewport = p.getViewport({ scale, rotation: (p.rotate + vp.rotation) % 360 });
              flatCanvas.width = viewport.width;
              flatCanvas.height = viewport.height;
              await p.render({ canvas: flatCanvas, canvasContext: flatCanvas.getContext("2d")!, viewport }).promise;
            }
          } else {
            flatCanvas.width = vp.pageWidthPt * scale;
            flatCanvas.height = vp.pageHeightPt * scale;
            const c = flatCanvas.getContext("2d")!;
            c.fillStyle = "#ffffff";
            c.fillRect(0, 0, flatCanvas.width, flatCanvas.height);
          }
          drawAnnotationsToCanvas(flatCanvas.getContext("2d")!, flatCanvas.width, flatCanvas.height, vp.annotations, vp.pageWidthPt);
          const pngBlob = await new Promise<Blob>((res) => flatCanvas.toBlob((b) => res(b!), "image/png", 1));
          const embeddedPng = await out.embedPng(await pngBlob.arrayBuffer());
          const newPage = out.addPage([vp.pageWidthPt, vp.pageHeightPt]);
          newPage.drawImage(embeddedPng, { x: 0, y: 0, width: vp.pageWidthPt, height: vp.pageHeightPt });
          continue;
        }

        // Vector-preserving copy + crisp overlays for non-redacted pages
        let page;
        if (vp.sourceDocId && vp.origIndex !== -1) {
          let srcPdf = loadedSrcCache.get(vp.sourceDocId);
          if (!srcPdf) {
            const entry = sourceDocsRef.current.get(vp.sourceDocId);
            if (entry) {
              srcPdf = await PDFDocument.load(entry.bytes, { ignoreEncryption: true });
              loadedSrcCache.set(vp.sourceDocId, srcPdf);
            }
          }
          page = srcPdf ? out.addPage((await out.copyPages(srcPdf, [vp.origIndex]))[0]) : out.addPage([vp.pageWidthPt, vp.pageHeightPt]);
        } else {
          page = out.addPage([vp.pageWidthPt, vp.pageHeightPt]);
        }

        if (vp.rotation) {
          page.setRotation(degrees((page.getRotation().angle + vp.rotation) % 360));
        }
        const pw = page.getWidth();
        const ph = page.getHeight();

        for (const ann of vp.annotations) {
          if (ann.kind === "text") {
            const fam = fonts[ann.fontFamily] || fonts.Helvetica;
            const usedFont = ann.bold && ann.italic ? fam.boldItalic : ann.bold ? fam.bold : ann.italic ? fam.italic : fam.reg;
            const [r, g, b] = hexToRgb01(ann.color);
            const lines = ann.text.split("\n");
            const lineStep = ann.size * ann.lineHeight;
            const px = ann.x * pw;
            const py = ph - ann.y * ph;

            if (ann.hasBg) {
              const [br, bg, bb] = hexToRgb01(ann.bgColor);
              const maxW = Math.max(...lines.map((l) => usedFont.widthOfTextAtSize(l.replace(/[^\x20-\x7E]/g, " "), ann.size)), 16);
              if (ann.replaceRect) {
                page.drawRectangle({
                  x: Math.max(0, ann.replaceRect.x * pw - 2),
                  y: Math.max(0, ph - (ann.replaceRect.y + ann.replaceRect.h) * ph - 1.5 - (lines.length - 1) * lineStep),
                  width: Math.max(ann.replaceRect.w * pw, maxW) + 4,
                  height: Math.max(ann.replaceRect.h * ph, lines.length * lineStep) + 3,
                  color: rgb(br, bg, bb),
                });
              } else {
                page.drawRectangle({
                  x: px - 2,
                  y: py - (lines.length - 1) * lineStep - 3,
                  width: maxW + 6,
                  height: lines.length * lineStep + 4,
                  color: rgb(br, bg, bb),
                });
              }
            }

            lines.forEach((ln, idx) => {
              const safe = ln.replace(/[^\x20-\x7E]/g, " ");
              const lw = usedFont.widthOfTextAtSize(safe, ann.size);
              const boxW = ann.replaceRect ? Math.max(ann.replaceRect.w * pw, lw) : lw;
              const drawX = ann.align === "center" ? px + (boxW - lw) / 2 : ann.align === "right" ? px + (boxW - lw) : px;
              const drawY = py - idx * lineStep;
              if (safe.trim()) {
                page.drawText(safe, { x: drawX, y: drawY, size: ann.size, font: usedFont, color: rgb(r, g, b) });
                if (ann.underline) {
                  page.drawLine({ start: { x: drawX, y: drawY - 1.5 }, end: { x: drawX + lw, y: drawY - 1.5 }, thickness: 0.8, color: rgb(r, g, b) });
                }
                if (ann.strike) {
                  page.drawLine({ start: { x: drawX, y: drawY + ann.size * 0.3 }, end: { x: drawX + lw, y: drawY + ann.size * 0.3 }, thickness: 0.8, color: rgb(r, g, b) });
                }
              }
            });
          } else if (ann.kind === "rect") {
            const [r, g, b] = hexToRgb01(ann.color);
            page.drawRectangle({ x: ann.x * pw, y: ph - (ann.y + ann.h) * ph, width: ann.w * pw, height: ann.h * ph, borderColor: rgb(r, g, b), borderWidth: ann.lineWidth });
          } else if (ann.kind === "ellipse") {
            const [r, g, b] = hexToRgb01(ann.color);
            page.drawEllipse({ x: (ann.x + ann.w / 2) * pw, y: ph - (ann.y + ann.h / 2) * ph, xScale: (ann.w / 2) * pw, yScale: (ann.h / 2) * ph, borderColor: rgb(r, g, b), borderWidth: ann.lineWidth });
          } else if (ann.kind === "arrow" || ann.kind === "underline" || ann.kind === "strike") {
            const [r, g, b] = hexToRgb01(ann.color);
            const y2 = ann.kind === "arrow" ? ann.y2 : ann.y1;
            page.drawLine({ start: { x: ann.x1 * pw, y: ph - ann.y1 * ph }, end: { x: ann.x2 * pw, y: ph - y2 * ph }, thickness: ann.width, color: rgb(r, g, b) });
          } else if (ann.kind === "check") {
            const [r, g, b] = hexToRgb01(ann.color);
            const x = ann.x * pw, y = ph - (ann.y + ann.h) * ph, w = ann.w * pw, h = ann.h * ph;
            page.drawLine({ start: { x: x + w * 0.15, y: y + h * 0.45 }, end: { x: x + w * 0.42, y: y + h * 0.15 }, thickness: 2.2, color: rgb(r, g, b) });
            page.drawLine({ start: { x: x + w * 0.42, y: y + h * 0.15 }, end: { x: x + w * 0.88, y: y + h * 0.82 }, thickness: 2.2, color: rgb(r, g, b) });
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
                thickness: ann.kind === "highlight" ? 13 : ann.width,
                color: rgb(r, g, b),
                opacity: ann.kind === "highlight" ? 0.36 : 1,
              });
            }
          }
        }
      }

      const bytes = await out.save({ useObjectStreams: true });
      const blob = new Blob([bytes as unknown as BlobPart], { type: "application/pdf" });
      const filename = `${docName || "document"}-edited.pdf`;
      await addTrayFile(blob, filename, tool.slug);
      downloadBlob(blob, filename);
      setHasUnsaved(false);
      notify(`Exported ${filename} (${formatBytes(blob.size)})`);
    } catch (e) {
      notify(`Export failed: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  // ======================== EMPTY DROP STATE ========================
  if (!visualPages.length) {
    return (
      <div className={styles.dropCenter}>
        <div
          className={styles.dropBox}
          data-dragging={dragging}
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const f = e.dataTransfer.files?.[0];
            if (f) void f.arrayBuffer().then((ab) => loadPdfBytes(new Uint8Array(ab), f.name, false));
          }}
        >
          <Upload size={30} style={{ color: "var(--accent-brand)" }} />
          <div className={styles.dropBoxTitle}>Drop any PDF to edit existing text, annotate, redact &amp; organize</div>
          <div className={styles.dropBoxSub}>
            Every editable line is outlined automatically so you can click words to replace them with auto-matched font, size &amp; background color — 100% locally in your browser.
          </div>
          <div className={styles.toolbarGroup}>
            <label className="mk-btn mk-btn--primary mk-btn--lg" style={{ cursor: "pointer" }}>
              <Upload size={15} /> Open PDF File
              <input
                type="file"
                accept="application/pdf,.pdf"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void f.arrayBuffer().then((ab) => loadPdfBytes(new Uint8Array(ab), f.name, false));
                }}
              />
            </label>
            <button type="button" className="mk-btn mk-btn--lg" onClick={loadSampleResearchPdf}>
              <FilePlus2 size={15} /> Try Interactive Sample
            </button>
          </div>
        </div>
      </div>
    );
  }

  const activePage = visualPages[activeIdx];
  const selectedAnn = activePage?.annotations.find((a) => a.id === selectedAnnId) || null;
  const selectedBounds = selectedAnn ? getAnnBounds(selectedAnn, activePage?.pageWidthPt, activePage?.pageHeightPt) : null;

  return (
    <div className={ed.studio}>
      {/* HONEST DISMISSIBLE BANNER */}
      {showNotice && (
        <div className={ed.noticeBanner} role="note">
          <div className={ed.noticeLeft}>
            <Lightbulb size={15} style={{ flexShrink: 0 }} />
            <span>
              Editing existing text is a visual replacement: the old words are covered and your new text is drawn on top. Pages with redactions are flattened into images, so the hidden content is really gone.
            </span>
          </div>
          <button type="button" className={ed.noticeClose} aria-label="Dismiss notice" onClick={() => setShowNotice(false)}>
            <X size={14} />
          </button>
        </div>
      )}

      {/* ROW 1: MENU & VIEW BAR */}
      <div className={ed.menuBar}>
        <div className={ed.menuLeft}>
          <div className={ed.menuWrap}>
            <button type="button" className={ed.menuTrigger} aria-expanded={openMenu === "file"} onClick={() => setOpenMenu((m) => (m === "file" ? null : "file"))}>
              File
            </button>
            {openMenu === "file" && (
              <div className={ed.menuDropdown}>
                <label>
                  <span>Open PDF...</span>
                  <input type="file" accept="application/pdf,.pdf" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; setOpenMenu(null); if (f) void f.arrayBuffer().then((ab) => loadPdfBytes(new Uint8Array(ab), f.name, false)); }} />
                </label>
                <label>
                  <span>Add pages from PDF...</span>
                  <input type="file" accept="application/pdf,.pdf" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; setOpenMenu(null); if (f) void f.arrayBuffer().then((ab) => loadPdfBytes(new Uint8Array(ab), f.name, true)); }} />
                </label>
                <div className={ed.menuSep} />
                <button type="button" onClick={() => { setOpenMenu(null); void exportEditedPdf(); }}>Export PDF</button>
              </div>
            )}
          </div>

          <div className={ed.menuWrap}>
            <button type="button" className={ed.menuTrigger} aria-expanded={openMenu === "edit"} onClick={() => setOpenMenu((m) => (m === "edit" ? null : "edit"))}>
              Edit
            </button>
            {openMenu === "edit" && (
              <div className={ed.menuDropdown}>
                <button type="button" disabled={!activePage?.annotations.length} onClick={() => { setOpenMenu(null); handleUndo(); }}>Undo <span>Ctrl+Z</span></button>
                <button type="button" disabled={!redoStack.length} onClick={() => { setOpenMenu(null); handleRedo(); }}>Redo</button>
                <div className={ed.menuSep} />
                <button type="button" disabled={!selectedAnn} onClick={() => { setOpenMenu(null); duplicateSelected(); }}>Duplicate selected</button>
                <button type="button" disabled={!selectedAnn} onClick={() => { setOpenMenu(null); deleteSelected(); }}>Delete selected <span>Del</span></button>
              </div>
            )}
          </div>

          <div className={ed.menuWrap}>
            <button type="button" className={ed.menuTrigger} aria-expanded={openMenu === "view"} onClick={() => setOpenMenu((m) => (m === "view" ? null : "view"))}>
              View
            </button>
            {openMenu === "view" && (
              <div className={ed.menuDropdown}>
                <button type="button" onClick={() => { setZoom((z) => Math.min(2.2, +(z + 0.15).toFixed(2))); setOpenMenu(null); }}>Zoom In</button>
                <button type="button" onClick={() => { setZoom((z) => Math.max(0.6, +(z - 0.15).toFixed(2))); setOpenMenu(null); }}>Zoom Out</button>
                <button type="button" onClick={() => { setZoom(1.15); setOpenMenu(null); }}>Fit Width (115%)</button>
                <div className={ed.menuSep} />
                <button type="button" onClick={() => { setShowTextBoxes((v) => !v); setOpenMenu(null); }}>
                  {showTextBoxes ? "Hide editable text outlines" : "Show editable text outlines"}
                </button>
              </div>
            )}
          </div>

          <div className={ed.menuWrap}>
            <button type="button" className={ed.menuTrigger} aria-expanded={openMenu === "page"} onClick={() => setOpenMenu((m) => (m === "page" ? null : "page"))}>
              Page
            </button>
            {openMenu === "page" && (
              <div className={ed.menuDropdown}>
                <button type="button" onClick={() => { rotateActivePage(-90); setOpenMenu(null); }}>Rotate Left 90°</button>
                <button type="button" onClick={() => { rotateActivePage(90); setOpenMenu(null); }}>Rotate Right 90°</button>
                <div className={ed.menuSep} />
                <button type="button" onClick={() => { insertBlankPage(); setOpenMenu(null); }}>Insert Blank Page</button>
                <button type="button" disabled={visualPages.length <= 1} onClick={() => { deletePageAt(activeIdx); setOpenMenu(null); }}>Delete Current Page</button>
              </div>
            )}
          </div>

          <div className={ed.sep} />

          <button type="button" className={ed.iconToolBtn} aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!activePage?.annotations.length} onClick={handleUndo}>
            <Undo2 size={14} />
          </button>
          <button type="button" className={ed.iconToolBtn} aria-label="Redo" title="Redo" disabled={!redoStack.length} onClick={handleRedo}>
            <Redo2 size={14} />
          </button>

          <div className={ed.sep} />

          <button type="button" className={ed.iconToolBtn} aria-label="Zoom out" title="Zoom out" onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.15).toFixed(2)))}>
            <ZoomOut size={14} />
          </button>
          <span style={{ fontSize: 12, fontWeight: 700, minWidth: 42, textAlign: "center" }}>{Math.round(zoom * 100)}%</span>
          <button type="button" className={ed.iconToolBtn} aria-label="Zoom in" title="Zoom in" onClick={() => setZoom((z) => Math.min(2.2, +(z + 0.15).toFixed(2)))}>
            <ZoomIn size={14} />
          </button>
          <button type="button" className={ed.iconToolBtn} aria-label="Reset zoom" title="Fit width (115%)" onClick={() => setZoom(1.15)}>
            <Maximize2 size={13} />
          </button>
        </div>

        <div className={ed.menuRight}>
          <label className="mk-btn mk-btn--sm" style={{ cursor: "pointer" }} title="Open another PDF">
            <Upload size={13} /> Open PDF
            <input type="file" accept="application/pdf,.pdf" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void f.arrayBuffer().then((ab) => loadPdfBytes(new Uint8Array(ab), f.name, false)); }} />
          </label>
          <button type="button" className="mk-btn mk-btn--primary mk-btn--sm" disabled={busy} onClick={exportEditedPdf}>
            <Download size={13} /> {busy ? "Exporting..." : "Export PDF"}
          </button>
        </div>
      </div>

      {/* ROW 2: CRISP ICON TOOL STRIP */}
      <div className={ed.toolStrip} role="toolbar" aria-label="PDF Editor Tools">
        <div className={ed.toolCluster}>
          {(
            [
              ["select", "Select / Move", MousePointer2],
              ["edit-text", "Edit existing text", TypeIcon],
              ["add-text", "Add new text", FilePlus2],
              ["highlight", "Highlight", Highlighter],
              ["draw", "Freehand pen", Pen],
              ["underline", "Underline", Underline],
              ["strike", "Strikethrough", Strikethrough],
              ["rect", "Rectangle box", Square],
              ["ellipse", "Circle / Ellipse", Circle],
              ["arrow", "Pointer arrow", MoveRight],
              ["check", "Checkmark stamp", Check],
              ["signature", "Signature stamp", PenTool],
              ["redact", "Permanent redact", Minus],
            ] as const
          ).map(([id, title, Icon]) => (
            <button
              key={id}
              type="button"
              className={ed.iconToolBtn}
              aria-pressed={editorTool === id}
              aria-label={title}
              title={title}
              onClick={() => setEditorTool(id)}
            >
              <Icon size={15} />
              {id === "edit-text" && <span>Edit Text</span>}
            </button>
          ))}

          <div className={ed.sep} />

          <label className={ed.iconToolBtn} style={{ cursor: "pointer" }} aria-label="Insert image" title="Insert image or logo">
            <ImageIcon size={15} />
            <input type="file" accept="image/*" className="sr-only" onChange={(e) => { if (e.target.files?.[0]) insertImageStamp(e.target.files[0]); e.target.value = ""; }} />
          </label>

          <div className={ed.sep} />
          <span className={ed.modeHint}>{MODE_LABELS[editorTool].hint}</span>
        </div>
      </div>

      {/* 3-PANE STUDIO WORKSPACE */}
      <div className={ed.workspace}>
        {/* LEFT RAIL: PAGES */}
        <aside className={ed.thumbRail} aria-label="PDF Pages">
          <div className={ed.railHeader}>
            <span className={ed.railTitle}>Pages · {visualPages.length}</span>
            <div className={ed.railHeaderBtns}>
              <button type="button" title="Rotate page counter-clockwise" aria-label="Rotate page left" onClick={() => rotateActivePage(-90)}>
                <RotateCcw size={13} />
              </button>
              <button type="button" title="Rotate page clockwise" aria-label="Rotate page right" onClick={() => rotateActivePage(90)}>
                <RotateCw size={13} />
              </button>
              <button type="button" title="Delete active page" aria-label="Delete active page" disabled={visualPages.length <= 1} onClick={() => deletePageAt(activeIdx)}>
                <Trash2 size={13} />
              </button>
            </div>
          </div>

          <div className={ed.thumbScroll}>
            {visualPages.map((pg, idx) => (
              <div
                key={pg.pageUid}
                className={ed.thumbCard}
                data-active={idx === activeIdx}
                role="button"
                tabIndex={0}
                aria-label={`Select page ${idx + 1}`}
                onClick={() => { setActiveIdx(idx); setSelectedAnnId(null); }}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { setActiveIdx(idx); setSelectedAnnId(null); } }}
              >
                <div className={ed.thumbImgWrap}>
                  <img src={pg.thumbUrl} alt={`Page ${idx + 1}`} style={{ transform: `rotate(${pg.rotation}deg)` }} />
                </div>
                <div className={ed.thumbMeta}>
                  <div>
                    <strong>{idx + 1}</strong>
                    {pg.annotations.length > 0 && (
                      <span className={ed.thumbEditBadge}> · {pg.annotations.length} {pg.annotations.length === 1 ? "edit" : "edits"}</span>
                    )}
                  </div>
                  <div className={ed.thumbActions}>
                    <button type="button" aria-label="Move page up" disabled={idx === 0} onClick={(e) => { e.stopPropagation(); setVisualPages((p) => { const n = [...p]; [n[idx - 1], n[idx]] = [n[idx], n[idx - 1]]; return n; }); setActiveIdx(idx - 1); }}>
                      <ArrowUp size={11} />
                    </button>
                    <button type="button" aria-label="Move page down" disabled={idx === visualPages.length - 1} onClick={(e) => { e.stopPropagation(); setVisualPages((p) => { const n = [...p]; [n[idx + 1], n[idx]] = [n[idx], n[idx + 1]]; return n; }); setActiveIdx(idx + 1); }}>
                      <ArrowDown size={11} />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className={ed.railFooter}>
            <button type="button" className={ed.railFooterBtn} onClick={insertBlankPage}>
              <FilePlus2 size={13} /> Insert blank page
            </button>
            <label className={ed.railFooterBtn}>
              <FileUp size={13} /> Add pages from PDF...
              <input
                type="file"
                accept="application/pdf,.pdf"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void f.arrayBuffer().then((ab) => loadPdfBytes(new Uint8Array(ab), f.name, true));
                  e.target.value = "";
                }}
              />
            </label>
          </div>
        </aside>

        {/* CENTER STAGE: INTERACTIVE PDF PAGE */}
        <div className={ed.canvasStage}>
          <div className={ed.pageFrame}>
            <canvas ref={pageCanvasRef} style={{ display: "block" }} />
            <canvas
              ref={overlayCanvasRef}
              style={{
                position: "absolute",
                inset: 0,
                cursor: editorTool === "select" ? "default" : editorTool === "add-text" || editorTool === "edit-text" ? "text" : "crosshair",
                touchAction: "none",
              }}
              onPointerDown={onOverlayDown}
              onPointerMove={onOverlayMove}
              onPointerUp={onOverlayUp}
            />

            {/* ALWAYS-VISIBLE OUTLINED EXISTING TEXT BLOCKS (in Edit existing text mode!) */}
            {editorTool === "edit-text" && showTextBoxes && pageBlocks.length > 0 && (
              <div className={ed.textLayer} aria-label="Editable PDF text blocks">
                {pageBlocks.map((block) => {
                  const editedAnn = activePage?.annotations.find(
                    (a): a is TextAnn => a.kind === "text" && a.sourceBlockId === block.id
                  );
                  const isSel = Boolean(editedAnn && editedAnn.id === selectedAnnId);
                  return (
                    <button
                      key={block.id}
                      type="button"
                      className={ed.textLineHit}
                      data-edited={Boolean(editedAnn)}
                      data-selected={isSel}
                      title={`Click to edit: "${editedAnn ? editedAnn.text : block.text}"`}
                      aria-label={`Edit PDF text: ${block.text}`}
                      style={{
                        left: `${Math.max(0, block.x * 100 - 0.15)}%`,
                        top: `${Math.max(0, block.y * 100 - 0.12)}%`,
                        width: `${Math.min(100, block.w * 100 + 0.35)}%`,
                        height: `${Math.min(100, block.h * 100 + 0.25)}%`,
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        selectExistingBlock(block);
                      }}
                    />
                  );
                })}
              </div>
            )}

            {/* CRISP CORNER SELECTION HANDLES AROUND SELECTED ITEM */}
            {selectedBounds && (
              <div
                className={ed.selBox}
                style={{
                  left: `${Math.max(0, selectedBounds.x * 100 - 0.2)}%`,
                  top: `${Math.max(0, selectedBounds.y * 100 - 0.15)}%`,
                  width: `${Math.min(100, selectedBounds.w * 100 + 0.45)}%`,
                  height: `${Math.min(100, selectedBounds.h * 100 + 0.35)}%`,
                }}
              >
                <span className={ed.selHandle} style={{ left: -4, top: -4 }} />
                <span className={ed.selHandle} style={{ right: -4, top: -4 }} />
                <span className={ed.selHandle} style={{ left: -4, bottom: -4 }} />
                <span className={ed.selHandle} style={{ right: -4, bottom: -4 }} />
              </div>
            )}
          </div>
        </div>

        {/* RIGHT PANEL: PRO TEXT & PROPERTIES INSPECTOR */}
        <aside className={ed.propPanel} aria-label="Text and Tool Inspector">
          {selectedAnn && selectedAnn.kind === "text" ? (
            <>
              <div className={ed.inspHeader}>
                <span className={ed.inspTitle}>Text</span>
                <div className={ed.inspActionRow}>
                  <button type="button" title="Bring forward" aria-label="Bring forward" onClick={() => shiftLayer(1)}>
                    <ArrowUp size={13} />
                  </button>
                  <button type="button" title="Send backward" aria-label="Send backward" onClick={() => shiftLayer(-1)}>
                    <ArrowDown size={13} />
                  </button>
                  <button type="button" title="Duplicate text" aria-label="Duplicate text" onClick={duplicateSelected}>
                    <Copy size={13} />
                  </button>
                  <button type="button" title="Delete text edit" aria-label="Delete text edit" onClick={deleteSelected}>
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>

              <div className={ed.inspBody}>
                <div>
                  <label className={ed.fieldLabel} htmlFor="pdf-inspector-text">Text</label>
                  <textarea
                    id="pdf-inspector-text"
                    ref={textAreaRef}
                    className={ed.textAreaInput}
                    value={selectedAnn.text}
                    placeholder="Type replacement text (leave blank to erase)..."
                    onChange={(e) => updateSelectedText({ text: e.target.value })}
                  />
                </div>

                <div className={ed.twoColFields}>
                  <div>
                    <label className={ed.fieldLabel} htmlFor="pdf-insp-font">Font</label>
                    <select
                      id="pdf-insp-font"
                      className={ed.inspSelect}
                      value={selectedAnn.fontFamily}
                      onChange={(e) => updateSelectedText({ fontFamily: e.target.value as PdfFontKey })}
                    >
                      <option value="Helvetica">Helvetica (sans-serif)</option>
                      <option value="Times">Times Roman (serif)</option>
                      <option value="Courier">Courier (mono)</option>
                    </select>
                  </div>
                  <div>
                    <label className={ed.fieldLabel} htmlFor="pdf-insp-size">Size (pt)</label>
                    <input
                      id="pdf-insp-size"
                      type="number"
                      step={0.5}
                      min={6}
                      max={72}
                      className={ed.inspInput}
                      value={selectedAnn.size}
                      onChange={(e) => updateSelectedText({ size: Math.max(6, Number(e.target.value) || 10) })}
                    />
                  </div>
                </div>

                <div className={ed.styleToggleRow}>
                  <div className={ed.styleBtnGroup} role="group" aria-label="Text styles">
                    <button type="button" className={ed.styleBtn} aria-pressed={selectedAnn.bold} aria-label="Bold" onClick={() => updateSelectedText({ bold: !selectedAnn.bold })}>
                      <Bold size={13} />
                    </button>
                    <button type="button" className={ed.styleBtn} aria-pressed={selectedAnn.italic} aria-label="Italic" onClick={() => updateSelectedText({ italic: !selectedAnn.italic })}>
                      <Italic size={13} />
                    </button>
                    <button type="button" className={ed.styleBtn} aria-pressed={selectedAnn.underline} aria-label="Underline" onClick={() => updateSelectedText({ underline: !selectedAnn.underline })}>
                      <Underline size={13} />
                    </button>
                    <button type="button" className={ed.styleBtn} aria-pressed={selectedAnn.strike} aria-label="Strikethrough" onClick={() => updateSelectedText({ strike: !selectedAnn.strike })}>
                      <Strikethrough size={13} />
                    </button>
                  </div>

                  <div className={ed.styleBtnGroup} role="group" aria-label="Text alignment">
                    <button type="button" className={ed.styleBtn} aria-pressed={selectedAnn.align === "left"} aria-label="Align left" onClick={() => updateSelectedText({ align: "left" })}>
                      <AlignLeft size={13} />
                    </button>
                    <button type="button" className={ed.styleBtn} aria-pressed={selectedAnn.align === "center"} aria-label="Align center" onClick={() => updateSelectedText({ align: "center" })}>
                      <AlignCenter size={13} />
                    </button>
                    <button type="button" className={ed.styleBtn} aria-pressed={selectedAnn.align === "right"} aria-label="Align right" onClick={() => updateSelectedText({ align: "right" })}>
                      <AlignRight size={13} />
                    </button>
                  </div>
                </div>

                <div className={ed.colorHexRow}>
                  <label className={ed.swatchBtn} style={{ background: selectedAnn.color }} title="Text color">
                    <input type="color" value={selectedAnn.color} aria-label="Text color picker" onChange={(e) => updateSelectedText({ color: e.target.value.toUpperCase() })} />
                  </label>
                  <input
                    className={ed.inspInput}
                    style={{ fontFamily: "var(--font-mono)" }}
                    value={selectedAnn.color}
                    aria-label="Text color hex"
                    onChange={(e) => updateSelectedText({ color: e.target.value })}
                  />
                </div>

                <div>
                  <div className={ed.fieldLabel}>
                    <span>Line spacing</span>
                    <span style={{ fontFamily: "var(--font-mono)" }}>{selectedAnn.lineHeight.toFixed(1)}</span>
                  </div>
                  <input
                    type="range"
                    className="mk-range"
                    min={0.9}
                    max={2.4}
                    step={0.1}
                    value={selectedAnn.lineHeight}
                    aria-label="Line spacing"
                    onChange={(e) => updateSelectedText({ lineHeight: Number(e.target.value) })}
                  />
                </div>

                <div>
                  <div className={ed.fieldLabel}>
                    <span>Letter spacing</span>
                    <span style={{ fontFamily: "var(--font-mono)" }}>{selectedAnn.letterSpacing.toFixed(1)}</span>
                  </div>
                  <input
                    type="range"
                    className="mk-range"
                    min={-1}
                    max={6}
                    step={0.2}
                    value={selectedAnn.letterSpacing}
                    aria-label="Letter spacing"
                    onChange={(e) => updateSelectedText({ letterSpacing: Number(e.target.value) })}
                  />
                </div>

                <div>
                  <label className={ed.checkboxRow}>
                    <input
                      type="checkbox"
                      checked={selectedAnn.hasBg}
                      onChange={(e) => updateSelectedText({ hasBg: e.target.checked })}
                    />
                    <span>Background box</span>
                  </label>
                  {selectedAnn.hasBg && (
                    <div className={ed.colorHexRow} style={{ marginTop: 7 }}>
                      <label className={ed.swatchBtn} style={{ background: selectedAnn.bgColor }} title="Background box color">
                        <input type="color" value={selectedAnn.bgColor} aria-label="Background color picker" onChange={(e) => updateSelectedText({ bgColor: e.target.value.toUpperCase() })} />
                      </label>
                      <input
                        className={ed.inspInput}
                        style={{ fontFamily: "var(--font-mono)" }}
                        value={selectedAnn.bgColor}
                        aria-label="Background color hex"
                        onChange={(e) => updateSelectedText({ bgColor: e.target.value })}
                      />
                    </div>
                  )}
                </div>

                {selectedAnn.origText && (
                  <div className={ed.visualWarnCard}>
                    <div style={{ display: "flex", gap: 6, alignItems: "flex-start" }}>
                      <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: 2 }} />
                      <div>
                        <strong>Visual replacement.</strong> The original text (&ldquo;{selectedAnn.origText.slice(0, 42)}{selectedAnn.origText.length > 42 ? "…" : ""}&rdquo;) is covered by a box in the page&apos;s background colour. Use <strong>Redact</strong> to permanently flatten &amp; erase sensitive content.
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              <div className={ed.inspHeader}>
                <span className={ed.inspTitle}>{MODE_LABELS[editorTool].name}</span>
                {selectedAnn && (
                  <div className={ed.inspActionRow}>
                    <button type="button" title="Duplicate" aria-label="Duplicate selected" onClick={duplicateSelected}><Copy size={13} /></button>
                    <button type="button" title="Delete" aria-label="Delete selected" onClick={deleteSelected}><Trash2 size={13} /></button>
                  </div>
                )}
              </div>

              <div className={ed.inspBody}>
                {editorTool === "edit-text" && (
                  <div className={ed.visualWarnCard} style={{ background: "var(--accent-brand-soft)", borderColor: "var(--accent-brand-border)", color: "var(--fg-primary)" }}>
                    <strong>{pageBlocks.length} editable text blocks</strong> detected on Page {activeIdx + 1}. Click any outlined word or line on the PDF to edit its text, font, size, color, and spacing right here.
                  </div>
                )}

                <div>
                  <div className={ed.fieldLabel}>Ink Color</div>
                  <div className={ed.colorSwatches}>
                    {QUICK_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        className={ed.colorDot}
                        style={{ background: c }}
                        data-active={inkColor === c}
                        aria-label={`Color ${c}`}
                        onClick={() => setInkColor(c)}
                      />
                    ))}
                    <label className={ed.swatchBtn} style={{ width: 24, height: 24, borderRadius: 999, background: inkColor }} title="Custom color">
                      <input type="color" value={inkColor} aria-label="Custom ink color" onChange={(e) => setInkColor(e.target.value)} />
                    </label>
                  </div>
                </div>

                <div>
                  <div className={ed.fieldLabel}>
                    <span>Stroke Width</span>
                    <span style={{ fontFamily: "var(--font-mono)" }}>{strokeWidth}px</span>
                  </div>
                  <input type="range" className="mk-range" min={1} max={10} step={0.5} value={strokeWidth} aria-label="Stroke width" onChange={(e) => setStrokeWidth(Number(e.target.value))} />
                </div>

                {editorTool === "signature" && (
                  <div>
                    <div className={ed.fieldLabel}>Draw Signature Stamp</div>
                    <canvas
                      ref={sigRef}
                      width={320}
                      height={105}
                      className={ed.sigPad}
                      onPointerDown={(e) => {
                        drawingSigRef.current = true;
                        const ctx = sigRef.current!.getContext("2d")!;
                        const rect = sigRef.current!.getBoundingClientRect();
                        ctx.strokeStyle = "#18181b";
                        ctx.lineWidth = 2.4;
                        ctx.lineCap = "round";
                        ctx.beginPath();
                        ctx.moveTo(((e.clientX - rect.left) * 320) / rect.width, ((e.clientY - rect.top) * 105) / rect.height);
                      }}
                      onPointerMove={(e) => {
                        if (!drawingSigRef.current) return;
                        const ctx = sigRef.current!.getContext("2d")!;
                        const rect = sigRef.current!.getBoundingClientRect();
                        ctx.lineTo(((e.clientX - rect.left) * 320) / rect.width, ((e.clientY - rect.top) * 105) / rect.height);
                        ctx.stroke();
                      }}
                      onPointerUp={() => {
                        drawingSigRef.current = false;
                        if (sigRef.current) setSigDataUrl(sigRef.current.toDataURL("image/png"));
                      }}
                    />
                    <div className={styles.toolbarGroup} style={{ marginTop: 6 }}>
                      <button type="button" className="mk-btn mk-btn--sm" onClick={() => { sigRef.current?.getContext("2d")?.clearRect(0, 0, 320, 105); setSigDataUrl(""); }}>Clear</button>
                      <span style={{ fontSize: 11.5, color: "var(--fg-tertiary)" }}>{sigDataUrl ? "Ready — click page" : "Sign above"}</span>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}

          {/* PAGE EDITS LIST */}
          <div className={ed.annListSection}>
            <span className={ed.inspTitle}>Page {activeIdx + 1} Edits ({activePage?.annotations.length || 0})</span>
            {!activePage?.annotations.length ? (
              <p style={{ fontSize: 11.5, color: "var(--fg-tertiary)", lineHeight: 1.45 }}>
                No edits on this page yet.
              </p>
            ) : (
              activePage.annotations.map((a, idx) => (
                <div
                  key={a.id}
                  className={ed.annItem}
                  data-selected={a.id === selectedAnnId}
                  onClick={() => setSelectedAnnId(a.id)}
                >
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {idx + 1}. {a.kind === "text" ? (a.text ? `"${a.text}"` : "(erased text)") : a.kind.toUpperCase()}
                  </span>
                  <button
                    type="button"
                    aria-label="Remove edit"
                    onClick={(e) => {
                      e.stopPropagation();
                      mutateActivePage((p) => ({ ...p, annotations: p.annotations.filter((x) => x.id !== a.id) }));
                      if (selectedAnnId === a.id) setSelectedAnnId(null);
                    }}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              ))
            )}
          </div>
        </aside>
      </div>

      {/* BOTTOM EDITOR STATUS BAR */}
      <div className={ed.bottomBar}>
        <div className={ed.bottomLeft}>
          <span>Page {activeIdx + 1} of {visualPages.length}</span>
          <span>Zoom {Math.round(zoom * 100)}%</span>
          <span>{MODE_LABELS[editorTool].name}</span>
          <span>{selectedAnn ? "1 selected" : `${pageBlocks.length} text blocks`}</span>
        </div>
        <div className={ed.bottomRight}>
          <span>{hasUnsaved ? "Unsaved changes" : "Ready"}</span>
          <span>100% local in this browser · nothing uploaded</span>
        </div>
      </div>
    </div>
  );
}
