"use client";

import React, { useEffect, useRef, useState } from "react";
import mammoth from "mammoth";
import { Document, HeadingLevel, Packer, Paragraph, TextRun } from "docx";
import JSZip from "jszip";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Copy,
  Download,
  Heading1,
  Heading2,
  Italic,
  List,
  ListOrdered,
  Printer,
  Underline,
  Upload,
} from "lucide-react";
import type { ToolDefinition } from "@/types/tool";
import { useMellokit } from "@/context/MellokitContext";
import { downloadBlob, downloadText, formatBytes } from "@/lib/storage";
import styles from "./EngineWorkspace.module.scss";

const DEFAULT_DOCX_HTML = `<h1>Research Paper Draft</h1>
<p>Welcome to the <strong>Mellokit Local DOCX Editor</strong>. Open any Microsoft Word (<code>.docx</code>) file from your computer or start writing right here — then export straight back to <strong>.docx</strong> or <strong>.pdf</strong> with zero uploads.</p>
<h2>1. Key Points</h2>
<ul>
  <li>100% local in your browser — works even without Wi-Fi.</li>
  <li>Auto-saves your draft to localStorage so you never lose progress.</li>
  <li>Exports real Word <code>.docx</code> files compatible with Microsoft Word &amp; Google Docs.</li>
</ul>
<h2>2. Summary</h2>
<p>Click any formatting button above to style headings, bold/italic text, lists, and alignment.</p>`;

function htmlToPlainLines(html: string): { tag: string; text: string }[] {
  if (typeof document === "undefined") {
    const stripped = html
      .replace(/<h1[^>]*>(.*?)<\/h1>/gi, "H1|||$1\n")
      .replace(/<h2[^>]*>(.*?)<\/h2>/gi, "H2|||$1\n")
      .replace(/<h3[^>]*>(.*?)<\/h3>/gi, "H3|||$1\n")
      .replace(/<li[^>]*>(.*?)<\/li>/gi, "LI|||$1\n")
      .replace(/<p[^>]*>(.*?)<\/p>/gi, "P|||$1\n")
      .replace(/<[^>]+>/g, "");
    return stripped
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => {
        const [tag, rest] = l.includes("|||") ? l.split("|||") : ["p", l];
        return { tag: tag.toLowerCase(), text: rest.trim() };
      });
  }
  const div = document.createElement("div");
  div.innerHTML = html;
  const items: { tag: string; text: string }[] = [];
  const walk = (el: Element) => {
    const tag = el.tagName.toLowerCase();
    if (["h1", "h2", "h3", "p", "li", "blockquote"].includes(tag)) {
      const txt = (el.textContent || "").trim();
      if (txt) items.push({ tag, text: txt });
      return;
    }
    Array.from(el.children).forEach(walk);
  };
  Array.from(div.children).forEach(walk);
  if (!items.length && div.textContent?.trim()) {
    items.push({ tag: "p", text: div.textContent.trim() });
  }
  return items;
}

function htmlToMarkdown(html: string): string {
  return htmlToPlainLines(html)
    .map((item) => {
      if (item.tag === "h1") return `# ${item.text}`;
      if (item.tag === "h2") return `## ${item.text}`;
      if (item.tag === "h3") return `### ${item.text}`;
      if (item.tag === "li") return `- ${item.text}`;
      return item.text;
    })
    .join("\n\n");
}

async function exportHtmlToDocxBlob(html: string): Promise<Blob> {
  const lines = htmlToPlainLines(html);
  const children = lines.map((item) => {
    if (item.tag === "h1") {
      return new Paragraph({ text: item.text, heading: HeadingLevel.HEADING_1, spacing: { after: 180 } });
    }
    if (item.tag === "h2") {
      return new Paragraph({ text: item.text, heading: HeadingLevel.HEADING_2, spacing: { before: 160, after: 120 } });
    }
    if (item.tag === "h3") {
      return new Paragraph({ text: item.text, heading: HeadingLevel.HEADING_3, spacing: { before: 120, after: 100 } });
    }
    if (item.tag === "li") {
      return new Paragraph({
        bullet: { level: 0 },
        children: [new TextRun(item.text)],
      });
    }
    return new Paragraph({
      spacing: { after: 140 },
      children: [new TextRun(item.text)],
    });
  });
  const doc = new Document({ sections: [{ children }] });
  return Packer.toBlob(doc);
}

