"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import mammoth from "mammoth";
import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  UnderlineType,
  WidthType,
} from "docx";
import JSZip from "jszip";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Check,
  Copy,
  Download,
  Eraser,
  FileCode2,
  FilePlus2,
  FileText,
  Highlighter,
  ImagePlus,
  IndentDecrease,
  IndentIncrease,
  Italic,
  List,
  ListOrdered,
  Minus,
  Printer,
  Redo2,
  Search,
  Strikethrough,
  Table2,
  Underline,
  Undo2,
  Upload,
  X,
} from "lucide-react";
import type { ToolDefinition } from "@/types/tool";
import { useMellokit } from "@/context/MellokitContext";
import { downloadBlob, downloadText, formatBytes } from "@/lib/storage";
import styles from "./EngineWorkspace.module.scss";
import docStyles from "./DocxEditorWorkspace.module.scss";

type PageSize = "letter" | "a4";
type MarginPreset = "narrow" | "normal" | "wide";
type LineSpacing = "1.0" | "1.15" | "1.5" | "2.0";

interface OutlineItem {
  id: string;
  level: 1 | 2 | 3;
  text: string;
  index: number;
}

const TEMPLATES: Record<string, { label: string; filename: string; html: string }> = {
  essay: {
    label: "APA 7 Essay",
    filename: "apa7-research-essay",
    html: `<h1 style="text-align: center;">The Impact of Local-First Software on Student Privacy</h1>
<p style="text-align: center;">Alex Rivera<br/>Department of Computer Science, State University<br/>CS 304: Human-Computer Interaction</p>
<h2>Abstract</h2>
<p>Modern academic workflows increasingly rely on cloud-based document editors that transmit drafts, lab data, and personal identifiers to remote servers. This paper examines how <strong>local-first browser applications</strong> preserve privacy while delivering responsive editing tools.</p>
<h2>1. Introduction</h2>
<p>Students routinely edit essays, resumes, and lab reports on shared or low-bandwidth campus networks. Processing documents directly on-device eliminates account walls and ensures sensitive work remains under the author's control.</p>
<blockquote>"Local-first software keeps user data on the device first, giving authors full ownership and instant offline availability."</blockquote>
<h2>2. Key Findings</h2>
<ul>
  <li><strong>Zero server latency:</strong> Formatting, word counts, and exports happen instantaneously in memory.</li>
  <li><strong>Offline resilience:</strong> Drafts auto-save to local browser storage even when campus Wi-Fi drops.</li>
  <li><strong>Standard interoperability:</strong> Real <code>.docx</code> and <code>.pdf</code> files export cleanly for LMS submission.</li>
</ul>
<h2>3. Summary Table</h2>
<table>
  <thead>
    <tr><th>Metric</th><th>Cloud Editor</th><th>Local-First Studio</th></tr>
  </thead>
  <tbody>
    <tr><td>Account Required</td><td>Yes</td><td>No</td></tr>
    <tr><td>File Upload to Server</td><td>Always</td><td>Never (0 bytes)</td></tr>
    <tr><td>Offline Export (.docx)</td><td>Limited</td><td>Full Support</td></tr>
  </tbody>
</table>`,
  },
  lab: {
    label: "Lab Report",
    filename: "physics-lab-report",
    html: `<h1>Lab Report: Pendulum Harmonic Motion</h1>
<p><strong>Course:</strong> PHYS 101 &nbsp;|&nbsp; <strong>Lab Partner:</strong> Jordan Lee &nbsp;|&nbsp; <strong>Date:</strong> Today</p>
<h2>1. Objective</h2>
<p>Verify the mathematical relationship between pendulum length <em>L</em> and oscillation period <em>T</em> under small-angle displacement.</p>
<h2>2. Materials &amp; Apparatus</h2>
<ul>
  <li>Retort stand with clamp and braided nylon string (0.2 m – 1.0 m)</li>
  <li>50 g brass bob and digital stopwatch (±0.01 s resolution)</li>
  <li>Meter ruler and protractor (initial release angle &lt; 10°)</li>
</ul>
<h2>3. Experimental Data</h2>
<table>
  <thead>
    <tr><th>Trial</th><th>Length L (m)</th><th>10 Oscillations (s)</th><th>Period T (s)</th></tr>
  </thead>
  <tbody>
    <tr><td>1</td><td>0.40</td><td>12.71</td><td>1.27</td></tr>
    <tr><td>2</td><td>0.60</td><td>15.56</td><td>1.56</td></tr>
    <tr><td>3</td><td>0.80</td><td>17.94</td><td>1.79</td></tr>
  </tbody>
</table>
<h2>4. Conclusion</h2>
<p>Measured periods match theoretical predictions within 1.4% experimental uncertainty, confirming <strong>T = 2π√(L/g)</strong>.</p>`,
  },
  notes: {
    label: "Meeting Notes",
    filename: "project-meeting-notes",
    html: `<h1>Capstone Team Sync — Sprint 4</h1>
<p><strong>Date:</strong> Monday, 2:00 PM &nbsp;|&nbsp; <strong>Location:</strong> Library Study Room B</p>
<h2>Agenda</h2>
<ol>
  <li>Review UI prototype feedback from user testing</li>
  <li>Assign backend &amp; documentation milestones for Friday demo</li>
  <li>Finalize slide deck structure</li>
</ol>
<h2>Action Items</h2>
<ul>
  <li><strong>Sam:</strong> Complete accessibility pass and keyboard shortcuts by Wednesday.</li>
  <li><strong>Maya:</strong> Prepare benchmark dataset and summary charts.</li>
  <li><strong>All:</strong> Run full rehearsal 24 hours before presentation.</li>
</ul>`,
  },
  resume: {
    label: "Clean Resume",
    filename: "student-resume",
    html: `<h1 style="text-align: center;">JORDAN TAYLOR</h1>
<p style="text-align: center;">Metro City &nbsp;•&nbsp; jordan.taylor@email.com &nbsp;•&nbsp; github.com/jordantaylor</p>
<hr/>
<h2>Education</h2>
<p><strong>B.S. in Computer Science</strong> — State University (Expected May 2027) &nbsp;|&nbsp; GPA: 3.86 / 4.00</p>
<h2>Experience</h2>
<h3>Software Engineering Intern — Campus Innovation Lab</h3>
<ul>
  <li>Built an accessible React + TypeScript scheduling portal used by 1,200+ students weekly.</li>
  <li>Reduced average page load time by 42% through static prerendering and asset optimization.</li>
</ul>
<h2>Technical Skills</h2>
<p><strong>Languages:</strong> TypeScript, Python, SQL, HTML/SCSS &nbsp;|&nbsp; <strong>Tools:</strong> Git, Next.js, Node.js, PostgreSQL</p>`,
  },
  blank: {
    label: "Blank Document",
    filename: "untitled-document",
    html: `<h1>Untitled Document</h1><p>Start typing here, or click <strong>Open .docx</strong> above to edit an existing Word file locally.</p>`,
  },
};

