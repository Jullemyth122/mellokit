"use client";

import React, { useEffect, useMemo, useState } from "react";
import Papa from "papaparse";
import { Copy, Download, Upload } from "lucide-react";
import type { ToolDefinition } from "@/types/tool";
import { useMellokit } from "@/context/MellokitContext";
import { downloadText } from "@/lib/storage";
import styles from "./EngineWorkspace.module.scss";

const SAMPLE_CSV = `course,students,avg_score,department
Algorithms,84,88.5,CS
Linear Algebra,112,82.1,Math
Macroeconomics,95,85.4,Econ
Organic Chem,76,79.2,Chem
UI Design,64,93.0,Design`;

export function DataEngine({ tool }: { tool: ToolDefinition }) {
  const { notify, consumePendingFile } = useMellokit();
  const [csvText, setCsvText] = useState(SAMPLE_CSV);
  const [filter, setFilter] = useState("");
  const [sortCol, setSortCol] = useState<string | null>(null);
  const [sortAsc, setSortAsc] = useState(true);
  const [exportFmt, setExportFmt] = useState<string>((tool.config?.format as string) || "json");
  const [numInput, setNumInput] = useState("72, 85, 91, 88, 79, 95, 84, 88, 90, 77");
  const [xyInput, setXyInput] = useState("1, 2.1\n2, 3.9\n3, 6.2\n4, 7.8\n5, 10.1");

  useEffect(() => {
    const f = consumePendingFile();
    if (f) {
      void f.text().then((t) => {
        setCsvText(t);
        notify(`Loaded ${f.name}`);
      });
    }
  }, [consumePendingFile, notify]);

  const copy = async (s: string) => {
    await navigator.clipboard.writeText(s);
    notify("Copied to clipboard");
  };

  // 1. Descriptive Statistics & Z-Score
  if (tool.mode === "stats") {
    const nums = numInput
      .split(/[\s,;]+/)
      .map(Number)
      .filter((n) => Number.isFinite(n));
    const sorted = [...nums].sort((a, b) => a - b);
    const n = sorted.length;
    const sum = sorted.reduce((a, b) => a + b, 0);
    const mean = n ? sum / n : 0;
    const median = n ? (n % 2 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2) : 0;
    const variance = n > 1 ? sorted.reduce((s, x) => s + (x - mean) ** 2, 0) / (n - 1) : 0;
    const sd = Math.sqrt(variance);
    const q1 = n ? sorted[Math.floor(n * 0.25)] : 0;
    const q3 = n ? sorted[Math.floor(n * 0.75)] : 0;

    return (
      <div className={styles.pane}>
        <label className="mk-label">Numbers (comma, space, or newline separated)</label>
        <textarea className={`${styles.editorArea} ${styles["editorArea--mono"]}`} style={{ minHeight: 110 }} value={numInput} onChange={(e) => setNumInput(e.target.value)} />
        <div className="mk-stat-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))" }}>
          <div className="mk-stat-box"><div className="mk-stat-box__label">Count (n)</div><div className="mk-stat-box__value">{n}</div></div>
          <div className="mk-stat-box"><div className="mk-stat-box__label">Mean</div><div className="mk-stat-box__value">{mean.toFixed(3)}</div></div>
          <div className="mk-stat-box"><div className="mk-stat-box__label">Median</div><div className="mk-stat-box__value">{median.toFixed(3)}</div></div>
          <div className="mk-stat-box"><div className="mk-stat-box__label">Std Dev (s)</div><div className="mk-stat-box__value">{sd.toFixed(3)}</div></div>
          <div className="mk-stat-box"><div className="mk-stat-box__label">Min / Max</div><div className="mk-stat-box__value" style={{ fontSize: 15 }}>{n ? `${sorted[0]} / ${sorted[n - 1]}` : "—"}</div></div>
          <div className="mk-stat-box"><div className="mk-stat-box__label">IQR (Q3 - Q1)</div><div className="mk-stat-box__value">{(q3 - q1).toFixed(2)}</div></div>
        </div>
        {sd > 0 && (
          <div>
            <div className="mk-section-title" style={{ marginBottom: 6 }}>Z-Scores</div>
            <pre className="mk-code-block">{nums.map((x) => `${x} → z = ${((x - mean) / sd).toFixed(3)}`).join("\n")}</pre>
          </div>
        )}
      </div>
    );
  }

  // 2. Linear Regression
  if (tool.mode === "regression") {
    const pts = xyInput
      .split("\n")
      .map((l) => l.split(/[,\s]+/).map(Number))
      .filter((p) => p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]));
    const n = pts.length;
    const mx = n ? pts.reduce((s, p) => s + p[0], 0) / n : 0;
    const my = n ? pts.reduce((s, p) => s + p[1], 0) / n : 0;
    const num = pts.reduce((s, p) => s + (p[0] - mx) * (p[1] - my), 0);
    const denX = pts.reduce((s, p) => s + (p[0] - mx) ** 2, 0);
    const denY = pts.reduce((s, p) => s + (p[1] - my) ** 2, 0);
    const slope = denX ? num / denX : 0;
    const intercept = my - slope * mx;
    const r = denX && denY ? num / Math.sqrt(denX * denY) : 0;
    return (
      <div className={styles.twoCol}>
        <div className={styles.fieldStack}>
          <label className="mk-label">X, Y Data Pairs (one per line)</label>
          <textarea className={`${styles.editorArea} ${styles["editorArea--mono"]}`} value={xyInput} onChange={(e) => setXyInput(e.target.value)} />
        </div>
        <div className={styles.fieldStack}>
          <div className={styles.resultHero}>
            <div className={styles.resultSub}>Best-Fit Line</div>
            <div className={styles.resultBig} style={{ fontSize: 22 }}>
              y = {slope.toFixed(4)}x {intercept >= 0 ? "+" : "-"} {Math.abs(intercept).toFixed(4)}
            </div>
          </div>
          <div className="mk-stat-grid">
            <div className="mk-stat-box"><div className="mk-stat-box__label">Pearson r</div><div className="mk-stat-box__value">{r.toFixed(4)}</div></div>
            <div className="mk-stat-box"><div className="mk-stat-box__label">R² (Fit)</div><div className="mk-stat-box__value">{(r * r).toFixed(4)}</div></div>
          </div>
        </div>
      </div>
    );
  }

  // 3. Mock Dataset Generator
  if (tool.mode === "mock") {
    const [rows, setRows] = useState(10);
    const names = ["Alex Chen", "Maya Patel", "Liam Brooks", "Sofia Reyes", "Noah Kim", "Chloe Park", "Ethan Wu", "Zoe Rivera"];
    const depts = ["Engineering", "Design", "Data Science", "Product", "Finance"];
    const data = Array.from({ length: rows }, (_, i) => ({
      id: i + 1,
      name: names[i % names.length],
      email: `${names[i % names.length].toLowerCase().replace(" ", ".")}${i + 1}@example.com`,
      department: depts[i % depts.length],
      score: 75 + ((i * 7) % 25),
    }));
    const out = tool.config?.format === "json" ? JSON.stringify(data, null, 2) : Papa.unparse(data);
    return (
      <div className={styles.pane}>
        <div className={styles.toolbarGroup}>
          <label className="mk-label" style={{ margin: 0 }}>Rows: {rows}</label>
          <input type="range" className="mk-range" style={{ maxWidth: 200 }} min={5} max={100} value={rows} onChange={(e) => setRows(Number(e.target.value))} />
          <button type="button" className="mk-btn mk-btn--primary mk-btn--sm" onClick={() => copy(out)}><Copy size={12} /> Copy</button>
          <button type="button" className="mk-btn mk-btn--sm" onClick={() => downloadText(out, `sample.${tool.config?.format === "json" ? "json" : "csv"}`)}><Download size={12} /> Download</button>
        </div>
        <pre className="mk-code-block">{out}</pre>
      </div>
    );
  }

  // 4. JSON to CSV
  if (tool.mode === "json-to-csv") {
    const [jsonIn, setJsonIn] = useState('[{"name":"Alex","gpa":3.9,"major":"CS"},{"name":"Maya","gpa":3.8,"major":"Math"}]');
    let csvOut = "";
    try {
      const parsed = JSON.parse(jsonIn);
      csvOut = Papa.unparse(Array.isArray(parsed) ? parsed : [parsed]);
    } catch (e) {
      csvOut = `Error: ${(e as Error).message}`;
    }
    return (
      <div className={styles.twoCol}>
        <div className={styles.fieldStack}><span className="mk-section-title">JSON Array</span><textarea className={`${styles.editorArea} ${styles["editorArea--mono"]}`} value={jsonIn} onChange={(e) => setJsonIn(e.target.value)} /></div>
        <div className={styles.fieldStack}>
          <div style={{ display: "flex", justifyContent: "space-between" }}>
            <span className="mk-section-title">CSV Output</span>
            <button type="button" className="mk-btn mk-btn--primary mk-btn--sm" onClick={() => downloadText(csvOut, "export.csv", "text/csv")}><Download size={12} /> Download CSV</button>
          </div>
          <pre className="mk-code-block" style={{ minHeight: 340 }}>{csvOut}</pre>
        </div>
      </div>
    );
  }

  // 5. CSV Studio / Export / Clean / Profile / Chart / Frequency / Pivot
  const parsed = useMemo(() => {
    const res = Papa.parse<Record<string, string>>(csvText.trim(), { header: true, skipEmptyLines: true });
    return { fields: res.meta.fields || [], rows: res.data || [] };
  }, [csvText]);

  const filtered = useMemo(() => {
    const base = !filter.trim()
      ? parsed.rows
      : parsed.rows.filter((r) =>
          Object.values(r).some((v) => String(v ?? "").toLowerCase().includes(filter.toLowerCase()))
        );
    if (!sortCol) return base;
    return [...base].sort((a, b) => {
      const av = a[sortCol] ?? "";
      const bv = b[sortCol] ?? "";
      const an = Number(av), bn = Number(bv);
      const cmp = Number.isFinite(an) && Number.isFinite(bn) ? an - bn : String(av).localeCompare(String(bv));
      return sortAsc ? cmp : -cmp;
    });
  }, [parsed.rows, filter, sortCol, sortAsc]);

  const exportOutput = (fmt: string) => {
    if (fmt === "json") return JSON.stringify(filtered, null, 2);
    if (fmt === "tsv") return Papa.unparse(filtered, { delimiter: "\t" });
    if (fmt === "semicolon") return Papa.unparse(filtered, { delimiter: ";" });
    if (fmt === "markdown") {
      const cols = parsed.fields;
      return [
        `| ${cols.join(" | ")} |`,
        `| ${cols.map(() => "---").join(" | ")} |`,
        ...filtered.map((r) => `| ${cols.map((c) => r[c] ?? "").join(" | ")} |`),
      ].join("\n");
    }
    if (fmt === "html") {
      const cols = parsed.fields;
      return `<table>\n  <thead><tr>${cols.map((c) => `<th>${c}</th>`).join("")}</tr></thead>\n  <tbody>\n${filtered.map((r) => `    <tr>${cols.map((c) => `<td>${r[c] ?? ""}</td>`).join("")}</tr>`).join("\n")}\n  </tbody>\n</table>`;
    }
    if (fmt === "sql") {
      const cols = parsed.fields;
      return filtered.map((r) => `INSERT INTO dataset (${cols.join(", ")}) VALUES (${cols.map((c) => `'${String(r[c] ?? "").replace(/'/g, "''")}'`).join(", ")});`).join("\n");
    }
    return Papa.unparse(filtered);
  };

  const applyClean = (op: string) => {
    if (op === "dedupe") {
      const seen = new Set<string>();
      const uniq = parsed.rows.filter((r) => { const k = JSON.stringify(r); if (seen.has(k)) return false; seen.add(k); return true; });
      setCsvText(Papa.unparse(uniq));
      notify(`Removed ${parsed.rows.length - uniq.length} duplicate rows`);
    } else if (op === "trim") {
      setCsvText(Papa.unparse(parsed.rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k.trim(), String(v ?? "").trim()])))));
      notify("Trimmed all cells");
    } else if (op === "normalize-headers") {
      setCsvText(Papa.unparse(parsed.rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_"), v])))));
      notify("Normalized headers to snake_case");
    } else if (op === "transpose") {
      const cols = parsed.fields;
      const trans = cols.map((c) => Object.fromEntries([["field", c], ...parsed.rows.map((r, i) => [`row_${i + 1}`, r[c] ?? ""])]));
      setCsvText(Papa.unparse(trans));
      notify("Transposed table");
    }
  };

  // Chart preview if chart mode
  const chartCol = parsed.fields.find((f) => parsed.rows.some((r) => Number.isFinite(Number(r[f])))) || parsed.fields[1];
  const labelCol = parsed.fields[0];
  const maxChartVal = Math.max(1, ...filtered.map((r) => Number(r[chartCol]) || 0));

  return (
    <div className={styles.pane}>
      <div className={styles.toolbarGroup}>
        <label className="mk-btn mk-btn--sm" style={{ cursor: "pointer" }}>
          <Upload size={12} /> Open CSV
          <input type="file" accept=".csv,.tsv,.txt" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void f.text().then(setCsvText); }} />
        </label>
        <input className="mk-input" style={{ maxWidth: 240 }} placeholder="Filter rows..." value={filter} onChange={(e) => setFilter(e.target.value)} />
        <button type="button" className="mk-btn mk-btn--sm" onClick={() => applyClean("dedupe")}>Dedupe</button>
        <button type="button" className="mk-btn mk-btn--sm" onClick={() => applyClean("normalize-headers")}>snake_case</button>
        <button type="button" className="mk-btn mk-btn--sm" onClick={() => applyClean("transpose")}>Transpose</button>
        <select className="mk-select" style={{ width: 112, height: 30, fontSize: 12 }} value={exportFmt} aria-label="Export format" onChange={(e) => setExportFmt(e.target.value)}>
          <option value="json">JSON</option>
          <option value="csv">CSV</option>
          <option value="sql">SQL</option>
          <option value="markdown">Markdown</option>
          <option value="html">HTML</option>
          <option value="tsv">TSV</option>
        </select>
        <button type="button" className="mk-btn mk-btn--primary mk-btn--sm" onClick={() => copy(exportOutput(exportFmt))}>
          <Copy size={12} /> Copy {exportFmt.toUpperCase()}
        </button>
        <button type="button" className="mk-btn mk-btn--sm" onClick={() => downloadText(exportOutput(exportFmt), `dataset.${exportFmt === "markdown" ? "md" : exportFmt}`)}>
          <Download size={12} /> Export
        </button>
      </div>

      {tool.mode === "chart" && filtered.length > 0 && chartCol && (
        <div className={styles.panelCard}>
          <div className="mk-section-title">SVG Chart ({chartCol} by {labelCol})</div>
          <svg viewBox="0 0 640 220" style={{ width: "100%", height: 220 }}>
            {filtered.slice(0, 12).map((row, idx) => {
              const val = Number(row[chartCol]) || 0;
              const barH = (val / maxChartVal) * 160;
              const x = 32 + idx * 50;
              return (
                <g key={idx}>
                  <rect x={x} y={185 - barH} width={34} height={barH} rx={4} fill="var(--accent-brand)" />
                  <text x={x + 17} y={204} textAnchor="middle" fontSize="10" fill="var(--fg-secondary)">{String(row[labelCol] || "").slice(0, 7)}</text>
                  <text x={x + 17} y={179 - barH} textAnchor="middle" fontSize="10" fill="var(--fg-primary)">{val}</text>
                </g>
              );
            })}
          </svg>
        </div>
      )}

      {tool.mode === "export" && (
        <pre className="mk-code-block">{exportOutput((tool.config?.format as string) || "json")}</pre>
      )}

      {tool.mode === "profile" && parsed.fields.length > 0 && (
        <div className={styles.panelCard}>
          <div className="mk-section-title">Column Data Profiler ({parsed.rows.length} rows × {parsed.fields.length} columns)</div>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr><th>Column</th><th>Non-Null</th><th>Unique</th><th>Type</th><th>Min / Max / Mean</th></tr>
              </thead>
              <tbody>
                {parsed.fields.map((col) => {
                  const vals = parsed.rows.map((r) => String(r[col] ?? "").trim()).filter(Boolean);
                  const nums = vals.map(Number).filter((n) => Number.isFinite(n));
                  const isNum = vals.length > 0 && nums.length === vals.length;
                  const mean = isNum ? (nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(2) : "—";
                  return (
                    <tr key={col}>
                      <td><strong>{col}</strong></td>
                      <td>{vals.length} / {parsed.rows.length}</td>
                      <td>{new Set(vals).size}</td>
                      <td>{isNum ? "Numeric" : "Text"}</td>
                      <td>{isNum ? `${Math.min(...nums)} / ${Math.max(...nums)} / μ=${mean}` : `Sample: ${vals[0] || "—"}`}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tool.mode === "frequency" && parsed.fields.length > 0 && (() => {
        const targetCol = parsed.fields[parsed.fields.length - 1] || parsed.fields[0];
        const counts = new Map<string, number>();
        filtered.forEach((r) => {
          const k = String(r[targetCol] ?? "(empty)").trim() || "(empty)";
          counts.set(k, (counts.get(k) || 0) + 1);
        });
        const sortedFreq = [...counts.entries()].sort((a, b) => b[1] - a[1]);
        const total = Math.max(1, filtered.length);
        return (
          <div className={styles.panelCard}>
            <div className="mk-section-title">Frequency Distribution — &ldquo;{targetCol}&rdquo;</div>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead><tr><th>Value</th><th>Count</th><th>Share</th></tr></thead>
                <tbody>
                  {sortedFreq.map(([val, cnt]) => (
                    <tr key={val}>
                      <td><strong>{val}</strong></td>
                      <td>{cnt}</td>
                      <td>{((cnt / total) * 100).toFixed(1)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      })()}

      {tool.mode === "pivot" && parsed.fields.length >= 2 && (() => {
        const groupCol = parsed.fields.find((f) => parsed.rows.some((r) => !Number.isFinite(Number(r[f])))) || parsed.fields[0];
        const valCol = parsed.fields.find((f) => f !== groupCol && parsed.rows.some((r) => Number.isFinite(Number(r[f])))) || parsed.fields[1];
        const groups = new Map<string, number[]>();
        filtered.forEach((r) => {
          const key = String(r[groupCol] ?? "Other");
          const v = Number(r[valCol]);
          if (!groups.has(key)) groups.set(key, []);
          if (Number.isFinite(v)) groups.get(key)!.push(v);
        });
        return (
          <div className={styles.panelCard}>
            <div className="mk-section-title">Group-By Pivot Table ({valCol} grouped by {groupCol})</div>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead><tr><th>{groupCol}</th><th>Count</th><th>Sum ({valCol})</th><th>Average ({valCol})</th></tr></thead>
                <tbody>
                  {[...groups.entries()].map(([g, arr]) => {
                    const sum = arr.reduce((a, b) => a + b, 0);
                    return (
                      <tr key={g}>
                        <td><strong>{g}</strong></td>
                        <td>{arr.length}</td>
                        <td>{sum.toFixed(2)}</td>
                        <td>{arr.length ? (sum / arr.length).toFixed(2) : "0"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        );
      })()}

      {tool.mode === "columns" && parsed.fields.length >= 2 && (
        <div className={styles.panelCard}>
          <div className="mk-section-title">Column Split &amp; Merge Actions</div>
          <div className={styles.toolbarGroup}>
            <button
              type="button"
              className="mk-btn mk-btn--sm"
              onClick={() => {
                const [c1, c2, ...rest] = parsed.fields;
                const merged = parsed.rows.map((r) => {
                  const next: Record<string, string> = { [`${c1}_${c2}`]: `${r[c1] ?? ""} - ${r[c2] ?? ""}` };
                  rest.forEach((k) => { next[k] = r[k] ?? ""; });
                  return next;
                });
                setCsvText(Papa.unparse(merged));
                notify(`Merged "${c1}" + "${c2}" into "${c1}_${c2}"`);
              }}
            >
              Merge First Two Columns ({parsed.fields[0]} + {parsed.fields[1]})
            </button>
            <button
              type="button"
              className="mk-btn mk-btn--sm"
              onClick={() => {
                const col = parsed.fields[0];
                const splitRows = parsed.rows.map((r) => {
                  const parts = String(r[col] ?? "").split(/\s+/);
                  return { [`${col}_part1`]: parts[0] || "", [`${col}_part2`]: parts.slice(1).join(" "), ...r };
                });
                setCsvText(Papa.unparse(splitRows));
                notify(`Split "${col}" on whitespace`);
              }}
            >
              Split &ldquo;{parsed.fields[0]}&rdquo; on Spaces
            </button>
          </div>
        </div>
      )}

      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              {parsed.fields.map((f) => (
                <th
                  key={f}
                  style={{ cursor: "pointer", userSelect: "none" }}
                  title={`Sort by ${f}`}
                  onClick={() => {
                    if (sortCol === f) setSortAsc((v) => !v);
                    else { setSortCol(f); setSortAsc(true); }
                  }}
                >
                  {f} {sortCol === f ? (sortAsc ? "↑" : "↓") : ""}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.slice(0, 50).map((r, i) => (
              <tr key={i}>{parsed.fields.map((f) => <td key={f}>{r[f]}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>

      <div>
        <label className="mk-label">Raw CSV Data ({parsed.rows.length} rows × {parsed.fields.length} columns)</label>
        <textarea className={`${styles.editorArea} ${styles["editorArea--mono"]}`} style={{ minHeight: 140 }} value={csvText} onChange={(e) => setCsvText(e.target.value)} />
      </div>
    </div>
  );
}