async function exportLinesToPdfBlob(lines: { tag: string; text: string }[]): Promise<Blob> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  let page = doc.addPage([595, 842]);
  let y = 786;

  for (const item of lines) {
    const isH1 = item.tag === "h1";
    const isH2 = item.tag === "h2" || item.tag === "h3";
    const size = isH1 ? 18 : isH2 ? 14 : 11;
    const f = isH1 || isH2 ? bold : font;
    const prefix = item.tag === "li" ? "• " : "";
    const words = (prefix + item.text).split(/\s+/);
    let line = "";
    const emit = (t: string) => {
      if (y < 54) { page = doc.addPage([595, 842]); y = 786; }
      page.drawText(t.replace(/[^\x20-\x7E]/g, " "), { x: 52, y, size, font: f, color: rgb(0.1, 0.1, 0.12) });
      y -= size + 7;
    };
    for (const w of words) {
      if ((line + " " + w).length > (isH1 ? 56 : 82)) { emit(line.trim()); line = w; }
      else line = (line + " " + w).trim();
    }
    if (line) emit(line);
    y -= 6;
  }
  const bytes = await doc.save();
  return new Blob([bytes as unknown as BlobPart], { type: "application/pdf" });
}

export function OfficeEngine({ tool }: { tool: ToolDefinition }) {
  const { notify, addTrayFile, consumePendingFile, setStatusText } = useMellokit();
  const [docName, setDocName] = useState("mellokit-document");
  const [htmlContent, setHtmlContent] = useState(DEFAULT_DOCX_HTML);
  const [slides, setSlides] = useState<string[]>([]);
  const [rawHtml, setRawHtml] = useState("<h1>Printable HTML Document</h1>\n<p>Edit HTML here and export straight to PDF locally.</p>");
  const [wordCount, setWordCount] = useState(0);
  const editorRef = useRef<HTMLDivElement>(null);

  const syncStats = (html: string) => {
    const div = document.createElement("div");
    div.innerHTML = html;
    const words = (div.textContent || "").trim().split(/\s+/).filter(Boolean).length;
    setWordCount(words);
    setStatusText(`${docName} · ${words} words · Stored locally`);
  };

  useEffect(() => {
    if (tool.mode === "docx-editor" && editorRef.current && !editorRef.current.innerHTML) {
      const saved = typeof window !== "undefined" ? localStorage.getItem("mellokit:docx-draft") : null;
      const init = saved || DEFAULT_DOCX_HTML;
      editorRef.current.innerHTML = init;
      setHtmlContent(init);
      syncStats(init);
    }
  }, [tool.mode]);

  const loadDocxFile = async (f: File) => {
    try {
      const ab = await f.arrayBuffer();
      const result = await mammoth.convertToHtml({ arrayBuffer: ab });
      const cleanName = f.name.replace(/\.docx$/i, "");
      setDocName(cleanName);
      setHtmlContent(result.value);
      if (editorRef.current) editorRef.current.innerHTML = result.value;
      syncStats(result.value);
      notify(`Opened ${f.name} locally`);
    } catch (e) {
      notify(`Could not parse DOCX: ${(e as Error).message}`);
    }
  };

  const loadPptxFile = async (f: File) => {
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
  };

  useEffect(() => {
    const f = consumePendingFile();
    if (!f) return;
    if (f.name.toLowerCase().endsWith(".pptx")) void loadPptxFile(f);
    else if (f.name.toLowerCase().endsWith(".docx")) void loadDocxFile(f);
    else if (tool.mode === "html-to-pdf") void f.text().then(setRawHtml);
  }, [consumePendingFile]);

  // ======================== MODE: PPTX TO PDF ========================
  if (tool.mode === "pptx-to-pdf") {
    const exportSlidesPdf = async () => {
      const lines = slides.flatMap((s, i) => [
        { tag: "h2", text: `Slide ${i + 1}` },
        { tag: "p", text: s || "(Visual / image-only slide)" },
      ]);
      const blob = await exportLinesToPdfBlob(lines);
      await addTrayFile(blob, `${docName}.pdf`, tool.slug);
      downloadBlob(blob, `${docName}.pdf`);
      notify(`Exported ${docName}.pdf (${formatBytes(blob.size)})`);
    };

    if (!slides.length) {
      return (
        <div className={styles.dropCenter}>
          <label className={styles.dropBox} style={{ cursor: "pointer" }}>
            <Upload size={28} style={{ color: "var(--accent-brand)" }} />
            <div className={styles.dropBoxTitle}>Drop a PowerPoint (.pptx) deck</div>
            <div className={styles.dropBoxSub}>Extracts every slide locally via JSZip and builds a clean printable study PDF.</div>
            <span className="mk-btn mk-btn--primary">Choose .pptx File</span>
            <input type="file" accept=".pptx" className="sr-only" onChange={(e) => e.target.files?.[0] && void loadPptxFile(e.target.files[0])} />
          </label>
        </div>
      );
    }

    return (
      <div className={styles.pane}>
        <div className={styles.toolbarGroup}>
          <button type="button" className="mk-btn mk-btn--primary" onClick={exportSlidesPdf}><Download size={14} /> Export {slides.length} Slides as PDF</button>
          <button type="button" className="mk-btn" onClick={() => setSlides([])}>Open Another PPTX</button>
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
            <button type="button" className="mk-btn mk-btn--primary mk-btn--sm" onClick={() => window.print()}><Printer size={13} /> Print / Save PDF</button>
          </div>
          <textarea className={`${styles.editorArea} ${styles["editorArea--mono"]}`} value={rawHtml} onChange={(e) => setRawHtml(e.target.value)} />
        </div>
        <div className={styles.paperSheet} dangerouslySetInnerHTML={{ __html: rawHtml }} />
      </div>
    );
  }

  // ======================== MODE: DOCX EDITOR & CONVERTERS ========================
  const exec = (cmd: string, val?: string) => {
    document.execCommand(cmd, false, val);
    if (editorRef.current) {
      const h = editorRef.current.innerHTML;
      setHtmlContent(h);
      syncStats(h);
      localStorage.setItem("mellokit:docx-draft", h);
    }
  };

  const handleSaveDocx = async () => {
    const h = editorRef.current?.innerHTML || htmlContent;
    const blob = await exportHtmlToDocxBlob(h);
    const filename = `${docName || "document"}.docx`;
    await addTrayFile(blob, filename, tool.slug);
    downloadBlob(blob, filename);
    notify(`Saved ${filename} (${formatBytes(blob.size)})`);
  };

  const handleSavePdf = async () => {
    const h = editorRef.current?.innerHTML || htmlContent;
    const blob = await exportLinesToPdfBlob(htmlToPlainLines(h));
    const filename = `${docName || "document"}.pdf`;
    await addTrayFile(blob, filename, tool.slug);
    downloadBlob(blob, filename);
    notify(`Exported ${filename} (${formatBytes(blob.size)})`);
  };

  return (
    <div>
      <div className={`${styles.toolbar} no-print`}>
        <div className={styles.toolbarGroup}>
          <label className="mk-btn mk-btn--sm" style={{ cursor: "pointer" }}>
            <Upload size={13} /> Open .docx
            <input type="file" accept=".docx" className="sr-only" onChange={(e) => e.target.files?.[0] && void loadDocxFile(e.target.files[0])} />
          </label>
          <input className="mk-input" style={{ width: 180, height: 30, fontSize: 12.5 }} value={docName} onChange={(e) => setDocName(e.target.value)} aria-label="Document filename" />
          <div style={{ width: 1, height: 20, background: "var(--border-default)" }} />
          <button type="button" className="mk-btn mk-btn--ghost mk-btn--icon" title="Heading 1" onClick={() => exec("formatBlock", "H1")}><Heading1 size={14} /></button>
          <button type="button" className="mk-btn mk-btn--ghost mk-btn--icon" title="Heading 2" onClick={() => exec("formatBlock", "H2")}><Heading2 size={14} /></button>
          <button type="button" className="mk-btn mk-btn--ghost mk-btn--icon" title="Bold" onClick={() => exec("bold")}><Bold size={14} /></button>
          <button type="button" className="mk-btn mk-btn--ghost mk-btn--icon" title="Italic" onClick={() => exec("italic")}><Italic size={14} /></button>
          <button type="button" className="mk-btn mk-btn--ghost mk-btn--icon" title="Underline" onClick={() => exec("underline")}><Underline size={14} /></button>
          <button type="button" className="mk-btn mk-btn--ghost mk-btn--icon" title="Bullet list" onClick={() => exec("insertUnorderedList")}><List size={14} /></button>
          <button type="button" className="mk-btn mk-btn--ghost mk-btn--icon" title="Numbered list" onClick={() => exec("insertOrderedList")}><ListOrdered size={14} /></button>
          <button type="button" className="mk-btn mk-btn--ghost mk-btn--icon" title="Align left" onClick={() => exec("justifyLeft")}><AlignLeft size={14} /></button>
          <button type="button" className="mk-btn mk-btn--ghost mk-btn--icon" title="Align center" onClick={() => exec("justifyCenter")}><AlignCenter size={14} /></button>
          <button type="button" className="mk-btn mk-btn--ghost mk-btn--icon" title="Align right" onClick={() => exec("justifyRight")}><AlignRight size={14} /></button>
        </div>

        <div className={styles.toolbarGroup}>
          <span className="mk-pill">{wordCount} words</span>
          <button type="button" className="mk-btn mk-btn--primary mk-btn--sm" onClick={handleSaveDocx}><Download size={13} /> Save .DOCX</button>
          <button type="button" className="mk-btn mk-btn--sm" onClick={handleSavePdf}><Download size={13} /> Export .PDF</button>
          <button type="button" className="mk-btn mk-btn--sm" onClick={() => window.print()}><Printer size={13} /> Print</button>
        </div>
      </div>

      {tool.mode === "docx-to-html" || tool.mode === "docx-to-md" ? (
        <div className={styles.twoCol}>
          <div className={styles.paperSheet} ref={editorRef} contentEditable suppressContentEditableWarning onInput={(e) => { const h = e.currentTarget.innerHTML; setHtmlContent(h); syncStats(h); }} style={{ minHeight: 460, outline: "none", lineHeight: 1.7 }} />
          <div className={styles.fieldStack}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span className="mk-section-title">{tool.mode === "docx-to-md" ? "Markdown Output" : "HTML Output"}</span>
              <button
                type="button"
                className="mk-btn mk-btn--primary mk-btn--sm"
                onClick={async () => {
                  const out = tool.mode === "docx-to-md" ? htmlToMarkdown(htmlContent) : htmlContent;
                  await navigator.clipboard.writeText(out);
                  notify("Copied converted output");
                }}
              >
                <Copy size={12} /> Copy
              </button>
            </div>
            <pre className="mk-code-block" style={{ minHeight: 420 }}>
              {tool.mode === "docx-to-md" ? htmlToMarkdown(htmlContent) : htmlContent}
            </pre>
          </div>
        </div>
      ) : (
        <div style={{ padding: "28px 20px", background: "var(--bg-muted)", minHeight: 580 }}>
          <div
            ref={editorRef}
            className={styles.paperSheet}
            contentEditable
            suppressContentEditableWarning
            onInput={(e) => {
              const h = e.currentTarget.innerHTML;
              setHtmlContent(h);
              syncStats(h);
              localStorage.setItem("mellokit:docx-draft", h);
            }}
            style={{ minHeight: 640, outline: "none", lineHeight: 1.75, fontSize: 15 }}
          />
        </div>
      )}
    </div>
  );
}