const DEFAULT_DOCX_HTML = TEMPLATES.essay.html;

const PAGE_METRICS: Record<PageSize, { widthPx: number; twipW: number; twipH: number; inches: number }> = {
  letter: { widthPx: 760, twipW: 12240, twipH: 15840, inches: 8.5 },
  a4: { widthPx: 740, twipW: 11906, twipH: 16838, inches: 8.27 },
};

const MARGIN_METRICS: Record<MarginPreset, { padPx: number; twip: number; pct: number; label: string }> = {
  narrow: { padPx: 42, twip: 720, pct: 6, label: '0.5"' },
  normal: { padPx: 74, twip: 1440, pct: 11.5, label: '1.0"' },
  wide: { padPx: 98, twip: 1800, pct: 15, label: '1.25"' },
};

/* ======================== SSR-SAFE HTML PARSING & EXPORTERS ======================== */

function decodeHtmlEntities(s: string): string {
  return s
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

function htmlToPlainLines(html: string): { tag: string; text: string }[] {
  // Deterministic pure-JS parser — identical output on SSR and client (zero hydration mismatch!)
  const normalized = html
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<tr[^>]*>([\s\S]*?)<\/tr>/gi, (_, inner) => {
      const cells = [...String(inner).matchAll(/<(?:th|td)[^>]*>([\s\S]*?)<\/(?:th|td)>/gi)]
        .map((m) => decodeHtmlEntities(m[1].replace(/<[^>]+>/g, "")).trim())
        .filter(Boolean);
      return cells.length ? `P|||${cells.join(" | ")}\n` : "";
    })
    .replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, "H1|||$1\n")
    .replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, "H2|||$1\n")
    .replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, "H3|||$1\n")
    .replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, "BLOCKQUOTE|||$1\n")
    .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, "LI|||$1\n")
    .replace(/<p[^>]*>([\s\S]*?)<\/p>/gi, "P|||$1\n")
    .replace(/<[^>]+>/g, "");

  const items = normalized
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const idx = l.indexOf("|||");
      const tag = idx >= 0 ? l.slice(0, idx).toLowerCase() : "p";
      const raw = idx >= 0 ? l.slice(idx + 3) : l;
      const text = decodeHtmlEntities(raw).replace(/\s+/g, " ").trim();
      return { tag, text };
    })
    .filter((x) => x.text.length > 0);

  return items;
}

function htmlToMarkdown(html: string): string {
  return htmlToPlainLines(html)
    .map((item) => {
      if (item.tag === "h1") return `# ${item.text}`;
      if (item.tag === "h2") return `## ${item.text}`;
      if (item.tag === "h3") return `### ${item.text}`;
      if (item.tag === "li") return `- ${item.text}`;
      if (item.tag === "blockquote") return `> ${item.text}`;
      return item.text;
    })
    .join("\n\n");
}

function parseColorHex(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (/^#[0-9a-f]{6}$/i.test(trimmed)) return trimmed.slice(1).toUpperCase();
  const rgbMatch = trimmed.match(/^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/i);
  if (rgbMatch) {
    const hex = [rgbMatch[1], rgbMatch[2], rgbMatch[3]]
      .map((n) => Math.max(0, Math.min(255, Number(n))).toString(16).padStart(2, "0"))
      .join("");
    return hex.toUpperCase();
  }
  return undefined;
}

interface InlineFormat {
  bold?: boolean;
  italics?: boolean;
  underline?: boolean;
  strike?: boolean;
  code?: boolean;
  color?: string;
}

function collectTextRuns(node: Node, fmt: InlineFormat = {}): TextRun[] {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.textContent ?? "";
    if (!text) return [];
    return [
      new TextRun({
        text,
        bold: fmt.bold,
        italics: fmt.italics,
        underline: fmt.underline ? { type: UnderlineType.SINGLE } : undefined,
        strike: fmt.strike,
        color: fmt.color,
        font: fmt.code ? "Courier New" : undefined,
      }),
    ];
  }

  if (node.nodeType !== Node.ELEMENT_NODE) return [];
  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();

  if (tag === "br") {
    return [new TextRun({ text: "", break: 1 })];
  }

  const nextFmt: InlineFormat = { ...fmt };
  if (tag === "strong" || tag === "b" || el.style.fontWeight === "bold" || Number(el.style.fontWeight) >= 600) {
    nextFmt.bold = true;
  }
  if (tag === "em" || tag === "i" || el.style.fontStyle === "italic") {
    nextFmt.italics = true;
  }
  if (tag === "u" || el.style.textDecoration?.includes("underline")) {
    nextFmt.underline = true;
  }
  if (tag === "s" || tag === "strike" || tag === "del" || el.style.textDecoration?.includes("line-through")) {
    nextFmt.strike = true;
  }
  if (tag === "code") {
    nextFmt.code = true;
  }
  const colorHex = parseColorHex(el.style.color || el.getAttribute("color") || undefined);
  if (colorHex) nextFmt.color = colorHex;

  const runs: TextRun[] = [];
  Array.from(el.childNodes).forEach((child) => {
    runs.push(...collectTextRuns(child, nextFmt));
  });
  return runs;
}

function getAlignment(el: HTMLElement): (typeof AlignmentType)[keyof typeof AlignmentType] | undefined {
  const align = (el.style.textAlign || el.getAttribute("align") || "").toLowerCase();
  if (align === "center") return AlignmentType.CENTER;
  if (align === "right") return AlignmentType.RIGHT;
  if (align === "justify") return AlignmentType.JUSTIFIED;
  return undefined;
}

