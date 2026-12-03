"use client";

import React, { useEffect, useMemo, useState } from "react";
import yaml from "js-yaml";
import { Copy, Download, RefreshCw } from "lucide-react";
import type { ToolDefinition } from "@/types/tool";
import { useMellokit } from "@/context/MellokitContext";
import { downloadText } from "@/lib/storage";
import styles from "./EngineWorkspace.module.scss";

const SAMPLE_JSON = `{
  "app": "Mellokit",
  "tools": 572,
  "localOnly": true,
  "categories": ["student", "pdf", "images", "developer"],
  "privacy": {
    "uploads": 0,
    "signupRequired": false
  }
}`;

function sortKeysDeep(val: unknown): unknown {
  if (Array.isArray(val)) return val.map(sortKeysDeep);
  if (val && typeof val === "object") {
    return Object.keys(val as Record<string, unknown>)
      .sort()
      .reduce<Record<string, unknown>>((acc, k) => {
        acc[k] = sortKeysDeep((val as Record<string, unknown>)[k]);
        return acc;
      }, {});
  }
  return val;
}

function jsonToTs(val: unknown, name = "Root"): string {
  const infer = (v: unknown, indent = "  "): string => {
    if (v === null) return "null";
    if (Array.isArray(v)) {
      return v.length ? `${infer(v[0], indent)}[]` : "unknown[]";
    }
    if (typeof v === "object") {
      const entries = Object.entries(v as Record<string, unknown>);
      if (!entries.length) return "Record<string, unknown>";
      const body = entries
        .map(([k, val]) => `${indent}${/^[a-zA-Z_$][\w$]*$/.test(k) ? k : JSON.stringify(k)}: ${infer(val, indent + "  ")};`)
        .join("\n");
      return `{\n${body}\n${indent.slice(2)}}`;
    }
    return typeof v;
  };
  return `export interface ${name} ${infer(val)}`;
}

function jsonToZod(val: unknown): string {
  const infer = (v: unknown, indent = "  "): string => {
    if (v === null) return "z.null()";
    if (Array.isArray(v)) return `z.array(${v.length ? infer(v[0], indent) : "z.unknown()"})`;
    if (typeof v === "object") {
      const entries = Object.entries(v as Record<string, unknown>);
      const body = entries
        .map(([k, val]) => `${indent}${JSON.stringify(k)}: ${infer(val, indent + "  ")},`)
        .join("\n");
      return `z.object({\n${body}\n${indent.slice(2)}})`;
    }
    if (typeof v === "string") return "z.string()";
    if (typeof v === "number") return "z.number()";
    if (typeof v === "boolean") return "z.boolean()";
    return "z.unknown()";
  };
  return `import { z } from "zod";\n\nexport const schema = ${infer(val)};`;
}

function jsonToSchema(val: unknown): Record<string, unknown> {
  if (val === null) return { type: "null" };
  if (Array.isArray(val)) {
    return { type: "array", items: val.length ? jsonToSchema(val[0]) : {} };
  }
  if (typeof val === "object") {
    const props: Record<string, unknown> = {};
    const req: string[] = [];
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      props[k] = jsonToSchema(v);
      req.push(k);
    }
    return { type: "object", properties: props, required: req };
  }
  return { type: typeof val };
}

function jsonToXml(val: unknown, tag = "root", indent = ""): string {
  if (val === null || val === undefined) return `${indent}<${tag} />`;
  if (Array.isArray(val)) {
    return val.map((item) => jsonToXml(item, "item", indent)).join("\n");
  }
  if (typeof val === "object") {
    const inner = Object.entries(val as Record<string, unknown>)
      .map(([k, v]) => jsonToXml(v, k.replace(/[^a-zA-Z0-9_-]/g, "_"), indent + "  "))
      .join("\n");
    return `${indent}<${tag}>\n${inner}\n${indent}</${tag}>`;
  }
  return `${indent}<${tag}>${String(val).replace(/&/g, "&amp;").replace(/</g, "&lt;")}</${tag}>`;
}

function flattenObj(obj: unknown, prefix = "", res: Record<string, unknown> = {}): Record<string, unknown> {
  if (obj && typeof obj === "object" && !Array.isArray(obj)) {
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      const next = prefix ? `${prefix}.${k}` : k;
      if (v && typeof v === "object" && !Array.isArray(v)) flattenObj(v, next, res);
      else res[next] = v;
    }
  }
  return res;
}

function unflattenObj(obj: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    const parts = k.split(".");
    let cur = out;
    parts.forEach((p, idx) => {
      if (idx === parts.length - 1) cur[p] = v;
      else {
        if (!cur[p] || typeof cur[p] !== "object") cur[p] = {};
        cur = cur[p] as Record<string, unknown>;
      }
    });
  }
  return out;
}

function randomId(type: string): string {
  if (type === "uuid") return crypto.randomUUID();
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  if (type === "objectid") {
    const ts = Math.floor(Date.now() / 1000).toString(16).padStart(8, "0");
    return (
      ts +
      [...bytes.slice(0, 8)]
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("")
    );
  }
  const alphabet =
    type === "ulid"
      ? "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
      : "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_-";
  const len = type === "ulid" ? 26 : 21;
  const arr = new Uint8Array(len);
  crypto.getRandomValues(arr);
  return [...arr].map((b) => alphabet[b % alphabet.length]).join("");
}

const HTTP_CODES: [number, string, string][] = [
  [200, "OK", "Request succeeded."],
  [201, "Created", "New resource created successfully."],
  [204, "No Content", "Success with empty response body."],
  [301, "Moved Permanently", "Permanent redirect; SEO link equity transfers."],
  [302, "Found", "Temporary redirect."],
  [304, "Not Modified", "Cached resource is still fresh."],
  [400, "Bad Request", "Malformed syntax or invalid parameters."],
  [401, "Unauthorized", "Missing or invalid authentication credentials."],
  [403, "Forbidden", "Authenticated, but lacking permission."],
  [404, "Not Found", "Requested resource does not exist."],
  [409, "Conflict", "Resource state conflict (e.g. duplicate key)."],
  [413, "Payload Too Large", "Request body exceeds server limit."],
  [422, "Unprocessable Entity", "Valid JSON/syntax, failed validation rules."],
  [429, "Too Many Requests", "Rate limit exceeded; retry with backoff."],
  [500, "Internal Server Error", "Unhandled exception on the server."],
  [502, "Bad Gateway", "Upstream server returned an invalid response."],
  [503, "Service Unavailable", "Server overloaded or in maintenance."],
  [504, "Gateway Timeout", "Upstream server failed to respond in time."],
];

