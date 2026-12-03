"use client";

import React, { useEffect, useRef, useState } from "react";
import { PDFDocument, StandardFonts, degrees, rgb } from "pdf-lib";
import JSZip from "jszip";
import { Download, Trash2, Upload } from "lucide-react";
import type { ToolDefinition } from "@/types/tool";
import { useMellokit } from "@/context/MellokitContext";
import { downloadBlob, formatBytes } from "@/lib/storage";
import styles from "./EngineWorkspace.module.scss";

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

export function PdfEngine({ tool }: { tool: ToolDefinition }) {
  const { notify, addTrayFile, consumePendingFile, setStatusText } = useMellokit();
  const [files, setFiles] = useState<File[]>([]);
  const [pageCounts, setPageCounts] = useState<number[]>([]);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);

  // Mode options
  const [angle, setAngle] = useState(Number(tool.config?.angle ?? 90));
  const [rangeSpec, setRangeSpec] = useState("1-3");
  const [watermarkText, setWatermarkText] = useState((tool.config?.defaultText as string) || "MELLOKIT");
  const [headerText, setHeaderText] = useState("Course Notes · Mellokit");
  const [plainText, setPlainText] = useState("# Study Summary\n\nPaste your essay, syllabus notes, or Markdown here to export a crisp local PDF.\n\nEverything is generated inside your browser using pdf-lib.");
  const [metaTitle, setMetaTitle] = useState("");
  const [metaAuthor, setMetaAuthor] = useState("");
  const [metaInfo, setMetaInfo] = useState<Record<string, string>>({});
  const [coverTitle, setCoverTitle] = useState("Semester Research Paper");
  const [coverSub, setCoverSub] = useState("Prepared with Mellokit");

  // Signature canvas
  const sigRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);

  const loadFiles = async (list: FileList | File[]) => {
    const arr = Array.from(list);
    if (!arr.length) return;
    setFiles((prev) => (tool.mode === "merge" || tool.mode === "images-to-pdf" || tool.mode === "studio" || tool.mode === "page-counter" || tool.mode === "interleave" ? [...prev, ...arr] : [arr[0]]));
    const counts: number[] = [];
    for (const f of arr) {
      if (f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf")) {
        try {
          const doc = await PDFDocument.load(await f.arrayBuffer(), { ignoreEncryption: true });
          counts.push(doc.getPageCount());
          if (arr[0] === f) {
            setMetaTitle(doc.getTitle() || "");
            setMetaAuthor(doc.getAuthor() || "");
            const first = doc.getPage(0);
            setMetaInfo({
              Pages: String(doc.getPageCount()),
              Title: doc.getTitle() || "—",
              Author: doc.getAuthor() || "—",
              Producer: doc.getProducer() || "—",
              FirstPageSize: `${Math.round(first.getWidth())} × ${Math.round(first.getHeight())} pt`,
            });
          }
        } catch {
          counts.push(0);
        }
      } else {
        counts.push(1);
      }
    }
    setPageCounts((prev) => (tool.mode === "merge" || tool.mode === "images-to-pdf" || tool.mode === "studio" || tool.mode === "page-counter" ? [...prev, ...counts] : counts));
    setStatusText(`Loaded ${arr.length} file(s) locally`);
  };

  useEffect(() => {
    const f = consumePendingFile();
    if (f) void loadFiles([f]);
  }, [consumePendingFile]);

  const finishPdf = async (bytes: Uint8Array, filename: string) => {
    const blob = new Blob([bytes as unknown as BlobPart], { type: "application/pdf" });
    await addTrayFile(blob, filename, tool.slug);
    downloadBlob(blob, filename);
    notify(`Exported ${filename} (${formatBytes(blob.size)})`);
  };

  // Text / Markdown to PDF (no file drop needed!)
  if (tool.mode === "text-to-pdf") {
    const exportTextPdf = async () => {
      setBusy(true);
      try {
        const doc = await PDFDocument.create();
        const font = await doc.embedFont(StandardFonts.Helvetica);
        const bold = await doc.embedFont(StandardFonts.HelveticaBold);
        let page = doc.addPage([595, 842]);
        let y = 790;
        const lines = plainText.split("\n");
        for (const raw of lines) {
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

  const runPdfAction = async () => {
    if (!files.length) return;
    setBusy(true);
    try {
      // Images to PDF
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

      // Merge / Studio / Interleave
      if (tool.mode === "merge" || tool.mode === "interleave") {
        const out = await PDFDocument.create();
        const docs = await Promise.all(files.map(async (f) => PDFDocument.load(await f.arrayBuffer(), { ignoreEncryption: true })));
        if (tool.mode === "interleave" && docs.length >= 2) {
          const maxP = Math.max(docs[0].getPageCount(), docs[1].getPageCount());
          for (let i = 0; i < maxP; i++) {
            if (i < docs[0].getPageCount()) {
              const [p] = await out.copyPages(docs[0], [i]); out.addPage(p);
            }
            if (i < docs[1].getPageCount()) {
              const [p] = await out.copyPages(docs[1], [i]); out.addPage(p);
            }
          }
        } else {
          for (const d of docs) {
            const pages = await out.copyPages(d, d.getPageIndices());
            pages.forEach((p) => out.addPage(p));
          }
        }
        await finishPdf(await out.save(), "mellokit-merged.pdf");
        return;
      }

      // Single-PDF operations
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
        const rev = [...src.getPageIndices()].reverse();
        (await out.copyPages(src, rev)).forEach((p) => out.addPage(p));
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
        const doubled = src.getPageIndices().flatMap((i) => [i, i]);
        (await out.copyPages(src, doubled)).forEach((p) => out.addPage(p));
        await finishPdf(await out.save(), `${baseName}-duplicated.pdf`);
        return;
      } else if (tool.mode === "page-numbers" || tool.mode === "header-footer") {
        const font = await src.embedFont(StandardFonts.Helvetica);
        src.getPages().forEach((p, i) => {
          const label = tool.mode === "page-numbers" ? `${i + 1} / ${total}` : `${headerText} — ${i + 1}`;
          p.drawText(label, { x: p.getWidth() / 2 - label.length * 3, y: 20, size: 10, font, color: rgb(0.35, 0.35, 0.4) });
        });
      } else if (tool.mode === "watermark") {
        const font = await src.embedFont(StandardFonts.HelveticaBold);
        src.getPages().forEach((p) => {
          p.drawText(watermarkText || "MELLOKIT", {
            x: p.getWidth() * 0.2,
            y: p.getHeight() * 0.45,
            size: 46,
            font,
            rotate: degrees(35),
            color: rgb(0.55, 0.55, 0.6),
            opacity: 0.28,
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
          <Upload size={26} />
          <div className={styles.dropBoxTitle}>
            Drop {tool.mode === "images-to-pdf" ? "images (PNG / JPG / WebP)" : "PDF file(s)"} here
          </div>
          <div className={styles.dropBoxSub}>
            Processed 100% locally in browser memory via pdf-lib. Your documents never leave your device.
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
                drawingRef.current = true;
                const ctx = sigRef.current!.getContext("2d")!;
                const rect = sigRef.current!.getBoundingClientRect();
                ctx.strokeStyle = "#0a0a0a"; ctx.lineWidth = 2.5; ctx.lineCap = "round";
                ctx.beginPath();
                ctx.moveTo(((e.clientX - rect.left) * 480) / rect.width, ((e.clientY - rect.top) * 160) / rect.height);
              }}
              onPointerMove={(e) => {
                if (!drawingRef.current) return;
                const ctx = sigRef.current!.getContext("2d")!;
                const rect = sigRef.current!.getBoundingClientRect();
                ctx.lineTo(((e.clientX - rect.left) * 480) / rect.width, ((e.clientY - rect.top) * 160) / rect.height);
                ctx.stroke();
              }}
              onPointerUp={() => { drawingRef.current = false; }}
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
          <div>
            <label className="mk-label">Page Range (e.g. 1-3, 5)</label>
            <input className="mk-input" value={rangeSpec} onChange={(e) => setRangeSpec(e.target.value)} />
          </div>
        )}

        {tool.mode === "watermark" && (
          <div>
            <label className="mk-label">Watermark Text</label>
            <input className="mk-input" value={watermarkText} onChange={(e) => setWatermarkText(e.target.value)} />
          </div>
        )}

        {tool.mode === "header-footer" && (
          <div>
            <label className="mk-label">Footer Text</label>
            <input className="mk-input" value={headerText} onChange={(e) => setHeaderText(e.target.value)} />
          </div>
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