async function exportHtmlToDocxBlob(
  html: string,
  pageSize: PageSize,
  margin: MarginPreset,
  lineSpacing: LineSpacing
): Promise<Blob> {
  const lineTwips = Math.round(Number(lineSpacing) * 240);
  const children: (Paragraph | Table)[] = [];

  if (typeof document !== "undefined") {
    const root = document.createElement("div");
    root.innerHTML = html;

    const pushElement = (el: HTMLElement) => {
      const tag = el.tagName.toLowerCase();
      const alignment = getAlignment(el);

      if (tag === "h1" || tag === "h2" || tag === "h3") {
        const heading =
          tag === "h1"
            ? HeadingLevel.HEADING_1
            : tag === "h2"
            ? HeadingLevel.HEADING_2
            : HeadingLevel.HEADING_3;
        const runs = collectTextRuns(el);
        children.push(
          new Paragraph({
            heading,
            alignment,
            spacing: { before: tag === "h1" ? 120 : 200, after: 120, line: lineTwips },
            children: runs.length ? runs : [new TextRun(el.textContent || "")],
          })
        );
        return;
      }

      if (tag === "ul" || tag === "ol") {
        const isOrdered = tag === "ol";
        Array.from(el.children).forEach((li, idx) => {
          if (li.tagName.toLowerCase() !== "li") return;
          const runs = collectTextRuns(li);
          if (isOrdered) {
            children.push(
              new Paragraph({
                indent: { left: 480 },
                spacing: { after: 80, line: lineTwips },
                children: [new TextRun({ text: `${idx + 1}. `, bold: true }), ...runs],
              })
            );
          } else {
            children.push(
              new Paragraph({
                bullet: { level: 0 },
                spacing: { after: 80, line: lineTwips },
                children: runs.length ? runs : [new TextRun(li.textContent || "")],
              })
            );
          }
        });
        return;
      }

      if (tag === "blockquote") {
        const runs = collectTextRuns(el, { italics: true, color: "334155" });
        children.push(
          new Paragraph({
            indent: { left: 600 },
            border: { left: { style: BorderStyle.SINGLE, size: 12, color: "2563EB", space: 10 } },
            spacing: { before: 120, after: 140, line: lineTwips },
            children: runs.length ? runs : [new TextRun({ text: el.textContent || "", italics: true })],
          })
        );
        return;
      }

      if (tag === "hr") {
        children.push(
          new Paragraph({
            border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: "CBD5E1" } },
            spacing: { before: 120, after: 160 },
            children: [],
          })
        );
        return;
      }

      if (tag === "table") {
        const rows = Array.from(el.querySelectorAll("tr")).map((tr) => {
          const cells = Array.from(tr.children).map((cell) => {
            const isHeader = cell.tagName.toLowerCase() === "th";
            const runs = collectTextRuns(cell, isHeader ? { bold: true } : {});
            return new TableCell({
              shading: isHeader ? { type: ShadingType.CLEAR, fill: "F1F5F9" } : undefined,
              children: [
                new Paragraph({
                  spacing: { before: 60, after: 60 },
                  children: runs.length ? runs : [new TextRun(cell.textContent || "")],
                }),
              ],
            });
          });
          return new TableRow({ children: cells });
        });
        if (rows.length) {
          children.push(
            new Table({
              width: { size: 100, type: WidthType.PERCENTAGE },
              rows,
            })
          );
          children.push(new Paragraph({ spacing: { after: 120 }, children: [] }));
        }
        return;
      }

      if (tag === "p" || tag === "div") {
        // Recurse if wrapper div contains block children
        const hasBlockChild = Array.from(el.children).some((c) =>
          ["p", "div", "h1", "h2", "h3", "ul", "ol", "table", "blockquote"].includes(c.tagName.toLowerCase())
        );
        if (tag === "div" && hasBlockChild) {
          Array.from(el.children).forEach((c) => pushElement(c as HTMLElement));
          return;
        }
        const runs = collectTextRuns(el);
        children.push(
          new Paragraph({
            alignment,
            spacing: { after: 140, line: lineTwips },
            children: runs.length ? runs : [new TextRun(el.textContent || "")],
          })
        );
        return;
      }

      const fallbackText = (el.textContent || "").trim();
      if (fallbackText) {
        children.push(new Paragraph({ spacing: { after: 120, line: lineTwips }, children: [new TextRun(fallbackText)] }));
      }
    };

    Array.from(root.childNodes).forEach((node) => {
      if (node.nodeType === Node.ELEMENT_NODE) {
        pushElement(node as HTMLElement);
      } else if (node.nodeType === Node.TEXT_NODE && node.textContent?.trim()) {
        children.push(
          new Paragraph({
            spacing: { after: 140, line: lineTwips },
            children: [new TextRun(node.textContent.trim())],
          })
        );
      }
    });
  }

  if (!children.length) {
    children.push(new Paragraph({ children: [new TextRun(" ")] }));
  }

  const page = PAGE_METRICS[pageSize];
  const mTwip = MARGIN_METRICS[margin].twip;

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: { width: page.twipW, height: page.twipH },
            margin: { top: mTwip, bottom: mTwip, left: mTwip, right: mTwip },
          },
        },
        children,
      },
    ],
  });

  return Packer.toBlob(doc);
}

async function exportLinesToPdfBlob(lines: { tag: string; text: string }[], pageSize: PageSize = "letter"): Promise<Blob> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const dims: [number, number] = pageSize === "a4" ? [595, 842] : [612, 792];
  let page = doc.addPage(dims);
  let y = dims[1] - 58;

  for (const item of lines) {
    const isH1 = item.tag === "h1";
    const isH2 = item.tag === "h2" || item.tag === "h3";
    const size = isH1 ? 18 : isH2 ? 13.5 : 11;
    const f = isH1 || isH2 ? bold : font;
    const prefix = item.tag === "li" ? "• " : item.tag === "blockquote" ? "| " : "";
    const words = (prefix + item.text).split(/\s+/);
    let line = "";
    const emit = (t: string) => {
      if (y < 54) {
        page = doc.addPage(dims);
        y = dims[1] - 58;
      }
      page.drawText(t.replace(/[^\x20-\x7E]/g, " "), { x: 54, y, size, font: f, color: rgb(0.1, 0.1, 0.13) });
      y -= size + 7;
    };
    for (const w of words) {
      if ((line + " " + w).length > (isH1 ? 54 : 80)) {
        emit(line.trim());
        line = w;
      } else {
        line = (line + " " + w).trim();
      }
    }
    if (line) emit(line);
    y -= 6;
  }
  const bytes = await doc.save();
  return new Blob([bytes as unknown as BlobPart], { type: "application/pdf" });
}

/* ======================== MAIN OFFICE ENGINE ======================== */

