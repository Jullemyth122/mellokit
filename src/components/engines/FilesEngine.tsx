"use client";

import React, { useEffect, useState } from "react";
import JSZip from "jszip";
import { Copy, Download, Trash2, Upload } from "lucide-react";
import type { ToolDefinition } from "@/types/tool";
import { useMellokit } from "@/context/MellokitContext";
import { downloadBlob, downloadText, formatBytes } from "@/lib/storage";
import styles from "./EngineWorkspace.module.scss";

function detectMagic(bytes: Uint8Array): string {
  const h = [...bytes.slice(0, 8)].map((b) => b.toString(16).padStart(2, "0")).join(" ").toUpperCase();
  if (h.startsWith("25 50 44 46")) return "PDF Document (%PDF)";
  if (h.startsWith("89 50 4E 47")) return "PNG Image";
  if (h.startsWith("FF D8 FF")) return "JPEG Image";
  if (h.startsWith("50 4B 03 04")) return "ZIP / Office OpenXML Archive";
  if (h.startsWith("47 49 46 38")) return "GIF Image";
  if (h.startsWith("52 49 46 46")) return "RIFF (WebP / WAV / AVI)";
  if (h.startsWith("49 44 33") || h.startsWith("FF FB")) return "MP3 Audio";
  if (h.startsWith("1F 8B")) return "GZIP Archive";
  return `Unknown binary / Plain text (${h})`;
}