const MIME_TYPES: [string, string][] = [
  [".json", "application/json"],
  [".pdf", "application/pdf"],
  [".png", "image/png"],
  [".jpg / .jpeg", "image/jpeg"],
  [".webp", "image/webp"],
  [".svg", "image/svg+xml"],
  [".csv", "text/csv"],
  [".html", "text/html"],
  [".css", "text/css"],
  [".js / .mjs", "text/javascript"],
  [".zip", "application/zip"],
  [".mp3", "audio/mpeg"],
  [".wav", "audio/wav"],
  [".mp4", "video/mp4"],
  [".woff2", "font/woff2"],
  [".xml", "application/xml"],
  [".md", "text/markdown"],
];

export function DevEngine({ tool }: { tool: ToolDefinition }) {
  const { notify, consumePendingFile } = useMellokit();
  const [input, setInput] = useState(
    tool.mode === "json-studio" || tool.mode === "json-transform"
      ? SAMPLE_JSON
      : ""
  );
  const [indent, setIndent] = useState(2);
  const [sortKeys, setSortKeys] = useState(Boolean(tool.config?.sortKeys));
  const [jsonTab, setJsonTab] = useState<string>(
    (tool.config?.defaultTab as string) || "raw"
  );

  useEffect(() => {
    const f = consumePendingFile();
    if (f) {
      void f.text().then((t) => {
        setInput(t);
        notify(`Loaded ${f.name}`);
      });
    }
  }, [consumePendingFile, notify]);

  const copy = async (s: string) => {
    await navigator.clipboard.writeText(s);
    notify("Copied to clipboard");
  };

  // 1. JSON Studio
  if (tool.mode === "json-studio") {
    const parsed = useMemo(() => {
      try {
        const raw = JSON.parse(input);
        return { ok: true as const, data: sortKeys ? sortKeysDeep(raw) : raw };
      } catch (e) {
        return { ok: false as const, error: (e as Error).message };
      }
    }, [input, sortKeys]);

    const derived = useMemo(() => {
      if (!parsed.ok) return "";
      if (jsonTab === "yaml") return yaml.dump(parsed.data);
      if (jsonTab === "ts") return jsonToTs(parsed.data);
      if (jsonTab === "zod") return jsonToZod(parsed.data);
      if (jsonTab === "schema") return JSON.stringify({ $schema: "http://json-schema.org/draft-07/schema#", ...jsonToSchema(parsed.data) }, null, 2);
      if (jsonTab === "xml") return jsonToXml(parsed.data);
      return JSON.stringify(parsed.data, null, indent);
    }, [parsed, jsonTab, indent]);

    return (
      <div className={styles.splitLayout}>
        <div className={styles.pane}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
            <div className="mk-tabs">
              {["raw", "tree", "yaml", "ts", "zod", "schema", "xml"].map((t) => (
                <button key={t} type="button" data-active={jsonTab === t} onClick={() => setJsonTab(t)}>
                  {t.toUpperCase()}
                </button>
              ))}
            </div>
            <div className={styles.toolbarGroup}>
              <button
                type="button"
                className="mk-btn mk-btn--sm"
                onClick={() => parsed.ok && setInput(JSON.stringify(parsed.data, null, indent))}
              >
                Beautify
              </button>
              <button
                type="button"
                className="mk-btn mk-btn--sm"
                onClick={() => parsed.ok && setInput(JSON.stringify(parsed.data))}
              >
                Minify
              </button>
              <button
                type="button"
                className="mk-btn mk-btn--primary mk-btn--sm"
                onClick={() => copy(jsonTab === "raw" ? input : derived)}
              >
                <Copy size={12} /> Copy
              </button>
            </div>
          </div>

          {jsonTab === "raw" ? (
            <textarea
              aria-label="Raw JSON input"
              className={`${styles.editorArea} ${styles["editorArea--mono"]}`}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Paste JSON here..."
            />
          ) : jsonTab === "tree" && parsed.ok ? (
            <div className={styles.panelCard} style={{ minHeight: 380, overflow: "auto", fontFamily: "var(--font-mono)", fontSize: 12.5 }}>
              {(() => {
                const renderNode = (val: unknown, label?: string, depth = 0): React.ReactNode => {
                  if (val !== null && typeof val === "object") {
                    const isArr = Array.isArray(val);
                    const entries = isArr ? val.map((v, i) => [String(i), v] as const) : Object.entries(val as Record<string, unknown>);
                    return (
                      <details key={`${label}-${depth}`} open={depth < 2} style={{ marginLeft: depth ? 16 : 0, marginBottom: 4 }}>
                        <summary style={{ cursor: "pointer", fontWeight: 600, color: "var(--fg-primary)" }}>
                          {label !== undefined && <span style={{ color: "var(--accent-brand)" }}>{label}: </span>}
                          <span style={{ color: "var(--fg-tertiary)" }}>{isArr ? `Array(${entries.length})` : `Object(${entries.length})`}</span>
                        </summary>
                        <div style={{ borderLeft: "1px dashed var(--border-default)", paddingLeft: 10, marginTop: 4 }}>
                          {entries.map(([k, v]) => renderNode(v, k, depth + 1))}
                        </div>
                      </details>
                    );
                  }
                  return (
                    <div key={`${label}-${depth}`} style={{ marginLeft: depth ? 16 : 0, marginBottom: 3 }}>
                      {label !== undefined && <span style={{ color: "var(--accent-brand)", fontWeight: 600 }}>{label}: </span>}
                      <span style={{ color: typeof val === "string" ? "var(--accent-success)" : typeof val === "number" ? "var(--accent-coral)" : "var(--fg-secondary)" }}>
                        {JSON.stringify(val)}
                      </span>
                    </div>
                  );
                };
                return renderNode(parsed.data, "root", 0);
              })()}
            </div>
          ) : (
            <pre className="mk-code-block" style={{ minHeight: 380 }}>
              {parsed.ok ? derived : `Syntax Error: ${parsed.error}`}
            </pre>
          )}
        </div>

        <aside className={styles.inspector}>
          <div className="mk-section-title">Validation</div>
          <div className={styles.panelCard}>
            <div style={{ fontWeight: 600, color: parsed.ok ? "var(--accent-success)" : "var(--accent-danger)" }}>
              {parsed.ok ? "Valid JSON" : "Invalid JSON"}
            </div>
            {!parsed.ok && (
              <div style={{ fontSize: 12, fontFamily: "var(--font-mono)", color: "var(--accent-danger)" }}>
                {parsed.error}
              </div>
            )}
            <div style={{ fontSize: 12, color: "var(--fg-tertiary)" }}>
              {new TextEncoder().encode(input).length} bytes
            </div>
          </div>

          <div className="mk-section-title">Formatting</div>
          <div className="mk-tabs">
            {[2, 4].map((sp) => (
              <button key={sp} type="button" data-active={indent === sp} onClick={() => setIndent(sp)}>
                {sp} spaces
              </button>
            ))}
          </div>

          <label style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12.5 }}>
            <span>Sort keys alphabetically</span>
            <input type="checkbox" checked={sortKeys} onChange={(e) => setSortKeys(e.target.checked)} />
          </label>

          <button
            type="button"
            className="mk-btn"
            disabled={!parsed.ok}
            onClick={() =>
              downloadText(
                jsonTab === "raw" ? input : derived,
                `mellokit.${jsonTab === "yaml" ? "yaml" : jsonTab === "ts" || jsonTab === "zod" ? "ts" : jsonTab === "xml" ? "xml" : "json"}`
              )
            }
          >
            <Download size={13} /> Download Output
          </button>
        </aside>
      </div>
    );
  }

  // 2. YAML to JSON
  if (tool.mode === "yaml-to-json") {
    const [yml, setYml] = useState("name: Mellokit\nversion: 1.0\nlocal: true\ntools:\n  - pdf\n  - images\n  - student");
    let out = "";
    try {
      out = JSON.stringify(yaml.load(yml), null, 2);
    } catch (e) {
      out = `YAML Parse Error: ${(e as Error).message}`;
    }
    return (
      <div className={styles.twoCol}>
        <div className={styles.fieldStack}>
          <span className="mk-section-title">YAML Input</span>
          <textarea className={`${styles.editorArea} ${styles["editorArea--mono"]}`} value={yml} onChange={(e) => setYml(e.target.value)} />
        </div>
        <div className={styles.fieldStack}>
          <div style={{ display: "flex", justifyContent: "space-between" }}>
            <span className="mk-section-title">JSON Output</span>
            <button type="button" className="mk-btn mk-btn--primary mk-btn--sm" onClick={() => copy(out)}><Copy size={12} /> Copy</button>
          </div>
          <pre className="mk-code-block" style={{ minHeight: 360 }}>{out}</pre>
        </div>
      </div>
    );
  }

  // 3. JSON Transforms (flatten, unflatten, jsonl, css-vars, to-env, paths)
  if (tool.mode === "json-transform") {
    const op = (tool.config?.op as string) || "flatten";
    let out = "";
    try {
      if (op === "jsonl") {
        const lines = input.trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
        out = JSON.stringify(lines, null, 2);
      } else {
        const obj = JSON.parse(input);
        if (op === "flatten") out = JSON.stringify(flattenObj(obj), null, 2);
        else if (op === "unflatten") out = JSON.stringify(unflattenObj(obj), null, 2);
        else if (op === "css-vars") {
          const flat = flattenObj(obj);
          out = `:root {\n${Object.entries(flat).map(([k, v]) => `  --${k.replace(/\./g, "-")}: ${v};`).join("\n")}\n}`;
        } else if (op === "to-env") {
          const flat = flattenObj(obj);
          out = Object.entries(flat).map(([k, v]) => `${k.replace(/[^a-zA-Z0-9]/g, "_").toUpperCase()}=${JSON.stringify(String(v))}`).join("\n");
        } else if (op === "paths") {
          out = Object.keys(flattenObj(obj)).join("\n");
        }
      }
    } catch (e) {
      out = `Error: ${(e as Error).message}`;
    }
    return (
      <div className={styles.twoCol}>
        <div className={styles.fieldStack}>
          <span className="mk-section-title">JSON Input</span>
          <textarea className={`${styles.editorArea} ${styles["editorArea--mono"]}`} value={input} onChange={(e) => setInput(e.target.value)} />
        </div>
        <div className={styles.fieldStack}>
          <div style={{ display: "flex", justifyContent: "space-between" }}>
            <span className="mk-section-title">Result</span>
            <button type="button" className="mk-btn mk-btn--primary mk-btn--sm" onClick={() => copy(out)}><Copy size={12} /> Copy</button>
          </div>
          <pre className="mk-code-block" style={{ minHeight: 360 }}>{out}</pre>
        </div>
      </div>
    );
  }

  // 4. Regex Tester
  if (tool.mode === "regex") {
    const [pattern, setPattern] = useState("\\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}\\b");
    const [flags, setFlags] = useState("g");
    const [sample, setSample] = useState("Contact hello@mellokit.com or team@university.edu before Friday.");
    const [replaceWith, setReplaceWith] = useState("[EMAIL]");
    let matches: string[] = [];
    let replaced = "";
    let err = "";
    try {
      const re = new RegExp(pattern, flags);
      matches = [...sample.matchAll(new RegExp(pattern, flags.includes("g") ? flags : flags + "g"))].map((m) => m[0]);
      replaced = sample.replace(re, replaceWith);
    } catch (e) {
      err = (e as Error).message;
    }
    return (
      <div className={styles.splitLayout}>
        <div className={styles.pane}>
          <div className={styles.fieldRow}>
            <div>
              <label className="mk-label">Regular Expression Pattern</label>
              <input className="mk-input" style={{ fontFamily: "var(--font-mono)" }} value={pattern} onChange={(e) => setPattern(e.target.value)} />
            </div>
            <div>
              <label className="mk-label">Flags (g, i, m, s)</label>
              <input className="mk-input" style={{ fontFamily: "var(--font-mono)" }} value={flags} onChange={(e) => setFlags(e.target.value)} />
            </div>
          </div>
          <div>
            <label className="mk-label">Test String</label>
            <textarea className={`${styles.editorArea} ${styles["editorArea--mono"]}`} style={{ minHeight: 160 }} value={sample} onChange={(e) => setSample(e.target.value)} />
          </div>
          <div>
            <label className="mk-label">Replacement Template (optional)</label>
            <input className="mk-input" value={replaceWith} onChange={(e) => setReplaceWith(e.target.value)} />
          </div>
          <div>
            <span className="mk-section-title">Replaced Preview</span>
            <pre className="mk-code-block" style={{ marginTop: 6 }}>{err || replaced}</pre>
          </div>
        </div>
        <aside className={styles.inspector}>
          <div className="mk-section-title">Matches ({matches.length})</div>
          {err ? (
            <div style={{ color: "var(--accent-danger)", fontSize: 12.5 }}>{err}</div>
          ) : matches.length === 0 ? (
            <div style={{ color: "var(--fg-tertiary)", fontSize: 12.5 }}>No matches found.</div>
          ) : (
            <div className={styles.fieldStack}>
              {matches.map((m, i) => (
                <div key={i} className={styles.listCard}>
                  <code style={{ fontFamily: "var(--font-mono)", fontSize: 12 }}>{m}</code>
                  <button type="button" className="mk-btn mk-btn--ghost mk-btn--sm" onClick={() => copy(m)}>Copy</button>
                </div>
              ))}
              <button type="button" className="mk-btn mk-btn--primary mk-btn--sm" onClick={() => copy(matches.join("\n"))}>
                <Copy size={12} /> Copy All Matches
              </button>
            </div>
          )}
        </aside>
      </div>
    );
  }

  // 5. JWT Decoder
  if (tool.mode === "jwt") {
    const [token, setToken] = useState(
      "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJzdHVkZW50XzQyIiwibmFtZSI6IkFsZXggQ2hlbiIsInJvbGUiOiJkZXZlbG9wZXIiLCJpYXQiOjE3MzU2ODk2MDB9.signature_placeholder"
    );
    const decodePart = (p?: string) => {
      if (!p) return null;
      const pad = p.replace(/-/g, "+").replace(/_/g, "/");
      const json = atob(pad + "=".repeat((4 - (pad.length % 4)) % 4));
      return JSON.parse(json);
    };
    const parts = token.trim().split(".");
    let header: unknown = null;
    let payload: unknown = null;
    let err = "";
    try {
      header = decodePart(parts[0]);
      payload = decodePart(parts[1]);
    } catch {
      err = "Paste a valid 3-part JWT (header.payload.signature).";
    }
    return (
      <div className={styles.pane}>
        <label className="mk-label">JWT Token (decoded 100% offline — never sent over network)</label>
        <textarea className={`${styles.editorArea} ${styles["editorArea--mono"]}`} style={{ minHeight: 110 }} value={token} onChange={(e) => setToken(e.target.value)} />
        {err ? (
          <div style={{ color: "var(--accent-danger)" }}>{err}</div>
        ) : (
          <div className={styles.fieldRow}>
            <div>
              <div className="mk-section-title" style={{ marginBottom: 6 }}>Header</div>
              <pre className="mk-code-block">{JSON.stringify(header, null, 2)}</pre>
            </div>
            <div>
              <div className="mk-section-title" style={{ marginBottom: 6 }}>Payload Claims</div>
              <pre className="mk-code-block">{JSON.stringify(payload, null, 2)}</pre>
            </div>
          </div>
        )}
      </div>
    );
  }

  // 6. Codecs (Base64, URL, HTML Entities, Escapes, Headers, Hex)
  if (tool.mode === "codec") {
    const codec = (tool.config?.codec as string) || "base64-encode";
    const [val, setVal] = useState("");
    let out = "";
    try {
      if (codec === "base64-encode") out = btoa(unescape(encodeURIComponent(val)));
      else if (codec === "base64-decode") out = val ? decodeURIComponent(escape(atob(val.trim()))) : "";
      else if (codec === "base64url") out = btoa(unescape(encodeURIComponent(val))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
      else if (codec === "url-encode") out = encodeURIComponent(val);
      else if (codec === "url-decode") out = decodeURIComponent(val);
      else if (codec === "html-encode") out = val.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
      else if (codec === "html-decode") out = val.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
      else if (codec === "json-escape") out = JSON.stringify(val);
      else if (codec === "regex-escape") out = val.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      else if (codec === "shell-escape") out = `'${val.replace(/'/g, `'\\''`)}'`;
      else if (codec === "headers-to-json") {
        const map: Record<string, string> = {};
        val.split("\n").forEach((line) => {
          const i = line.indexOf(":");
          if (i > 0) map[line.slice(0, i).trim()] = line.slice(i + 1).trim();
        });
        out = JSON.stringify(map, null, 2);
      } else if (codec === "hex-decode") {
        const bytes = val.trim().split(/[\s,]+/).filter(Boolean).map((h) => parseInt(h, 16));
        out = new TextDecoder().decode(new Uint8Array(bytes));
      }
    } catch (e) {
      out = `Decode Error: ${(e as Error).message}`;
    }
    return (
      <div className={styles.twoCol}>
        <div className={styles.fieldStack}>
          <span className="mk-section-title">Input</span>
          <textarea className={`${styles.editorArea} ${styles["editorArea--mono"]}`} value={val} onChange={(e) => setVal(e.target.value)} placeholder="Paste string here..." />
        </div>
        <div className={styles.fieldStack}>
          <div style={{ display: "flex", justifyContent: "space-between" }}>
            <span className="mk-section-title">Output</span>
            <button type="button" className="mk-btn mk-btn--primary mk-btn--sm" onClick={() => copy(out)} disabled={!out}><Copy size={12} /> Copy</button>
          </div>
          <textarea className={`${styles.editorArea} ${styles["editorArea--mono"]}`} readOnly value={out} />
        </div>
      </div>
    );
  }

  // 7. ID Generators (UUID, ULID, NanoID, ObjectId)
  if (tool.mode === "id-gen") {
    const idType = (tool.config?.idType as string) || "uuid";
    const [count, setCount] = useState(Number(tool.config?.count) || 10);
    const [ids, setIds] = useState<string[]>(() => Array.from({ length: Number(tool.config?.count) || 10 }, () => randomId(idType)));
    const regen = (n = count) => setIds(Array.from({ length: n }, () => randomId(idType)));
    return (
      <div className={styles.pane}>
        <div className={styles.toolbarGroup}>
          <label className="mk-label" style={{ margin: 0 }}>Count:</label>
          <input type="number" className="mk-input" style={{ width: 90 }} min={1} max={200} value={count} onChange={(e) => { const n = Math.min(200, Math.max(1, Number(e.target.value) || 1)); setCount(n); regen(n); }} />
          <button type="button" className="mk-btn mk-btn--primary" onClick={() => regen()}><RefreshCw size={13} /> Regenerate</button>
          <button type="button" className="mk-btn" onClick={() => copy(ids.join("\n"))}><Copy size={13} /> Copy All</button>
        </div>
        <pre className="mk-code-block">{ids.join("\n")}</pre>
      </div>
    );
  }

  // 8. Chmod Calculator
  if (tool.mode === "chmod") {
    const [perms, setPerms] = useState([true, true, true, true, false, true, true, false, true]);
    const calc = (offset: number) => (perms[offset] ? 4 : 0) + (perms[offset + 1] ? 2 : 0) + (perms[offset + 2] ? 1 : 0);
    const octal = `${calc(0)}${calc(3)}${calc(6)}`;
    const sym = [0, 3, 6].map((o) => `${perms[o] ? "r" : "-"}${perms[o + 1] ? "w" : "-"}${perms[o + 2] ? "x" : "-"}`).join("");
    const groups = ["Owner", "Group", "Public"];
    const bits = ["Read (4)", "Write (2)", "Execute (1)"];
    return (
      <div className={styles.pane}>
        <div className={styles.resultHero}>
          <div className={styles.resultBig}>chmod {octal} filename</div>
          <div className={styles.resultSub}>Symbolic: -{sym}</div>
        </div>
        <div className={styles.fieldRow} style={{ gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))" }}>
          {groups.map((g, gi) => (
            <div key={g} className={styles.panelCard}>
              <div className="mk-section-title">{g} ({calc(gi * 3)})</div>
              {bits.map((b, bi) => {
                const idx = gi * 3 + bi;
                return (
                  <label key={b} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
                    <input type="checkbox" checked={perms[idx]} onChange={(e) => setPerms((p) => p.map((v, i) => (i === idx ? e.target.checked : v)))} />
                    {b}
                  </label>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    );
  }

  // 9. CIDR Subnet Calculator
  if (tool.mode === "cidr") {
    const [cidr, setCidr] = useState("192.168.1.0/24");
    const [ipStr, prefixStr] = cidr.split("/");
    const parts = (ipStr || "").split(".").map(Number);
    const prefix = Math.min(32, Math.max(0, Number(prefixStr ?? 24)));
    const valid = parts.length === 4 && parts.every((n) => Number.isInteger(n) && n >= 0 && n <= 255);
    const ipInt = valid ? (((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0) : 0;
    const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
    const network = (ipInt & mask) >>> 0;
    const broadcast = (network | (~mask >>> 0)) >>> 0;
    const toIp = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join(".");
    const hosts = prefix >= 31 ? 0 : Math.pow(2, 32 - prefix) - 2;
    return (
      <div className={styles.pane}>
        <div>
          <label className="mk-label">IPv4 Address / CIDR Prefix</label>
          <input className="mk-input" style={{ fontFamily: "var(--font-mono)" }} value={cidr} onChange={(e) => setCidr(e.target.value)} />
        </div>
        {valid ? (
          <div className="mk-stat-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))" }}>
            <div className="mk-stat-box"><div className="mk-stat-box__label">Network Address</div><div className="mk-stat-box__value" style={{ fontSize: 15 }}>{toIp(network)}</div></div>
            <div className="mk-stat-box"><div className="mk-stat-box__label">Broadcast</div><div className="mk-stat-box__value" style={{ fontSize: 15 }}>{toIp(broadcast)}</div></div>
            <div className="mk-stat-box"><div className="mk-stat-box__label">Subnet Mask</div><div className="mk-stat-box__value" style={{ fontSize: 15 }}>{toIp(mask)}</div></div>
            <div className="mk-stat-box"><div className="mk-stat-box__label">Usable Hosts</div><div className="mk-stat-box__value" style={{ fontSize: 15 }}>{hosts.toLocaleString()}</div></div>
            <div className="mk-stat-box"><div className="mk-stat-box__label">First Usable</div><div className="mk-stat-box__value" style={{ fontSize: 15 }}>{toIp(network + 1)}</div></div>
            <div className="mk-stat-box"><div className="mk-stat-box__label">32-bit Integer</div><div className="mk-stat-box__value" style={{ fontSize: 15 }}>{ipInt}</div></div>
          </div>
        ) : (
          <div style={{ color: "var(--accent-danger)" }}>Enter valid IPv4/CIDR like 10.0.0.0/16</div>
        )}
      </div>
    );
  }

  // 10. Number Base Converter & Bitwise
  if (tool.mode === "base-convert" || tool.mode === "bitwise") {
    const [dec, setDec] = useState("255");
    const [bVal, setBVal] = useState("15");
    const a = parseInt(dec, 10) || 0;
    const b = parseInt(bVal, 10) || 0;
    return (
      <div className={styles.pane}>
        <div className={styles.fieldRow}>
          <div>
            <label className="mk-label">Decimal Number A</label>
            <input type="number" className="mk-input" value={dec} onChange={(e) => setDec(e.target.value)} />
          </div>
          {tool.mode === "bitwise" && (
            <div>
              <label className="mk-label">Decimal Number B</label>
              <input type="number" className="mk-input" value={bVal} onChange={(e) => setBVal(e.target.value)} />
            </div>
          )}
        </div>
        <div className="mk-stat-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))" }}>
          <div className="mk-stat-box"><div className="mk-stat-box__label">Binary (Base 2)</div><div className="mk-stat-box__value" style={{ fontSize: 15, fontFamily: "var(--font-mono)" }}>{(a >>> 0).toString(2)}</div></div>
          <div className="mk-stat-box"><div className="mk-stat-box__label">Octal (Base 8)</div><div className="mk-stat-box__value" style={{ fontSize: 15, fontFamily: "var(--font-mono)" }}>{(a >>> 0).toString(8)}</div></div>
          <div className="mk-stat-box"><div className="mk-stat-box__label">Hex (Base 16)</div><div className="mk-stat-box__value" style={{ fontSize: 15, fontFamily: "var(--font-mono)" }}>0x{(a >>> 0).toString(16).toUpperCase()}</div></div>
          <div className="mk-stat-box"><div className="mk-stat-box__label">Base 36</div><div className="mk-stat-box__value" style={{ fontSize: 15, fontFamily: "var(--font-mono)" }}>{Math.abs(a).toString(36).toUpperCase()}</div></div>
          {tool.mode === "bitwise" && (
            <>
              <div className="mk-stat-box"><div className="mk-stat-box__label">A AND B</div><div className="mk-stat-box__value">{a & b}</div></div>
              <div className="mk-stat-box"><div className="mk-stat-box__label">A OR B</div><div className="mk-stat-box__value">{a | b}</div></div>
              <div className="mk-stat-box"><div className="mk-stat-box__label">A XOR B</div><div className="mk-stat-box__value">{a ^ b}</div></div>
              <div className="mk-stat-box"><div className="mk-stat-box__label">A &lt;&lt; 1 / A &gt;&gt; 1</div><div className="mk-stat-box__value">{a << 1} / {a >> 1}</div></div>
            </>
          )}
        </div>
      </div>
    );
  }

  // 11. Unix Timestamp Converter
  if (tool.mode === "timestamp") {
    const [ts, setTs] = useState(() => String(Math.floor(Date.now() / 1000)));
    const num = Number(ts);
    const ms = Math.abs(num) > 1e11 ? num : num * 1000;
    const d = new Date(ms);
    const valid = !Number.isNaN(d.getTime());
    return (
      <div className={styles.pane}>
        <div className={styles.toolbarGroup}>
          <input className="mk-input" style={{ maxWidth: 260, fontFamily: "var(--font-mono)" }} value={ts} onChange={(e) => setTs(e.target.value)} />
          <button type="button" className="mk-btn" onClick={() => setTs(String(Math.floor(Date.now() / 1000)))}>Now (sec)</button>
          <button type="button" className="mk-btn" onClick={() => setTs(String(Date.now()))}>Now (ms)</button>
        </div>
        {valid && (
          <div className="mk-stat-grid">
            <div className="mk-stat-box"><div className="mk-stat-box__label">ISO 8601 (UTC)</div><div className="mk-stat-box__value" style={{ fontSize: 14, fontFamily: "var(--font-mono)" }}>{d.toISOString()}</div></div>
            <div className="mk-stat-box"><div className="mk-stat-box__label">Local Time</div><div className="mk-stat-box__value" style={{ fontSize: 14 }}>{d.toLocaleString()}</div></div>
            <div className="mk-stat-box"><div className="mk-stat-box__label">Seconds</div><div className="mk-stat-box__value" style={{ fontSize: 14, fontFamily: "var(--font-mono)" }}>{Math.floor(ms / 1000)}</div></div>
            <div className="mk-stat-box"><div className="mk-stat-box__label">Milliseconds</div><div className="mk-stat-box__value" style={{ fontSize: 14, fontFamily: "var(--font-mono)" }}>{ms}</div></div>
          </div>
        )}
      </div>
    );
  }

  // 12. Cron Parser
  if (tool.mode === "cron") {
    const [cron, setCron] = useState("*/15 9-17 * * 1-5");
    const [min, hr, dom, mon, dow] = cron.trim().split(/\s+/);
    const valid = Boolean(min && hr && dom && mon && dow);
    const presets = [
      ["Every 5 minutes", "*/5 * * * *"],
      ["Every hour", "0 * * * *"],
      ["Daily at 9:00 AM", "0 9 * * *"],
      ["Weekdays at 9 AM", "0 9 * * 1-5"],
      ["1st of month", "0 0 1 * *"],
    ];
    return (
      <div className={styles.pane}>
        <label className="mk-label">5-Field Cron Expression (min hour day month weekday)</label>
        <input className="mk-input" style={{ fontFamily: "var(--font-mono)", fontSize: 16, height: 42 }} value={cron} onChange={(e) => setCron(e.target.value)} />
        <div className={styles.toolbarGroup}>
          {presets.map(([label, expr]) => (
            <button key={label} type="button" className="mk-btn mk-btn--sm" onClick={() => setCron(expr)}>{label}</button>
          ))}
        </div>
        {valid ? (
          <div className="mk-stat-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))" }}>
            <div className="mk-stat-box"><div className="mk-stat-box__label">Minute</div><div className="mk-stat-box__value">{min}</div></div>
            <div className="mk-stat-box"><div className="mk-stat-box__label">Hour</div><div className="mk-stat-box__value">{hr}</div></div>
            <div className="mk-stat-box"><div className="mk-stat-box__label">Day of Month</div><div className="mk-stat-box__value">{dom}</div></div>
            <div className="mk-stat-box"><div className="mk-stat-box__label">Month</div><div className="mk-stat-box__value">{mon}</div></div>
            <div className="mk-stat-box"><div className="mk-stat-box__label">Day of Week</div><div className="mk-stat-box__value">{dow}</div></div>
          </div>
        ) : (
          <div style={{ color: "var(--accent-danger)" }}>Enter 5 space-separated cron fields.</div>
        )}
      </div>
    );
  }

  // 13. SEO Meta Tags + Live Google SERP & X Card Preview
  if (tool.mode === "meta-tags") {
    const [title, setTitle] = useState("Mellokit — 548 Free Local Browser Tools");
    const [desc, setDesc] = useState("Merge PDFs, compress images, calculate GPA, format APA citations & JSON — 100% locally in your browser with zero uploads.");
    const [url, setUrl] = useState("https://mellokit.com/");
    const [image, setImage] = useState("https://mellokit.com/og.png");
    const code = `<title>${title}</title>\n<meta name="description" content="${desc}" />\n<link rel="canonical" href="${url}" />\n<meta property="og:title" content="${title}" />\n<meta property="og:description" content="${desc}" />\n<meta property="og:url" content="${url}" />\n<meta property="og:image" content="${image}" />\n<meta name="twitter:card" content="summary_large_image" />\n<meta name="twitter:title" content="${title}" />\n<meta name="twitter:description" content="${desc}" />`;
    return (
      <div className={styles.twoCol}>
        <div className={styles.fieldStack}>
          <div><label className="mk-label">Title ({title.length}/60 recommended)</label><input className="mk-input" value={title} onChange={(e) => setTitle(e.target.value)} /></div>
          <div><label className="mk-label">Meta Description ({desc.length}/160 recommended)</label><textarea className="mk-textarea" style={{ minHeight: 80 }} value={desc} onChange={(e) => setDesc(e.target.value)} /></div>
          <div><label className="mk-label">Canonical URL</label><input className="mk-input" value={url} onChange={(e) => setUrl(e.target.value)} /></div>
          <div><label className="mk-label">OpenGraph Image URL</label><input className="mk-input" value={image} onChange={(e) => setImage(e.target.value)} /></div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span className="mk-section-title">Generated HTML</span>
            <button type="button" className="mk-btn mk-btn--primary mk-btn--sm" onClick={() => copy(code)}><Copy size={12} /> Copy Tags</button>
          </div>
          <pre className="mk-code-block">{code}</pre>
        </div>
        <div className={styles.fieldStack}>
          <span className="mk-section-title">Google Search Preview</span>
          <div className={styles.panelCard}>
            <div style={{ fontSize: 12, color: "var(--fg-tertiary)" }}>{url}</div>
            <div style={{ fontSize: 18, color: "#1a0dab", fontWeight: 500, lineHeight: 1.3 }}>{title}</div>
            <div style={{ fontSize: 13, color: "var(--fg-secondary)", lineHeight: 1.5 }}>{desc}</div>
          </div>
        </div>
      </div>
    );
  }

  // 14. UTM Link Builder
  if (tool.mode === "utm") {
    const [base, setBase] = useState("https://mellokit.com/tools/gpa-calculator");
    const [source, setSource] = useState("tiktok");
    const [medium, setMedium] = useState("social");
    const [campaign, setCampaign] = useState("back-to-school");
    let built = base;
    try {
      const u = new URL(base);
      if (source) u.searchParams.set("utm_source", source);
      if (medium) u.searchParams.set("utm_medium", medium);
      if (campaign) u.searchParams.set("utm_campaign", campaign);
      built = u.toString();
    } catch {
      built = "Enter a valid https:// URL";
    }
    return (
      <div className={styles.pane}>
        <div className={styles.fieldRow}>
          <div><label className="mk-label">Destination URL</label><input className="mk-input" value={base} onChange={(e) => setBase(e.target.value)} /></div>
          <div><label className="mk-label">utm_source</label><input className="mk-input" value={source} onChange={(e) => setSource(e.target.value)} /></div>
          <div><label className="mk-label">utm_medium</label><input className="mk-input" value={medium} onChange={(e) => setMedium(e.target.value)} /></div>
          <div><label className="mk-label">utm_campaign</label><input className="mk-input" value={campaign} onChange={(e) => setCampaign(e.target.value)} /></div>
        </div>
        <div className={styles.panelCard}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span className="mk-section-title">Tracked URL</span>
            <button type="button" className="mk-btn mk-btn--primary mk-btn--sm" onClick={() => copy(built)}><Copy size={12} /> Copy URL</button>
          </div>
          <code style={{ fontFamily: "var(--font-mono)", fontSize: 12.5, wordBreak: "break-all" }}>{built}</code>
        </div>
      </div>
    );
  }

  // 15. Lookup Tables (HTTP Status & MIME)
  if (tool.mode === "lookup") {
    const [q, setQ] = useState("");
    const isHttp = tool.config?.table === "http";
    return (
      <div className={styles.pane}>
        <input className="mk-input" placeholder={isHttp ? "Search 404, unauthorized, timeout..." : "Search .pdf, json, webp..."} value={q} onChange={(e) => setQ(e.target.value)} />
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>{isHttp ? "Code" : "Extension"}</th>
                <th>{isHttp ? "Status" : "MIME Content-Type"}</th>
                {isHttp && <th>Meaning</th>}
              </tr>
            </thead>
            <tbody>
              {isHttp
                ? HTTP_CODES.filter((r) => r.join(" ").toLowerCase().includes(q.toLowerCase())).map(([code, title, desc]) => (
                    <tr key={code}>
                      <td style={{ fontFamily: "var(--font-mono)", fontWeight: 600 }}>{code}</td>
                      <td>{title}</td>
                      <td style={{ color: "var(--fg-secondary)", whiteSpace: "normal" }}>{desc}</td>
                    </tr>
                  ))
                : MIME_TYPES.filter((r) => r.join(" ").toLowerCase().includes(q.toLowerCase())).map(([ext, mime]) => (
                    <tr key={ext}>
                      <td style={{ fontFamily: "var(--font-mono)", fontWeight: 600 }}>{ext}</td>
                      <td style={{ fontFamily: "var(--font-mono)" }}>{mime}</td>
                    </tr>
                  ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // 16. URL Parser / Code Formatter / cURL / .env / Templates / Commit / MD Table / JSON-LD / Sitemap / SemVer / Unicode / UA / Bio Page
  const [aux, setAux] = useState(
    tool.mode === "url-parser"
      ? "https://mellokit.com/tools/pdf-studio?utm_source=x&ref=student&mode=merge#top"
      : tool.mode === "curl"
      ? `curl -X POST https://api.example.com/v1/items -H "Content-Type: application/json" -d '{"name":"Mellokit"}'`
      : tool.mode === "env"
      ? "DATABASE_URL=postgres://localhost/app\nNEXT_PUBLIC_SITE_URL=https://mellokit.com\nAPI_KEY=secret_123"
      : tool.mode === "sitemap-gen"
      ? "https://mellokit.com/\nhttps://mellokit.com/student\nhttps://mellokit.com/tools/gpa-calculator"
      : tool.mode === "code-format"
      ? "SELECT id, name, gpa FROM students WHERE active = true ORDER BY gpa DESC;"
      : "Mellokit 🚀 Local-First Tools"
  );

  const generated = useMemo(() => {
    if (tool.mode === "url-parser") {
      try {
        const u = new URL(aux.trim());
        const clean = new URL(u.toString());
        ["utm_source", "utm_medium", "utm_campaign", "fbclid", "gclid"].forEach((k) => clean.searchParams.delete(k));
        return JSON.stringify(
          {
            origin: u.origin,
            pathname: u.pathname,
            hash: u.hash,
            params: Object.fromEntries(u.searchParams.entries()),
            cleanUrlWithoutTrackers: clean.toString(),
          },
          null,
          2
        );
      } catch {
        return "Enter a valid URL starting with http:// or https://";
      }
    }
    if (tool.mode === "curl") {
      const urlMatch = aux.match(/https?:\/\/[^\s'"]+/);
      const methodMatch = aux.match(/-X\s+([A-Z]+)/i);
      const dataMatch = aux.match(/(?:-d|--data)\s+['"]([^'"]+)['"]/);
      const targetUrl = urlMatch?.[0] || "https://api.example.com";
      const method = methodMatch?.[1]?.toUpperCase() || (dataMatch ? "POST" : "GET");
      if (tool.config?.target === "axios") {
        return `import axios from "axios";\n\nconst { data } = await axios({\n  method: "${method}",\n  url: "${targetUrl}",${dataMatch ? `\n  data: ${dataMatch[1]},` : ""}\n});`;
      }
      return `const res = await fetch("${targetUrl}", {\n  method: "${method}",\n  headers: { "Content-Type": "application/json" },${dataMatch ? `\n  body: JSON.stringify(${dataMatch[1]}),` : ""}\n});\nconst data = await res.json();`;
    }
    if (tool.mode === "env") {
      const obj: Record<string, string> = {};
      aux.split("\n").forEach((l) => {
        const t = l.trim();
        if (!t || t.startsWith("#")) return;
        const eq = t.indexOf("=");
        if (eq > 0) obj[t.slice(0, eq).trim()] = t.slice(eq + 1).trim();
      });
      return JSON.stringify(obj, null, 2);
    }
    if (tool.mode === "sitemap-gen") {
      const urls = aux.split("\n").map((l) => l.trim()).filter(Boolean);
      return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${u}</loc></url>`).join("\n")}\n</urlset>`;
    }
    if (tool.mode === "template-gen") {
      if (tool.config?.kind === "robots") {
        return `User-agent: *\nAllow: /\n\nSitemap: https://mellokit.com/sitemap.xml`;
      }
      return `# Dependencies\nnode_modules/\n.pnp\n\n# Next.js / Build\n.next/\nout/\ndist/\n\n# Environment\n.env*.local\n\n# OS\n.DS_Store\nThumbs.db`;
    }
    if (tool.mode === "json-ld") {
      return JSON.stringify({ "@context": "https://schema.org", "@type": "SoftwareApplication", name: aux || "Mellokit", applicationCategory: "UtilitiesApplication", offers: { "@type": "Offer", price: "0", priceCurrency: "USD" } }, null, 2);
    }
    if (tool.mode === "commit-builder") {
      return `feat(tools): ${aux || "add local client-side pdf handout export"}`;
    }
    if (tool.mode === "md-table") {
      return `| Column A | Column B | Column C |\n| --- | --- | --- |\n| ${aux || "Item 1"} | Value 1 | Notes |\n| Item 2 | Value 2 | Local |`;
    }
    if (tool.mode === "bio-page") {
      return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${aux}</title><style>body{font-family:system-ui;max-width:460px;margin:48px auto;padding:0 16px;text-align:center}a{display:block;padding:12px;margin:10px 0;border:1px solid #e4e4e7;border-radius:8px;text-decoration:none;color:#111;font-weight:600}</style></head><body><h1>${aux}</h1><a href="https://mellokit.com">Mellokit Tools</a></body></html>`;
    }
    if (tool.mode === "unicode") {
      const chars = [...aux];
      const bytes = new TextEncoder().encode(aux).length;
      return `UTF-16 .length: ${aux.length} | Codepoints: ${chars.length} | UTF-8 Bytes: ${bytes}\n\n` + chars.slice(0, 40).map((c) => `${c}  →  U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}`).join("\n");
    }
    if (tool.mode === "user-agent") {
      const ua = typeof navigator !== "undefined" ? navigator.userAgent : aux;
      return JSON.stringify({ userAgent: ua, platform: typeof navigator !== "undefined" ? navigator.platform : "web", language: typeof navigator !== "undefined" ? navigator.language : "en" }, null, 2);
    }
    if (tool.mode === "semver") {
      return `Examples:\n^1.2.3 matches >=1.2.3 <2.0.0\n~1.2.3 matches >=1.2.3 <1.3.0\nInput: ${aux}`;
    }
    // code-format
    const lang = (tool.config?.lang as string) || "sql";
    if (lang.endsWith("-minify")) {
      return aux.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s+/g, " ").trim();
    }
    if (lang === "sql") {
      return aux.replace(/\b(SELECT|FROM|WHERE|JOIN|LEFT JOIN|INNER JOIN|GROUP BY|ORDER BY|HAVING|LIMIT)\b/gi, "\n$1").trim();
    }
    return aux.replace(/;\s*/g, ";\n").replace(/\{\s*/g, " {\n  ").replace(/\}\s*/g, "\n}\n").trim();
  }, [aux, tool.mode, tool.config]);

  return (
    <div className={styles.twoCol}>
      <div className={styles.fieldStack}>
        <span className="mk-section-title">Input</span>
        <textarea className={`${styles.editorArea} ${styles["editorArea--mono"]}`} value={aux} onChange={(e) => setAux(e.target.value)} />
      </div>
      <div className={styles.fieldStack}>
        <div style={{ display: "flex", justifyContent: "space-between" }}>
          <span className="mk-section-title">Output</span>
          <div className={styles.toolbarGroup}>
            <button type="button" className="mk-btn mk-btn--primary mk-btn--sm" onClick={() => copy(generated)}><Copy size={12} /> Copy</button>
            <button type="button" className="mk-btn mk-btn--sm" onClick={() => downloadText(generated, `${tool.slug}.txt`)}><Download size={12} /> Save</button>
          </div>
        </div>
        <pre className="mk-code-block" style={{ minHeight: 360 }}>{generated}</pre>
      </div>
    </div>
  );
}