export function OfficeEngine({ tool }: { tool: ToolDefinition }) {
  const { notify, addTrayFile, consumePendingFile, setStatusText } = useMellokit();

  const [docName, setDocName] = useState("apa7-research-essay");
  const [htmlContent, setHtmlContent] = useState(DEFAULT_DOCX_HTML);
  const [slides, setSlides] = useState<string[]>([]);
  const [rawHtml, setRawHtml] = useState(
    "<h1>Printable HTML Document</h1>\n<p>Edit clean HTML here and click <strong>Print / Save PDF</strong> for pixel-perfect local PDF export.</p>"
  );

  // Word-studio settings
  const [pageSize, setPageSize] = useState<PageSize>("letter");
  const [margin, setMargin] = useState<MarginPreset>("normal");
  const [lineSpacing, setLineSpacing] = useState<LineSpacing>("1.5");
  const [fontFamily, setFontFamily] = useState("'Plus Jakarta Sans', Calibri, Arial, sans-serif");
  const [fontSizePt, setFontSizePt] = useState("11.5pt");
  const [zoom, setZoom] = useState(1);
  const [textColor, setTextColor] = useState("#18181b");
  const [highlightColor, setHighlightColor] = useState("#fef08a");

  // Active formatting states
  const [activeFormats, setActiveFormats] = useState({
    bold: false,
    italic: false,
    underline: false,
    strike: false,
    ul: false,
    ol: false,
    alignLeft: true,
    alignCenter: false,
    alignRight: false,
    alignJustify: false,
  });

  // Live stats & outline
  const [stats, setStats] = useState({ words: 0, chars: 0, paragraphs: 0, pages: 1, readMin: 1 });
  const [outline, setOutline] = useState<OutlineItem[]>([]);
  const [savedAt, setSavedAt] = useState<string>("Saved locally");

  // Find & Replace
  const [showFind, setShowFind] = useState(false);
  const [findQuery, setFindQuery] = useState("");
  const [replaceText, setReplaceText] = useState("");

  const editorRef = useRef<HTMLDivElement>(null);

  const syncDocumentState = useCallback(
    (html: string, nameOverride?: string) => {
      if (typeof document === "undefined") return;
      const div = document.createElement("div");
      div.innerHTML = html;
      const plain = (div.textContent || "").trim();
      const words = plain ? plain.split(/\s+/).filter(Boolean).length : 0;
      const chars = plain.length;
      const paragraphs = div.querySelectorAll("p, h1, h2, h3, li, blockquote").length || (plain ? 1 : 0);
      const pages = Math.max(1, Math.ceil(words / 290));
      const readMin = Math.max(1, Math.ceil(words / 220));
      setStats({ words, chars, paragraphs, pages, readMin });

      const headings: OutlineItem[] = [];
      div.querySelectorAll("h1, h2, h3").forEach((el, index) => {
        const t = (el.textContent || "").trim();
        if (!t) return;
        const level = Number(el.tagName[1]) as 1 | 2 | 3;
        headings.push({ id: `h-${index}`, level, text: t, index });
      });
      setOutline(headings);

      const activeName = nameOverride ?? docName;
      setStatusText(`${activeName}.docx · ${words} words · ~${pages} pg · 100% local`);
    },
    [docName, setStatusText]
  );

  const refreshActiveFormats = useCallback(() => {
    if (typeof document === "undefined") return;
    try {
      setActiveFormats({
        bold: document.queryCommandState("bold"),
        italic: document.queryCommandState("italic"),
        underline: document.queryCommandState("underline"),
        strike: document.queryCommandState("strikeThrough"),
        ul: document.queryCommandState("insertUnorderedList"),
        ol: document.queryCommandState("insertOrderedList"),
        alignLeft: document.queryCommandState("justifyLeft"),
        alignCenter: document.queryCommandState("justifyCenter"),
        alignRight: document.queryCommandState("justifyRight"),
        alignJustify: document.queryCommandState("justifyFull"),
      });
    } catch {
      // ignore unsupported queryCommandState calls
    }
  }, []);

  // Initialize editor HTML from localStorage or default template
  useEffect(() => {
    if (
      (tool.mode === "docx-editor" || tool.mode === "docx-to-pdf" || tool.mode === "docx-to-html" || tool.mode === "docx-to-md") &&
      editorRef.current &&
      !editorRef.current.innerHTML
    ) {
      const saved = typeof window !== "undefined" ? localStorage.getItem("mellokit:docx-draft") : null;
      const init = saved || DEFAULT_DOCX_HTML;
      editorRef.current.innerHTML = init;
      setHtmlContent(init);
      syncDocumentState(init);
    }
  }, [tool.mode, syncDocumentState]);

  const loadDocxFile = useCallback(
    async (f: File) => {
      try {
        const ab = await f.arrayBuffer();
        const result = await mammoth.convertToHtml({ arrayBuffer: ab });
        const cleanName = f.name.replace(/\.docx$/i, "");
        setDocName(cleanName);
        setHtmlContent(result.value);
        if (editorRef.current) editorRef.current.innerHTML = result.value;
        syncDocumentState(result.value, cleanName);
        localStorage.setItem("mellokit:docx-draft", result.value);
        setSavedAt("Loaded from disk");
        notify(`Opened ${f.name} locally`);
      } catch (e) {
        notify(`Could not parse DOCX: ${(e as Error).message}`);
      }
    },
    [notify, syncDocumentState]
  );

  const loadPptxFile = useCallback(
    async (f: File) => {
      try {
        const zip = await JSZip.loadAsync(await f.arrayBuffer());
        const slideFiles = Object.keys(zip.files)
          .filter((k) => /^ppt\/slides\/slide\d+\.xml$/i.test(k))
          .sort((a, b) => Number(a.match(/\d+/)?.[0] || 0) - Number(b.match(/\d+/)?.[0] || 0));
        const extracted: string[] = [];
        for (const sf of slideFiles) {
          const xml = await zip.files[sf].async("text");
          const texts = [...xml.matchAll(/<a:t>([^<]+)<\/a:t>/g)].map((m) => m[1]);
          extracted.push(texts.join(" "));
        }
        setDocName(f.name.replace(/\.pptx$/i, ""));
        setSlides(extracted);
        notify(`Parsed ${extracted.length} slides from ${f.name}`);
      } catch (e) {
        notify(`Could not read PPTX: ${(e as Error).message}`);
      }
    },
    [notify]
  );

  useEffect(() => {
    const f = consumePendingFile();
    if (!f) return;
    if (f.name.toLowerCase().endsWith(".pptx")) void loadPptxFile(f);
    else if (f.name.toLowerCase().endsWith(".docx")) void loadDocxFile(f);
    else if (tool.mode === "html-to-pdf") void f.text().then(setRawHtml);
  }, [consumePendingFile, loadDocxFile, loadPptxFile, tool.mode]);

  const commitEditorHtml = useCallback(() => {
    if (!editorRef.current) return;
    const h = editorRef.current.innerHTML;
    setHtmlContent(h);
    syncDocumentState(h);
    try {
      localStorage.setItem("mellokit:docx-draft", h);
      setSavedAt("Saved locally");
    } catch {
      // ignore storage quota errors
    }
    refreshActiveFormats();
  }, [refreshActiveFormats, syncDocumentState]);

  const exec = (cmd: string, val?: string) => {
    editorRef.current?.focus();
    document.execCommand(cmd, false, val);
    commitEditorHtml();
  };

  const applyTemplate = (key: string) => {
    const tpl = TEMPLATES[key];
    if (!tpl) return;
    setDocName(tpl.filename);
    setHtmlContent(tpl.html);
    if (editorRef.current) editorRef.current.innerHTML = tpl.html;
    syncDocumentState(tpl.html, tpl.filename);
    localStorage.setItem("mellokit:docx-draft", tpl.html);
    notify(`Loaded "${tpl.label}" template`);
  };

  const insertTable = () => {
    const tableHtml = `<table><thead><tr><th>Column 1</th><th>Column 2</th><th>Column 3</th></tr></thead><tbody><tr><td>Data A</td><td>Data B</td><td>Data C</td></tr><tr><td>Data D</td><td>Data E</td><td>Data F</td></tr></tbody></table><p></p>`;
    exec("insertHTML", tableHtml);
    notify("Inserted 3×3 table");
  };

  const insertInlineImage = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        exec("insertHTML", `<p><img src="${reader.result}" alt="${file.name}" /></p>`);
        notify(`Inserted ${file.name}`);
      }
    };
    reader.readAsDataURL(file);
  };

  const jumpToHeading = (index: number) => {
    if (!editorRef.current) return;
    const nodes = editorRef.current.querySelectorAll("h1, h2, h3");
    const target = nodes[index] as HTMLElement | undefined;
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  };

  const findMatchCount = useMemo(() => {
    if (!findQuery.trim()) return 0;
    const escaped = findQuery.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const plain = htmlContent.replace(/<[^>]+>/g, " ");
    return (plain.match(new RegExp(escaped, "gi")) || []).length;
  }, [findQuery, htmlContent]);

  const handleReplaceAll = () => {
    if (!findQuery.trim() || !editorRef.current) return;
    const escaped = findQuery.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(escaped, "gi");
    const walk = (node: Node) => {
      if (node.nodeType === Node.TEXT_NODE && node.nodeValue) {
        node.nodeValue = node.nodeValue.replace(regex, replaceText);
      } else {
        node.childNodes.forEach(walk);
      }
    };
    walk(editorRef.current);
    commitEditorHtml();
    notify(`Replaced all occurrences of "${findQuery}"`);
  };

  const handleSaveDocx = async () => {
    const h = editorRef.current?.innerHTML || htmlContent;
    const blob = await exportHtmlToDocxBlob(h, pageSize, margin, lineSpacing);
    const filename = `${docName.trim() || "document"}.docx`;
    await addTrayFile(blob, filename, tool.slug);
    downloadBlob(blob, filename);
    notify(`Saved ${filename} (${formatBytes(blob.size)})`);
  };

  const handleSavePdf = async () => {
    const h = editorRef.current?.innerHTML || htmlContent;
    const blob = await exportLinesToPdfBlob(htmlToPlainLines(h), pageSize);
    const filename = `${docName.trim() || "document"}.pdf`;
    await addTrayFile(blob, filename, tool.slug);
    downloadBlob(blob, filename);
    notify(`Exported ${filename} (${formatBytes(blob.size)})`);
  };

  // ======================== MODE: PPTX TO PDF ========================
  if (tool.mode === "pptx-to-pdf") {
    const exportSlidesPdf = async () => {
      const lines = slides.flatMap((s, i) => [
        { tag: "h2", text: `Slide ${i + 1}` },
        { tag: "p", text: s || "(Visual / image-only slide)" },
      ]);
      const blob = await exportLinesToPdfBlob(lines, "letter");
      await addTrayFile(blob, `${docName}.pdf`, tool.slug);
      downloadBlob(blob, `${docName}.pdf`);
      notify(`Exported ${docName}.pdf (${formatBytes(blob.size)})`);
    };

    if (!slides.length) {
      return (
        <div className={styles.dropCenter}>
          <label className={styles.dropBox} style={{ cursor: "pointer" }}>
            <Upload size={28} style={{ color: "var(--accent-brand)" }} />
            <div className={styles.dropBoxTitle}>Drop a PowerPoint (.pptx) presentation</div>
            <div className={styles.dropBoxSub}>
              Extracts every slide locally via JSZip and builds a clean printable study PDF — zero uploads.
            </div>
            <span className="mk-btn mk-btn--primary">Choose .pptx File</span>
            <input
              type="file"
              accept=".pptx"
              className="sr-only"
              onChange={(e) => e.target.files?.[0] && void loadPptxFile(e.target.files[0])}
            />
          </label>
        </div>
      );
    }

    return (
      <div className={styles.pane}>
        <div className={styles.toolbarGroup}>
          <button type="button" className="mk-btn mk-btn--primary" onClick={exportSlidesPdf}>
            <Download size={14} /> Export {slides.length} Slides as PDF
          </button>
          <button type="button" className="mk-btn" onClick={() => setSlides([])}>
            Open Another PPTX
          </button>
        </div>
        <div className={styles.fieldStack}>
          {slides.map((txt, i) => (
            <div key={i} className={styles.panelCard}>
              <div className="mk-section-title">Slide {i + 1}</div>
              <p style={{ fontSize: 13.5, lineHeight: 1.6 }}>{txt || "(No text elements on this slide)"}</p>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // ======================== MODE: HTML TO PDF ========================
  if (tool.mode === "html-to-pdf") {
    return (
      <div className={styles.twoCol}>
        <div className={`${styles.fieldStack} no-print`}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span className="mk-section-title">HTML Source</span>
            <button type="button" className="mk-btn mk-btn--primary mk-btn--sm" onClick={() => window.print()}>
              <Printer size={13} /> Print / Save PDF
            </button>
          </div>
          <textarea
            aria-label="HTML source code"
            className={`${styles.editorArea} ${styles["editorArea--mono"]}`}
            value={rawHtml}
            onChange={(e) => setRawHtml(e.target.value)}
          />
        </div>
        <div className={styles.paperSheet} dangerouslySetInnerHTML={{ __html: rawHtml }} />
      </div>
    );
  }

  // ======================== MODE: DOCX TO HTML / MARKDOWN ========================
  if (tool.mode === "docx-to-html" || tool.mode === "docx-to-md") {
    const converted = tool.mode === "docx-to-md" ? htmlToMarkdown(htmlContent) : htmlContent;
    const ext = tool.mode === "docx-to-md" ? "md" : "html";
    return (
      <div className={docStyles.studio}>
        <div className={`${docStyles.docHeader} no-print`}>
          <div className={docStyles.docHeaderLeft}>
            <span className={docStyles.wordBadge} aria-hidden="true">W</span>
            <label className="mk-btn mk-btn--primary mk-btn--sm" style={{ cursor: "pointer" }}>
              <Upload size={13} /> Open .docx File
              <input
                type="file"
                accept=".docx"
                className="sr-only"
                onChange={(e) => e.target.files?.[0] && void loadDocxFile(e.target.files[0])}
              />
            </label>
            <span className="mk-pill">{docName}.docx · {stats.words} words</span>
          </div>
          <div className={docStyles.docHeaderRight}>
            <button
              type="button"
              className="mk-btn mk-btn--sm"
              onClick={async () => {
                await navigator.clipboard.writeText(converted);
                notify(`Copied ${ext.toUpperCase()} output`);
              }}
            >
              <Copy size={13} /> Copy {ext.toUpperCase()}
            </button>
            <button
              type="button"
              className="mk-btn mk-btn--primary mk-btn--sm"
              onClick={() => {
                downloadText(converted, `${docName || "document"}.${ext}`, ext === "md" ? "text/markdown" : "text/html");
                notify(`Downloaded ${docName}.${ext}`);
              }}
            >
              <Download size={13} /> Download .{ext}
            </button>
          </div>
        </div>
        <div className={styles.twoCol} style={{ padding: 16 }}>
          <div className={styles.fieldStack}>
            <span className="mk-section-title">Editable DOCX Preview</span>
            <div
              className={styles.paperSheet}
              ref={editorRef}
              contentEditable
              suppressContentEditableWarning
              role="textbox"
              aria-multiline="true"
              aria-label="Editable Word document preview"
              onInput={commitEditorHtml}
              style={{ minHeight: 480, outline: "none", lineHeight: 1.7 }}
            />
          </div>
          <div className={styles.fieldStack}>
            <span className="mk-section-title">{tool.mode === "docx-to-md" ? "Markdown Output (.md)" : "Clean HTML Output (.html)"}</span>
            <pre className="mk-code-block" style={{ minHeight: 480, margin: 0 }}>{converted}</pre>
          </div>
        </div>
      </div>
    );
  }

  // ======================== MODE: FULL WORD-GRADE DOCX EDITOR STUDIO ========================
  const pageMetrics = PAGE_METRICS[pageSize];
  const marginMetrics = MARGIN_METRICS[margin];
  const inchMarkers = [1, 2, 3, 4, 5, 6, 7, 8];

  return (
    <div className={docStyles.studio}>
      {/* TIER 1: Document Title Bar */}
      <div className={`${docStyles.docHeader} no-print`}>
        <div className={docStyles.docHeaderLeft}>
          <span className={docStyles.wordBadge} aria-hidden="true">W</span>
          <div className={docStyles.titleGroup}>
            <input
              className={docStyles.docTitleInput}
              value={docName}
              onChange={(e) => setDocName(e.target.value)}
              aria-label="Document filename"
              placeholder="Document name"
            />
            <span className={docStyles.extTag}>.docx</span>
          </div>
          <label className="mk-btn mk-btn--sm" style={{ cursor: "pointer" }}>
            <Upload size={13} /> Open .docx
            <input
              type="file"
              accept=".docx"
              className="sr-only"
              onChange={(e) => e.target.files?.[0] && void loadDocxFile(e.target.files[0])}
            />
          </label>
          <button
            type="button"
            className="mk-btn mk-btn--ghost mk-btn--sm"
            onClick={() => applyTemplate("blank")}
            title="Start a blank document"
          >
            <FilePlus2 size={13} /> New
          </button>
          <span className={docStyles.savedChip} role="status" aria-live="polite">
            <Check size={12} /> {savedAt}
          </span>
        </div>

        <div className={docStyles.docHeaderRight}>
          <button
            type="button"
            className={`mk-btn mk-btn--sm ${showFind ? "mk-btn--primary" : ""}`}
            onClick={() => setShowFind((s) => !s)}
            aria-expanded={showFind}
            aria-label="Toggle Find and Replace"
          >
            <Search size={13} /> Find
          </button>
          <select
            className={docStyles.ribbonSelect}
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
            aria-label="Document zoom level"
          >
            <option value={0.8}>80%</option>
            <option value={0.9}>90%</option>
            <option value={1}>100%</option>
            <option value={1.15}>115%</option>
          </select>
          <button type="button" className="mk-btn mk-btn--primary mk-btn--sm" onClick={handleSaveDocx}>
            <Download size={13} /> Save .DOCX
          </button>
          <button type="button" className="mk-btn mk-btn--sm" onClick={handleSavePdf}>
            <FileText size={13} /> Export .PDF
          </button>
          <button type="button" className="mk-btn mk-btn--ghost mk-btn--icon" onClick={() => window.print()} aria-label="Print document" title="Print">
            <Printer size={14} />
          </button>
        </div>
      </div>

      {/* TIER 2: Word Formatting Ribbon */}
      <div className={`${docStyles.ribbon} no-print`} role="toolbar" aria-label="Document formatting toolbar">
        <div className={docStyles.ribbonGroup}>
          <button type="button" className={docStyles.ribbonBtn} onClick={() => exec("undo")} aria-label="Undo" title="Undo (Ctrl+Z)">
            <Undo2 size={14} />
          </button>
          <button type="button" className={docStyles.ribbonBtn} onClick={() => exec("redo")} aria-label="Redo" title="Redo (Ctrl+Y)">
            <Redo2 size={14} />
          </button>
        </div>

        <div className={docStyles.ribbonDivider} />

        <div className={docStyles.ribbonGroup}>
          <select
            className={docStyles.ribbonSelect}
            defaultValue="P"
            aria-label="Paragraph style"
            onChange={(e) => {
              exec("formatBlock", e.target.value);
              e.target.value = "P";
            }}
          >
            <option value="P">Normal text</option>
            <option value="H1">Heading 1</option>
            <option value="H2">Heading 2</option>
            <option value="H3">Heading 3</option>
            <option value="BLOCKQUOTE">Quote</option>
          </select>

          <select
            className={docStyles.ribbonSelect}
            value={fontFamily}
            aria-label="Document font family"
            onChange={(e) => setFontFamily(e.target.value)}
          >
            <option value="'Plus Jakarta Sans', Calibri, Arial, sans-serif">Calibri / Sans</option>
            <option value="'Times New Roman', Times, serif">Times New Roman</option>
            <option value="Georgia, serif">Georgia</option>
            <option value="Arial, Helvetica, sans-serif">Arial</option>
            <option value="'JetBrains Mono', 'Courier New', monospace">Courier Mono</option>
          </select>

          <select
            className={docStyles.ribbonSelect}
            value={fontSizePt}
            aria-label="Base font size"
            onChange={(e) => setFontSizePt(e.target.value)}
          >
            <option value="10pt">10 pt</option>
            <option value="11pt">11 pt</option>
            <option value="11.5pt">11.5 pt</option>
            <option value="12pt">12 pt</option>
            <option value="14pt">14 pt</option>
            <option value="16pt">16 pt</option>
          </select>
        </div>

        <div className={docStyles.ribbonDivider} />

        <div className={docStyles.ribbonGroup}>
          <button
            type="button"
            className={`${docStyles.ribbonBtn} ${activeFormats.bold ? docStyles.ribbonBtnActive : ""}`}
            onClick={() => exec("bold")}
            aria-pressed={activeFormats.bold}
            aria-label="Bold"
            title="Bold (Ctrl+B)"
          >
            <Bold size={14} />
          </button>
          <button
            type="button"
            className={`${docStyles.ribbonBtn} ${activeFormats.italic ? docStyles.ribbonBtnActive : ""}`}
            onClick={() => exec("italic")}
            aria-pressed={activeFormats.italic}
            aria-label="Italic"
            title="Italic (Ctrl+I)"
          >
            <Italic size={14} />
          </button>
          <button
            type="button"
            className={`${docStyles.ribbonBtn} ${activeFormats.underline ? docStyles.ribbonBtnActive : ""}`}
            onClick={() => exec("underline")}
            aria-pressed={activeFormats.underline}
            aria-label="Underline"
            title="Underline (Ctrl+U)"
          >
            <Underline size={14} />
          </button>
          <button
            type="button"
            className={`${docStyles.ribbonBtn} ${activeFormats.strike ? docStyles.ribbonBtnActive : ""}`}
            onClick={() => exec("strikeThrough")}
            aria-pressed={activeFormats.strike}
            aria-label="Strikethrough"
            title="Strikethrough"
          >
            <Strikethrough size={14} />
          </button>

          <label className={docStyles.colorWrap} title="Text color">
            <span style={{ fontWeight: 700, fontSize: 13, lineHeight: 1 }}>A</span>
            <span className={docStyles.colorBar} style={{ background: textColor }} />
            <input
              type="color"
              value={textColor}
              aria-label="Text color"
              onChange={(e) => {
                setTextColor(e.target.value);
                exec("foreColor", e.target.value);
              }}
            />
          </label>

          <label className={docStyles.colorWrap} title="Highlight color">
            <Highlighter size={13} />
            <span className={docStyles.colorBar} style={{ background: highlightColor }} />
            <input
              type="color"
              value={highlightColor}
              aria-label="Highlight color"
              onChange={(e) => {
                setHighlightColor(e.target.value);
                exec("hiliteColor", e.target.value);
              }}
            />
          </label>
        </div>

        <div className={docStyles.ribbonDivider} />

        <div className={docStyles.ribbonGroup}>
          <button
            type="button"
            className={`${docStyles.ribbonBtn} ${activeFormats.alignLeft ? docStyles.ribbonBtnActive : ""}`}
            onClick={() => exec("justifyLeft")}
            aria-pressed={activeFormats.alignLeft}
            aria-label="Align left"
            title="Align left"
          >
            <AlignLeft size={14} />
          </button>
          <button
            type="button"
            className={`${docStyles.ribbonBtn} ${activeFormats.alignCenter ? docStyles.ribbonBtnActive : ""}`}
            onClick={() => exec("justifyCenter")}
            aria-pressed={activeFormats.alignCenter}
            aria-label="Align center"
            title="Align center"
          >
            <AlignCenter size={14} />
          </button>
          <button
            type="button"
            className={`${docStyles.ribbonBtn} ${activeFormats.alignRight ? docStyles.ribbonBtnActive : ""}`}
            onClick={() => exec("justifyRight")}
            aria-pressed={activeFormats.alignRight}
            aria-label="Align right"
            title="Align right"
          >
            <AlignRight size={14} />
          </button>
          <button
            type="button"
            className={`${docStyles.ribbonBtn} ${activeFormats.alignJustify ? docStyles.ribbonBtnActive : ""}`}
            onClick={() => exec("justifyFull")}
            aria-pressed={activeFormats.alignJustify}
            aria-label="Justify"
            title="Justify"
          >
            <AlignJustify size={14} />
          </button>
        </div>

        <div className={docStyles.ribbonDivider} />

        <div className={docStyles.ribbonGroup}>
          <button
            type="button"
            className={`${docStyles.ribbonBtn} ${activeFormats.ul ? docStyles.ribbonBtnActive : ""}`}
            onClick={() => exec("insertUnorderedList")}
            aria-pressed={activeFormats.ul}
            aria-label="Bullet list"
            title="Bullet list"
          >
            <List size={14} />
          </button>
          <button
            type="button"
            className={`${docStyles.ribbonBtn} ${activeFormats.ol ? docStyles.ribbonBtnActive : ""}`}
            onClick={() => exec("insertOrderedList")}
            aria-pressed={activeFormats.ol}
            aria-label="Numbered list"
            title="Numbered list"
          >
            <ListOrdered size={14} />
          </button>
          <button type="button" className={docStyles.ribbonBtn} onClick={() => exec("outdent")} aria-label="Decrease indent" title="Outdent">
            <IndentDecrease size={14} />
          </button>
          <button type="button" className={docStyles.ribbonBtn} onClick={() => exec("indent")} aria-label="Increase indent" title="Indent">
            <IndentIncrease size={14} />
          </button>
        </div>

        <div className={docStyles.ribbonDivider} />

        <div className={docStyles.ribbonGroup}>
          <button type="button" className={docStyles.ribbonBtn} onClick={insertTable} aria-label="Insert table" title="Insert 3×3 table">
            <Table2 size={14} /> <span>Table</span>
          </button>
          <label className={docStyles.ribbonBtn} title="Insert image" style={{ cursor: "pointer" }}>
            <ImagePlus size={14} /> <span>Image</span>
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={(e) => {
                if (e.target.files?.[0]) insertInlineImage(e.target.files[0]);
                e.target.value = "";
              }}
            />
          </label>
          <button
            type="button"
            className={docStyles.ribbonBtn}
            onClick={() => exec("insertHorizontalRule")}
            aria-label="Insert divider line"
            title="Horizontal divider"
          >
            <Minus size={14} />
          </button>
          <button
            type="button"
            className={docStyles.ribbonBtn}
            onClick={() => exec("removeFormat")}
            aria-label="Clear formatting"
            title="Clear formatting"
          >
            <Eraser size={14} />
          </button>
        </div>
      </div>

      {/* OPTIONAL FIND & REPLACE BAR */}
      {showFind && (
        <div className={`${docStyles.findBar} no-print`} role="region" aria-label="Find and replace">
          <input
            className={docStyles.findInput}
            placeholder="Find text..."
            value={findQuery}
            onChange={(e) => setFindQuery(e.target.value)}
            aria-label="Find text"
          />
          <input
            className={docStyles.findInput}
            placeholder="Replace with..."
            value={replaceText}
            onChange={(e) => setReplaceText(e.target.value)}
            aria-label="Replace with text"
          />
          <span className="mk-pill">{findMatchCount} matches</span>
          <button type="button" className="mk-btn mk-btn--primary mk-btn--sm" onClick={handleReplaceAll} disabled={!findMatchCount}>
            Replace All
          </button>
          <button type="button" className="mk-btn mk-btn--ghost mk-btn--icon" onClick={() => setShowFind(false)} aria-label="Close find bar">
            <X size={14} />
          </button>
        </div>
      )}

      {/* 3-PANE DOCUMENT STUDIO BODY */}
      <div className={docStyles.workspace}>
        {/* LEFT RAIL: Document Outline + Academic Templates */}
        <aside className={`${docStyles.outlineRail} no-print`} aria-label="Document outline and templates">
          <div>
            <div className={docStyles.railHeading}>Document Outline</div>
            {outline.length > 0 ? (
              <nav className={docStyles.outlineList} aria-label="Headings outline">
                {outline.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    className={`${docStyles.outlineItem} ${
                      h.level === 1 ? docStyles.outlineH1 : h.level === 2 ? docStyles.outlineH2 : docStyles.outlineH3
                    }`}
                    onClick={() => jumpToHeading(h.index)}
                    title={h.text}
                  >
                    {h.text}
                  </button>
                ))}
              </nav>
            ) : (
              <div className={docStyles.outlineEmpty}>Add Heading 1–3 styles to build a clickable outline.</div>
            )}
          </div>

          <div>
            <div className={docStyles.railHeading}>Starter Templates</div>
            <div className={docStyles.templateList}>
              {Object.entries(TEMPLATES).map(([key, tpl]) => (
                <button key={key} type="button" className={docStyles.templateBtn} onClick={() => applyTemplate(key)}>
                  <FileText size={13} />
                  <span>{tpl.label}</span>
                </button>
              ))}
            </div>
          </div>
        </aside>

        {/* CENTER STAGE: Horizontal Inch Ruler + Paper Page */}
        <div className={docStyles.canvasStage}>
          <div className={`${docStyles.rulerBar} no-print`} aria-hidden="true">
            <div className={docStyles.rulerTrack} style={{ width: Math.min(pageMetrics.widthPx * zoom, 920), maxWidth: "100%" }}>
              <div className={docStyles.rulerMarginShade} style={{ left: 0, width: `${marginMetrics.pct}%` }} />
              <div className={docStyles.rulerMarginShade} style={{ right: 0, width: `${marginMetrics.pct}%` }} />
              <div className={docStyles.rulerTicks}>
                {inchMarkers.map((inch) => (
                  <div key={inch} className={docStyles.rulerInch}>
                    <span>{inch}&quot;</span>
                    <span className={docStyles.rulerHalfTick} />
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className={docStyles.paperWrap} style={{ transform: `scale(${zoom})` }}>
            <div
              ref={editorRef}
              className={docStyles.paperPage}
              contentEditable
              suppressContentEditableWarning
              role="textbox"
              aria-multiline="true"
              aria-label="Word document page canvas"
              spellCheck
              onInput={commitEditorHtml}
              onKeyUp={refreshActiveFormats}
              onMouseUp={refreshActiveFormats}
              style={{
                width: pageMetrics.widthPx,
                maxWidth: "100%",
                padding: `${marginMetrics.padPx}px`,
                fontFamily,
                fontSize: fontSizePt,
                lineHeight: Number(lineSpacing),
              }}
            />
          </div>
        </div>

        {/* RIGHT INSPECTOR: Live Stats, Page Setup & Export */}
        <aside className={`${docStyles.inspector} no-print`} aria-label="Page setup and document statistics">
          <div className={docStyles.inspSection}>
            <div className={docStyles.inspTitle}>Document Stats</div>
            <div className={docStyles.statGrid}>
              <div className={docStyles.statBox}>
                <div className={docStyles.statVal}>{stats.words.toLocaleString()}</div>
                <div className={docStyles.statLbl}>Words</div>
              </div>
              <div className={docStyles.statBox}>
                <div className={docStyles.statVal}>{stats.chars.toLocaleString()}</div>
                <div className={docStyles.statLbl}>Characters</div>
              </div>
              <div className={docStyles.statBox}>
                <div className={docStyles.statVal}>~{stats.pages}</div>
                <div className={docStyles.statLbl}>Est. Pages</div>
              </div>
              <div className={docStyles.statBox}>
                <div className={docStyles.statVal}>{stats.readMin} min</div>
                <div className={docStyles.statLbl}>Read Time</div>
              </div>
            </div>
          </div>

          <div className={docStyles.inspSection}>
            <div className={docStyles.inspTitle}>Paper Size</div>
            <div className={docStyles.segRow} role="group" aria-label="Paper size">
              <button
                type="button"
                className={`${docStyles.segBtn} ${pageSize === "letter" ? docStyles.segBtnActive : ""}`}
                onClick={() => setPageSize("letter")}
                aria-pressed={pageSize === "letter"}
              >
                US Letter
              </button>
              <button
                type="button"
                className={`${docStyles.segBtn} ${pageSize === "a4" ? docStyles.segBtnActive : ""}`}
                onClick={() => setPageSize("a4")}
                aria-pressed={pageSize === "a4"}
              >
                A4
              </button>
            </div>
          </div>

          <div className={docStyles.inspSection}>
            <div className={docStyles.inspTitle}>Page Margins</div>
            <div className={docStyles.segRow} role="group" aria-label="Page margins">
              {(["narrow", "normal", "wide"] as MarginPreset[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`${docStyles.segBtn} ${margin === m ? docStyles.segBtnActive : ""}`}
                  onClick={() => setMargin(m)}
                  aria-pressed={margin === m}
                >
                  {MARGIN_METRICS[m].label}
                </button>
              ))}
            </div>
          </div>

          <div className={docStyles.inspSection}>
            <div className={docStyles.inspTitle}>Line Spacing (APA / MLA)</div>
            <div className={docStyles.segRow} role="group" aria-label="Line spacing">
              {(["1.0", "1.15", "1.5", "2.0"] as LineSpacing[]).map((ls) => (
                <button
                  key={ls}
                  type="button"
                  className={`${docStyles.segBtn} ${lineSpacing === ls ? docStyles.segBtnActive : ""}`}
                  onClick={() => setLineSpacing(ls)}
                  aria-pressed={lineSpacing === ls}
                >
                  {ls}×
                </button>
              ))}
            </div>
          </div>

          <div className={docStyles.inspSection}>
            <div className={docStyles.inspTitle}>Export Formats</div>
            <div className={docStyles.exportStack}>
              <button type="button" className="mk-btn mk-btn--primary mk-btn--sm" onClick={handleSaveDocx}>
                <Download size={13} /> Microsoft Word (.docx)
              </button>
              <button type="button" className="mk-btn mk-btn--sm" onClick={handleSavePdf}>
                <FileText size={13} /> Printable PDF (.pdf)
              </button>
              <button
                type="button"
                className="mk-btn mk-btn--sm"
                onClick={() => {
                  downloadText(htmlToMarkdown(editorRef.current?.innerHTML || htmlContent), `${docName || "document"}.md`, "text/markdown");
                  notify(`Exported ${docName}.md`);
                }}
              >
                <FileCode2 size={13} /> Markdown (.md)
              </button>
            </div>
          </div>
        </aside>
      </div>

      {/* BOTTOM STATUS BAR */}
      <div className={`${docStyles.statusBar} no-print`}>
        <div className={docStyles.statusLeft}>
          <span>Page 1 of {stats.pages}</span>
          <span>{stats.words} words</span>
          <span>{stats.paragraphs} blocks</span>
          <span>{pageSize === "letter" ? "US Letter" : "A4"} · {marginMetrics.label} margins</span>
        </div>
        <div className={docStyles.statusHint}>
          Ctrl+B Bold · Ctrl+I Italic · Ctrl+U Underline · Auto-saved locally
        </div>
      </div>
    </div>
  );
}