export function FilesEngine({ tool }: { tool: ToolDefinition }) {
  const { notify, addTrayFile, consumePendingFile } = useMellokit();
  const [files, setFiles] = useState<File[]>([]);
  const [zipEntries, setZipEntries] = useState<{ name: string; size: number; file: JSZip.JSZipObject }[]>([]);
  const [inspectInfo, setInspectInfo] = useState<Record<string, string> | null>(null);
  const [hexDump, setHexDump] = useState("");
  const [prefix, setPrefix] = useState("mellokit_");
  const [chunkLines, setChunkLines] = useState(500);
  const [b64, setB64] = useState("");
  const [fileName, setFileName] = useState("decoded.bin");
  const [dummyKb, setDummyKb] = useState(256);

  const loadFiles = async (list: FileList | File[]) => {
    const arr = Array.from(list);
    if (!arr.length) return;
    setFiles((prev) => (tool.mode === "zip-create" || tool.mode === "batch-rename" || tool.mode === "merge-text" || tool.mode === "manifest" ? [...prev, ...arr] : [arr[0]]));

    const first = arr[0];
    if (tool.mode === "zip-extract") {
      const z = await JSZip.loadAsync(await first.arrayBuffer());
      const entries: { name: string; size: number; file: JSZip.JSZipObject }[] = [];
      z.forEach((rel, obj) => {
        if (!obj.dir) entries.push({ name: rel, size: 0, file: obj });
      });
      setZipEntries(entries);
    } else if (tool.mode === "inspect" || tool.mode === "hex-dump") {
      const buf = await first.arrayBuffer();
      const bytes = new Uint8Array(buf);
      const hashBuf = await crypto.subtle.digest("SHA-256", buf);
      const sha256 = [...new Uint8Array(hashBuf)].map((b) => b.toString(16).padStart(2, "0")).join("");
      setInspectInfo({
        Filename: first.name,
        Size: `${formatBytes(first.size)} (${first.size.toLocaleString()} bytes)`,
        "Declared MIME": first.type || "none",
        "Magic Header": detectMagic(bytes),
        "Last Modified": new Date(first.lastModified).toLocaleString(),
        "SHA-256": sha256,
      });
      const lines: string[] = [];
      const limit = Math.min(bytes.length, 512);
      for (let i = 0; i < limit; i += 16) {
        const slice = bytes.slice(i, i + 16);
        const h = [...slice].map((b) => b.toString(16).padStart(2, "0")).join(" ").padEnd(47, " ");
        const ascii = [...slice].map((b) => (b >= 32 && b <= 126 ? String.fromCharCode(b) : ".")).join("");
        lines.push(`${i.toString(16).padStart(6, "0")}  ${h}  |${ascii}|`);
      }
      setHexDump(lines.join("\n"));
    } else if (tool.mode === "file-base64") {
      const r = new FileReader();
      r.onload = () => setB64(String(r.result || ""));
      r.readAsDataURL(first);
    }
  };

  useEffect(() => {
    const f = consumePendingFile();
    if (f) void loadFiles([f]);
  }, [consumePendingFile]);

  // Dummy file generator (no upload needed)
  if (tool.mode === "dummy") {
    return (
      <div className={styles.pane}>
        <div>
          <label className="mk-label">Dummy File Size: {dummyKb} KB ({(dummyKb / 1024).toFixed(2)} MB)</label>
          <input type="range" className="mk-range" min={10} max={10240} step={10} value={dummyKb} onChange={(e) => setDummyKb(Number(e.target.value))} />
        </div>
        <button
          type="button"
          className="mk-btn mk-btn--primary"
          style={{ alignSelf: "flex-start" }}
          onClick={() => {
            const bytes = new Uint8Array(dummyKb * 1024);
            bytes.fill(65);
            const blob = new Blob([bytes], { type: "application/octet-stream" });
            downloadBlob(blob, `dummy-${dummyKb}kb.bin`);
            notify(`Generated ${dummyKb} KB test file`);
          }}
        >
          <Download size={14} /> Download Dummy File
        </button>
      </div>
    );
  }

  // Base64 -> File downloader
  if (tool.mode === "base64-file") {
    return (
      <div className={styles.pane}>
        <div><label className="mk-label">Output Filename</label><input className="mk-input" style={{ maxWidth: 280 }} value={fileName} onChange={(e) => setFileName(e.target.value)} /></div>
        <textarea className={`${styles.editorArea} ${styles["editorArea--mono"]}`} style={{ minHeight: 160 }} value={b64} onChange={(e) => setB64(e.target.value)} placeholder="Paste Base64 or data:... URL here..." />
        <button
          type="button"
          className="mk-btn mk-btn--primary"
          style={{ alignSelf: "flex-start" }}
          onClick={() => {
            try {
              const pure = b64.includes(",") ? b64.split(",")[1] : b64.trim();
              const bin = Uint8Array.from(atob(pure), (c) => c.charCodeAt(0));
              downloadBlob(new Blob([bin]), fileName || "decoded.bin");
              notify(`Downloaded ${fileName}`);
            } catch {
              notify("Invalid Base64 string");
            }
          }}
        >
          <Download size={14} /> Decode & Download File
        </button>
      </div>
    );
  }

  const runAction = async () => {
    if (!files.length) return;
    if (tool.mode === "zip-create" || tool.mode === "batch-rename") {
      const zip = new JSZip();
      files.forEach((f, i) => {
        const name = tool.mode === "batch-rename" ? `${prefix}${String(i + 1).padStart(2, "0")}_${f.name}` : f.name;
        zip.file(name, f);
      });
      const blob = await zip.generateAsync({ type: "blob" });
      await addTrayFile(blob, `${tool.slug}.zip`, tool.slug);
      downloadBlob(blob, `${tool.slug}.zip`);
      notify("Exported ZIP archive");
    } else if (tool.mode === "merge-text") {
      const texts = await Promise.all(files.map((f) => f.text()));
      let merged = texts.join("\n\n");
      if (tool.config?.csvMode) {
        const parts = texts.map((t, i) => (i === 0 ? t.trim() : t.trim().split("\n").slice(1).join("\n")));
        merged = parts.filter(Boolean).join("\n");
      } else if (tool.config?.jsonMode) {
        merged = JSON.stringify(texts.map((t) => JSON.parse(t)), null, 2);
      }
      downloadText(merged, tool.config?.csvMode ? "merged.csv" : tool.config?.jsonMode ? "merged.json" : "merged.txt");
      notify("Merged files locally");
    } else if (tool.mode === "split-text") {
      const lines = (await files[0].text()).split("\n");
      const zip = new JSZip();
      for (let i = 0; i < lines.length; i += Math.max(1, chunkLines)) {
        zip.file(`part-${Math.floor(i / chunkLines) + 1}.txt`, lines.slice(i, i + chunkLines).join("\n"));
      }
      const blob = await zip.generateAsync({ type: "blob" });
      downloadBlob(blob, "split-parts.zip");
    } else if (tool.mode === "line-endings") {
      const txt = (await files[0].text()).replace(/\r\n/g, "\n");
      downloadText(txt, `lf-${files[0].name}`);
      notify("Converted line endings to Unix LF");
    } else if (tool.mode === "bom-strip") {
      const txt = (await files[0].text()).replace(/^\uFEFF/, "");
      downloadText(txt, `clean-${files[0].name}`);
      notify("Stripped UTF-8 BOM");
    } else if (tool.mode === "manifest") {
      const md = `| File | Size | Type |\n| --- | --- | --- |\n` + files.map((f) => `| ${f.name} | ${formatBytes(f.size)} | ${f.type || "unknown"} |`).join("\n");
      downloadText(md, "manifest.md", "text/markdown");
    }
  };

  if (!files.length) {
    return (
      <div className={styles.dropCenter}>
        <label className={styles.dropBox} style={{ cursor: "pointer" }}>
          <Upload size={26} />
          <div className={styles.dropBoxTitle}>Drop file(s) to open in {tool.name}</div>
          <div className={styles.dropBoxSub}>All inspection, hashing, and ZIP compression happen 100% locally.</div>
          <span className="mk-btn mk-btn--primary">Select File(s)</span>
          <input type="file" multiple className="sr-only" onChange={(e) => e.target.files && void loadFiles(e.target.files)} />
        </label>
      </div>
    );
  }

  return (
    <div className={styles.pane}>
      <div className={styles.toolbarGroup}>
        <label className="mk-btn mk-btn--sm" style={{ cursor: "pointer" }}>
          <Upload size={12} /> Add Files
          <input type="file" multiple className="sr-only" onChange={(e) => e.target.files && void loadFiles(e.target.files)} />
        </label>
        {tool.mode === "batch-rename" && (
          <input className="mk-input" style={{ maxWidth: 200 }} value={prefix} onChange={(e) => setPrefix(e.target.value)} placeholder="Filename prefix" />
        )}
        {tool.mode === "split-text" && (
          <input type="number" className="mk-input" style={{ maxWidth: 140 }} value={chunkLines} onChange={(e) => setChunkLines(Number(e.target.value) || 100)} />
        )}
        {!["inspect", "hex-dump", "zip-extract", "file-base64"].includes(tool.mode) && (
          <button type="button" className="mk-btn mk-btn--primary mk-btn--sm" onClick={runAction}>
            <Download size={13} /> Run & Download
          </button>
        )}
      </div>

      <div className={styles.fieldStack}>
        {files.map((f, i) => (
          <div key={i} className={styles.listCard}>
            <span><strong>{f.name}</strong> · {formatBytes(f.size)}</span>
            <button type="button" className="mk-btn mk-btn--ghost mk-btn--icon" onClick={() => setFiles((p) => p.filter((_, idx) => idx !== i))}><Trash2 size={13} /></button>
          </div>
        ))}
      </div>

      {inspectInfo && (
        <div className={styles.panelCard}>
          {Object.entries(inspectInfo).map(([k, v]) => (
            <div key={k} style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 12.5 }}>
              <span style={{ color: "var(--fg-tertiary)" }}>{k}</span>
              <code style={{ fontFamily: "var(--font-mono)", wordBreak: "break-all", textAlign: "right" }}>{v}</code>
            </div>
          ))}
        </div>
      )}

      {hexDump && <pre className="mk-code-block">{hexDump}</pre>}

      {b64 && (
        <div className={styles.panelCard}>
          <button type="button" className="mk-btn mk-btn--primary mk-btn--sm" style={{ alignSelf: "flex-start" }} onClick={async () => { await navigator.clipboard.writeText(b64); notify("Copied Base64"); }}>
            <Copy size={12} /> Copy Full Base64
          </button>
          <pre className="mk-code-block" style={{ maxHeight: 180 }}>{b64.slice(0, 700)}...</pre>
        </div>
      )}

      {zipEntries.length > 0 && (
        <div className={styles.fieldStack}>
          <div className="mk-section-title">ZIP Contents ({zipEntries.length} files)</div>
          {zipEntries.map((e) => (
            <div key={e.name} className={styles.listCard}>
              <span style={{ fontFamily: "var(--font-mono)", fontSize: 12.5 }}>{e.name}</span>
              <button
                type="button"
                className="mk-btn mk-btn--sm"
                onClick={async () => {
                  const blob = await e.file.async("blob");
                  downloadBlob(blob, e.name.split("/").pop() || e.name);
                }}
              >
                <Download size={12} /> Extract
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
