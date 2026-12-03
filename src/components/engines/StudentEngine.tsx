"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import katex from "katex";
import { Copy, Download, Pause, Play, Plus, Printer, RotateCcw, Trash2, Volume2, VolumeX } from "lucide-react";
import type { ToolDefinition } from "@/types/tool";
import { useMellokit } from "@/context/MellokitContext";
import { downloadText } from "@/lib/storage";
import styles from "./EngineWorkspace.module.scss";

const GRADE_POINTS: Record<string, number> = {
  "A+": 4.0, A: 4.0, "A-": 3.7,
  "B+": 3.3, B: 3.0, "B-": 2.7,
  "C+": 2.3, C: 2.0, "C-": 1.7,
  "D+": 1.3, D: 1.0, F: 0.0,
};

const ATOMIC_MASS: Record<string, number> = {
  H: 1.008, He: 4.0026, Li: 6.94, Be: 9.0122, B: 10.81, C: 12.011, N: 14.007, O: 15.999,
  F: 18.998, Ne: 20.18, Na: 22.99, Mg: 24.305, Al: 26.982, Si: 28.085, P: 30.974, S: 32.06,
  Cl: 35.45, Ar: 39.948, K: 39.098, Ca: 40.078, Fe: 55.845, Cu: 63.546, Zn: 65.38, Ag: 107.87,
  I: 126.9, Ba: 137.33, Au: 196.97, Pb: 207.2,
};

function parseFormula(formula: string): { total: number; parts: { el: string; count: number; mass: number }[]; error?: string } {
  const stack: Record<string, number>[] = [{}];
  const tokens = formula.match(/([A-Z][a-z]?|\d+|[()])/g);
  if (!tokens) return { total: 0, parts: [], error: "Enter a chemical formula like H2SO4 or Ca(OH)2." };
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t === "(") stack.push({});
    else if (t === ")") {
      const top = stack.pop();
      if (!top || stack.length === 0) return { total: 0, parts: [], error: "Unmatched parenthesis." };
      const mult = /^\d+$/.test(tokens[i + 1] || "") ? Number(tokens[++i]) : 1;
      for (const [el, cnt] of Object.entries(top)) {
        stack[stack.length - 1][el] = (stack[stack.length - 1][el] || 0) + cnt * mult;
      }
    } else if (/^[A-Z]/.test(t)) {
      if (!(t in ATOMIC_MASS)) return { total: 0, parts: [], error: `Unknown element "${t}".` };
      const mult = /^\d+$/.test(tokens[i + 1] || "") ? Number(tokens[++i]) : 1;
      stack[stack.length - 1][t] = (stack[stack.length - 1][t] || 0) + mult;
    }
  }
  const counts = stack[0];
  let total = 0;
  const parts = Object.entries(counts).map(([el, count]) => {
    const mass = ATOMIC_MASS[el] * count;
    total += mass;
    return { el, count, mass };
  });
  return { total, parts };
}

export function StudentEngine({ tool }: { tool: ToolDefinition }) {
  const { notify } = useMellokit();
  const copy = async (s: string) => {
    await navigator.clipboard.writeText(s);
    notify("Copied to clipboard");
  };

  // 1. GPA / Cumulative GPA
  if (tool.mode === "gpa" || tool.mode === "cumulative-gpa") {
    const [courses, setCourses] = useState([
      { name: "Data Structures", credits: 4, grade: "A" },
      { name: "Calculus II", credits: 4, grade: "A-" },
      { name: "Academic Writing", credits: 3, grade: "B+" },
      { name: "Physics Lab", credits: 3, grade: "A" },
    ]);
    const [priorGpa, setPriorGpa] = useState(3.4);
    const [priorCredits, setPriorCredits] = useState(30);

    const semCredits = courses.reduce((s, c) => s + (Number(c.credits) || 0), 0);
    const semPoints = courses.reduce((s, c) => s + (Number(c.credits) || 0) * (GRADE_POINTS[c.grade] ?? 0), 0);
    const semGpa = semCredits > 0 ? semPoints / semCredits : 0;
    const totalCredits = semCredits + (tool.mode === "cumulative-gpa" ? priorCredits : 0);
    const cumGpa = totalCredits > 0 ? (semPoints + (tool.mode === "cumulative-gpa" ? priorGpa * priorCredits : 0)) / totalCredits : 0;

    return (
      <div className={styles.splitLayout}>
        <div className={styles.pane}>
          {tool.mode === "cumulative-gpa" && (
            <div className={styles.fieldRow}>
              <div><label className="mk-label">Prior Cumulative GPA</label><input type="number" step="0.01" className="mk-input" value={priorGpa} onChange={(e) => setPriorGpa(Number(e.target.value))} /></div>
              <div><label className="mk-label">Prior Completed Credits</label><input type="number" className="mk-input" value={priorCredits} onChange={(e) => setPriorCredits(Number(e.target.value))} /></div>
            </div>
          )}

          <div className="mk-section-title">Semester Courses</div>
          <div className={styles.fieldStack}>
            {courses.map((c, idx) => (
              <div key={idx} className={styles.courseRow}>
                <input className={`mk-input ${styles.courseName}`} value={c.name} placeholder="Course name" aria-label="Course name" onChange={(e) => setCourses((prev) => prev.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x)))} />
                <input type="number" className="mk-input" min={0} max={12} value={c.credits} aria-label="Course credits" onChange={(e) => setCourses((prev) => prev.map((x, i) => (i === idx ? { ...x, credits: Number(e.target.value) } : x)))} />
                <select className="mk-select" value={c.grade} aria-label="Course grade" onChange={(e) => setCourses((prev) => prev.map((x, i) => (i === idx ? { ...x, grade: e.target.value } : x)))}>
                  {Object.keys(GRADE_POINTS).map((g) => <option key={g} value={g}>{g} ({GRADE_POINTS[g].toFixed(1)})</option>)}
                </select>
                <button type="button" className="mk-btn mk-btn--ghost mk-btn--icon" aria-label="Remove course" onClick={() => setCourses((prev) => prev.filter((_, i) => i !== idx))}>
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
          <button type="button" className="mk-btn" style={{ alignSelf: "flex-start" }} onClick={() => setCourses((prev) => [...prev, { name: `Course ${prev.length + 1}`, credits: 3, grade: "A" }])}>
            <Plus size={14} /> Add Course
          </button>
        </div>

        <aside className={styles.inspector}>
          <div className={styles.resultHero}>
            <div className={styles.resultSub}>{tool.mode === "cumulative-gpa" ? "New Cumulative GPA" : "Semester GPA"}</div>
            <div className={styles.resultBig}>{cumGpa.toFixed(2)}</div>
            <div className={styles.resultSub}>{semCredits} semester credits · {semPoints.toFixed(1)} quality pts</div>
          </div>
          {tool.mode === "cumulative-gpa" && (
            <div className={styles.listCard}>
              <span>This Semester Only</span>
              <strong>{semGpa.toFixed(2)}</strong>
            </div>
          )}
          <div className={styles.listCard}>
            <span>Standing</span>
            <strong>{cumGpa >= 3.7 ? "Dean's List" : cumGpa >= 3.0 ? "Good Standing" : "Focus Term"}</strong>
          </div>
        </aside>
      </div>
    );
  }

  // 2. Final Exam Grade Calculator
  if (tool.mode === "final-grade") {
    const [current, setCurrent] = useState(86);
    const [target, setTarget] = useState(90);
    const [weight, setWeight] = useState(30);
    const needed = (target - current * (1 - weight / 100)) / Math.max(0.01, weight / 100);
    return (
      <div className={styles.splitLayout}>
        <div className={styles.pane}>
          <div className={styles.fieldRow}>
            <div><label className="mk-label">Current Course Grade (%)</label><input type="number" className="mk-input" value={current} onChange={(e) => setCurrent(Number(e.target.value))} /></div>
            <div><label className="mk-label">Target Final Grade (%)</label><input type="number" className="mk-input" value={target} onChange={(e) => setTarget(Number(e.target.value))} /></div>
            <div><label className="mk-label">Final Exam Weight (%)</label><input type="number" className="mk-input" value={weight} onChange={(e) => setWeight(Number(e.target.value))} /></div>
          </div>
        </div>
        <aside className={styles.inspector}>
          <div className={styles.resultHero}>
            <div className={styles.resultSub}>Score Needed on Final</div>
            <div className={styles.resultBig}>{needed.toFixed(1)}%</div>
            <div className={styles.resultSub}>
              {needed <= 0 ? "You've already locked in your target grade!" : needed <= 100 ? "Totally achievable — stay focused." : "Above 100% — check for extra credit!"}
            </div>
          </div>
        </aside>
      </div>
    );
  }

  // 3. Weighted Course Grade Calculator
  if (tool.mode === "weighted-grade") {
    const [items, setItems] = useState([
      { name: "Homework", score: 94, weight: 20 },
      { name: "Midterm", score: 85, weight: 30 },
      { name: "Project", score: 92, weight: 25 },
      { name: "Final", score: 88, weight: 25 },
    ]);
    const totalW = items.reduce((s, x) => s + x.weight, 0);
    const avg = totalW > 0 ? items.reduce((s, x) => s + x.score * x.weight, 0) / totalW : 0;
    return (
      <div className={styles.splitLayout}>
        <div className={styles.pane}>
          <div className={styles.fieldStack}>
            {items.map((it, idx) => (
              <div key={idx} style={{ display: "grid", gridTemplateColumns: "1fr 100px 100px 34px", gap: 8 }}>
                <input className="mk-input" value={it.name} onChange={(e) => setItems((p) => p.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x)))} />
                <input type="number" className="mk-input" value={it.score} placeholder="Score %" onChange={(e) => setItems((p) => p.map((x, i) => (i === idx ? { ...x, score: Number(e.target.value) } : x)))} />
                <input type="number" className="mk-input" value={it.weight} placeholder="Weight %" onChange={(e) => setItems((p) => p.map((x, i) => (i === idx ? { ...x, weight: Number(e.target.value) } : x)))} />
                <button type="button" className="mk-btn mk-btn--ghost mk-btn--icon" onClick={() => setItems((p) => p.filter((_, i) => i !== idx))}><Trash2 size={14} /></button>
              </div>
            ))}
          </div>
          <button type="button" className="mk-btn" style={{ alignSelf: "flex-start" }} onClick={() => setItems((p) => [...p, { name: "Lab", score: 90, weight: 10 }])}>
            <Plus size={14} /> Add Category
          </button>
        </div>
        <aside className={styles.inspector}>
          <div className={styles.resultHero}>
            <div className={styles.resultSub}>Weighted Course Average</div>
            <div className={styles.resultBig}>{avg.toFixed(2)}%</div>
            <div className={styles.resultSub}>Total weight accounted: {totalW}%</div>
          </div>
        </aside>
      </div>
    );
  }

  // 4. Citation Generator (APA 7, MLA 9, Chicago, IEEE, Harvard, BibTeX, Vancouver)
  if (tool.mode === "citation") {
    const [style, setStyle] = useState((tool.config?.style as string) || "apa7");
    const [author, setAuthor] = useState("Vaswani, Ashish");
    const [year, setYear] = useState("2017");
    const [title, setTitle] = useState("Attention Is All You Need");
    const [pub, setPub] = useState("Advances in Neural Information Processing Systems");
    const [url, setUrl] = useState("https://arxiv.org/abs/1706.03762");

    const last = author.split(",")[0]?.trim() || "Author";
    const firstInit = author.split(",")[1]?.trim()?.charAt(0) || "A";
    const formatted: Record<string, string> = {
      apa7: `${last}, ${firstInit}. (${year}). ${title}. ${pub}. ${url}`,
      mla9: `${author}. "${title}." ${pub}, ${year}, ${url}.`,
      chicago: `${author}. "${title}." ${pub} (${year}). ${url}.`,
      ieee: `[1] ${firstInit}. ${last}, "${title}," ${pub}, ${year}. [Online]. Available: ${url}`,
      harvard: `${last}, ${firstInit}. (${year}) '${title}', ${pub}. Available at: ${url}.`,
      vancouver: `${last} ${firstInit}. ${title}. ${pub}. ${year}. Available from: ${url}`,
      bibtex: `@article{${last.toLowerCase().replace(/[^a-z]/g, "")}${year},\n  author  = {${author}},\n  title   = {${title}},\n  journal = {${pub}},\n  year    = {${year}},\n  url     = {${url}}\n}`,
    };
    const active = formatted[style] || formatted.apa7;
    const inText = style === "ieee" ? "[1]" : style === "mla9" ? `(${last})` : `(${last}, ${year})`;

    return (
      <div className={styles.splitLayout}>
        <div className={styles.pane}>
          <div className="mk-tabs" style={{ flexWrap: "wrap" }}>
            {["apa7", "mla9", "chicago", "ieee", "harvard", "vancouver", "bibtex"].map((s) => (
              <button key={s} type="button" data-active={style === s} onClick={() => setStyle(s)}>
                {s.toUpperCase()}
              </button>
            ))}
          </div>
          <div className={styles.fieldRow}>
            <div><label className="mk-label">Author (Last, First)</label><input className="mk-input" value={author} onChange={(e) => setAuthor(e.target.value)} /></div>
            <div><label className="mk-label">Year</label><input className="mk-input" value={year} onChange={(e) => setYear(e.target.value)} /></div>
          </div>
          <div><label className="mk-label">Title</label><input className="mk-input" value={title} onChange={(e) => setTitle(e.target.value)} /></div>
          <div className={styles.fieldRow}>
            <div><label className="mk-label">Journal / Publisher / Website</label><input className="mk-input" value={pub} onChange={(e) => setPub(e.target.value)} /></div>
            <div><label className="mk-label">DOI or URL</label><input className="mk-input" value={url} onChange={(e) => setUrl(e.target.value)} /></div>
          </div>
        </div>
        <aside className={styles.inspector}>
          <div className="mk-section-title">Formatted Reference</div>
          <pre className="mk-code-block">{active}</pre>
          <button type="button" className="mk-btn mk-btn--primary" onClick={() => copy(active)}><Copy size={13} /> Copy Citation</button>
          <div className={styles.listCard}>
            <span style={{ fontSize: 12 }}>In-text citation</span>
            <code style={{ fontFamily: "var(--font-mono)", fontWeight: 600 }}>{inText}</code>
          </div>
        </aside>
      </div>
    );
  }

  // 5. LaTeX Equation Editor (Real KaTeX!)
  if (tool.mode === "latex") {
    const initial =
      tool.config?.preset === "matrix"
        ? "\\mathbf{A} = \\begin{bmatrix} 1 & 2 & 3 \\\\ 0 & 4 & 5 \\\\ 1 & 0 & 6 \\end{bmatrix}"
        : tool.config?.preset === "integral"
        ? "\\int_{-\\infty}^{\\infty} e^{-x^2} \\, dx = \\sqrt{\\pi}"
        : "x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}";
    const [tex, setTex] = useState(initial);
    const rendered = useMemo(() => {
      try {
        return { ok: true, html: katex.renderToString(tex, { displayMode: true, throwOnError: true }) };
      } catch (e) {
        return { ok: false, html: (e as Error).message };
      }
    }, [tex]);
    return (
      <div className={styles.pane}>
        <div className={styles.previewStage} style={{ minHeight: 180, background: "#ffffff", color: "#111111" }}>
          {rendered.ok ? (
            <div style={{ fontSize: 22 }} dangerouslySetInnerHTML={{ __html: rendered.html }} />
          ) : (
            <span style={{ color: "var(--accent-danger)" }}>{rendered.html}</span>
          )}
        </div>
        <div className={styles.toolbarGroup}>
          {[
            ["Quadratic", "x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}"],
            ["Integral", "\\int_{a}^{b} f(x)\\,dx = F(b) - F(a)"],
            ["Summation", "\\sum_{i=1}^{n} i^2 = \\frac{n(n+1)(2n+1)}{6}"],
            ["Matrix", "\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}"],
          ].map(([label, expr]) => (
            <button key={label} type="button" className="mk-btn mk-btn--sm" onClick={() => setTex(expr)}>{label}</button>
          ))}
        </div>
        <textarea aria-label="LaTeX equation source" className={`${styles.editorArea} ${styles["editorArea--mono"]}`} style={{ minHeight: 130 }} value={tex} onChange={(e) => setTex(e.target.value)} />
        <div className={styles.toolbarGroup}>
          <button type="button" className="mk-btn mk-btn--primary" onClick={() => copy(tex)}><Copy size={13} /> Copy LaTeX</button>
          <button
            type="button"
            className="mk-btn"
            onClick={() => {
              const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="840" height="220"><foreignObject width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml" style="display:flex;align-items:center;justify-content:center;height:100%;background:#ffffff;color:#111111;font-family:KaTeX_Main,Times New Roman,serif;font-size:28px;padding:16px;">${rendered.html}</div></foreignObject></svg>`;
              downloadText(svg, "mellokit-equation.svg", "image/svg+xml");
              notify("Downloaded equation SVG");
            }}
          >
            <Download size={13} /> Export SVG
          </button>
          <button type="button" className="mk-btn" onClick={() => copy(rendered.html)}><Copy size={13} /> Copy HTML</button>
        </div>
      </div>
    );
  }

  // 6. Chemistry Molar Mass
  if (tool.mode === "molar-mass") {
    const [formula, setFormula] = useState("H2SO4");
    const res = parseFormula(formula);
    return (
      <div className={styles.pane}>
        <div><label className="mk-label">Chemical Formula (e.g. H2O, C6H12O6, Ca(OH)2, NaCl)</label><input className="mk-input" style={{ fontFamily: "var(--font-mono)", fontSize: 16, height: 42 }} value={formula} onChange={(e) => setFormula(e.target.value)} /></div>
        {res.error ? (
          <div style={{ color: "var(--accent-danger)" }}>{res.error}</div>
        ) : (
          <>
            <div className={styles.resultHero}>
              <div className={styles.resultSub}>Molar Mass</div>
              <div className={styles.resultBig}>{res.total.toFixed(3)} g/mol</div>
            </div>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead><tr><th>Element</th><th>Atoms</th><th>Mass Contribution</th><th>% Composition</th></tr></thead>
                <tbody>
                  {res.parts.map((p) => (
                    <tr key={p.el}>
                      <td><strong>{p.el}</strong></td>
                      <td>{p.count}</td>
                      <td>{p.mass.toFixed(3)} g/mol</td>
                      <td>{((p.mass / (res.total || 1)) * 100).toFixed(2)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    );
  }

  // 7. Boolean Truth Table Generator (100% CSP-safe recursive-descent parser, zero eval)
  if (tool.mode === "truth-table") {
    const [expr, setExpr] = useState("(A && B) || !C");
    const vars = [...new Set(expr.match(/\b[A-Z]\b/g) || [])].slice(0, 5);
    const evalBool = (source: string, env: Record<string, boolean>): boolean | null => {
      const normalized = source
        .replace(/\bAND\b/gi, "&&")
        .replace(/\bOR\b/gi, "||")
        .replace(/\bXOR\b/gi, "^")
        .replace(/\bNOT\b/gi, "!");
      const toks: string[] = [];
      let i = 0;
      while (i < normalized.length) {
        const ch = normalized[i];
        if (/\s/.test(ch)) { i++; continue; }
        if (normalized.slice(i, i + 2) === "&&" || normalized.slice(i, i + 2) === "||") {
          toks.push(normalized.slice(i, i + 2));
          i += 2;
        } else if ("&|^!()01".includes(ch) || /[A-Z]/.test(ch)) {
          toks.push(ch === "&" ? "&&" : ch === "|" ? "||" : ch);
          i++;
        } else {
          return null;
        }
      }
      let p = 0;
      const parseOr = (): boolean | null => {
        let left = parseXor();
        if (left === null) return null;
        while (toks[p] === "||") {
          p++;
          const r = parseXor();
          if (r === null) return null;
          left = left || r;
        }
        return left;
      };
      const parseXor = (): boolean | null => {
        let left = parseAnd();
        if (left === null) return null;
        while (toks[p] === "^") {
          p++;
          const r = parseAnd();
          if (r === null) return null;
          left = left !== r;
        }
        return left;
      };
      const parseAnd = (): boolean | null => {
        let left = parseNot();
        if (left === null) return null;
        while (toks[p] === "&&") {
          p++;
          const r = parseNot();
          if (r === null) return null;
          left = left && r;
        }
        return left;
      };
      const parseNot = (): boolean | null => {
        if (toks[p] === "!") {
          p++;
          const v = parseNot();
          return v === null ? null : !v;
        }
        return parseAtom();
      };
      const parseAtom = (): boolean | null => {
        const t = toks[p];
        if (!t) return null;
        if (t === "(") {
          p++;
          const v = parseOr();
          if (v === null || toks[p] !== ")") return null;
          p++;
          return v;
        }
        if (t === "1") { p++; return true; }
        if (t === "0") { p++; return false; }
        if (/^[A-Z]$/.test(t) && t in env) { p++; return env[t]; }
        return null;
      };
      const val = parseOr();
      return p === toks.length ? val : null;
    };

    const rows = useMemo(() => {
      if (!vars.length) return [];
      const total = 1 << vars.length;
      const out: { inputs: boolean[]; res: boolean }[] = [];
      for (let i = 0; i < total; i++) {
        const vals = vars.map((_, idx) => Boolean((i >> (vars.length - 1 - idx)) & 1));
        const env: Record<string, boolean> = {};
        vars.forEach((v, idx) => { env[v] = vals[idx]; });
        const res = evalBool(expr, env);
        if (res === null) return [];
        out.push({ inputs: vals, res });
      }
      return out;
    }, [expr, vars]);
    return (
      <div className={styles.pane}>
        <div><label className="mk-label">Boolean Expression (use A–E with &&, ||, !, ^)</label><input className="mk-input" style={{ fontFamily: "var(--font-mono)" }} value={expr} onChange={(e) => setExpr(e.target.value)} /></div>
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead><tr>{vars.map((v) => <th key={v}>{v}</th>)}<th>Result</th></tr></thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  {r.inputs.map((b, j) => <td key={j}>{b ? "1 (T)" : "0 (F)"}</td>)}
                  <td style={{ fontWeight: 700, color: r.res ? "var(--accent-success)" : "var(--fg-tertiary)" }}>{r.res ? "TRUE" : "FALSE"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // 8. Pomodoro Timer + Web Audio Brown Noise
  if (tool.mode === "pomodoro") {
    const [secs, setSecs] = useState(25 * 60);
    const [running, setRunning] = useState(false);
    const [noiseOn, setNoiseOn] = useState(false);
    const audioRef = useRef<AudioContext | null>(null);

    useEffect(() => {
      if (!running) return;
      const t = setInterval(() => setSecs((s) => (s > 0 ? s - 1 : 0)), 1000);
      return () => clearInterval(t);
    }, [running]);

    const toggleNoise = () => {
      if (noiseOn) {
        void audioRef.current?.close();
        audioRef.current = null;
        setNoiseOn(false);
      } else {
        const ctx = new AudioContext();
        const bufSize = ctx.sampleRate * 2;
        const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
        const data = buf.getChannelData(0);
        let lastOut = 0;
        for (let i = 0; i < bufSize; i++) {
          const white = Math.random() * 2 - 1;
          data[i] = (lastOut + 0.02 * white) / 1.02;
          lastOut = data[i];
          data[i] *= 1.8;
        }
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        const gain = ctx.createGain();
        gain.gain.value = 0.2;
        src.connect(gain).connect(ctx.destination);
        src.start();
        audioRef.current = ctx;
        setNoiseOn(true);
      }
    };

    useEffect(() => () => { void audioRef.current?.close(); }, []);

    const mm = String(Math.floor(secs / 60)).padStart(2, "0");
    const ss = String(secs % 60).padStart(2, "0");

    return (
      <div className={styles.pane} style={{ alignItems: "center", textAlign: "center", padding: "40px 20px" }}>
        <div className={styles.toolbarGroup}>
          <button type="button" className="mk-btn mk-btn--sm" onClick={() => { setRunning(false); setSecs(25 * 60); }}>Focus 25m</button>
          <button type="button" className="mk-btn mk-btn--sm" onClick={() => { setRunning(false); setSecs(50 * 60); }}>Deep 50m</button>
          <button type="button" className="mk-btn mk-btn--sm" onClick={() => { setRunning(false); setSecs(5 * 60); }}>Break 5m</button>
        </div>
        <div style={{ fontSize: 72, fontWeight: 700, fontFamily: "var(--font-mono)", letterSpacing: "-0.04em", margin: "12px 0" }}>
          {mm}:{ss}
        </div>
        <div className={styles.toolbarGroup}>
          <button type="button" className="mk-btn mk-btn--primary mk-btn--lg" onClick={() => setRunning((r) => !r)}>
            {running ? <Pause size={15} /> : <Play size={15} />} {running ? "Pause" : "Start Focus"}
          </button>
          <button type="button" className="mk-btn mk-btn--lg" onClick={() => { setRunning(false); setSecs(25 * 60); }}>
            <RotateCcw size={15} /> Reset
          </button>
          <button type="button" className="mk-btn mk-btn--lg" onClick={toggleNoise}>
            {noiseOn ? <Volume2 size={15} /> : <VolumeX size={15} />} {noiseOn ? "Brown Noise On" : "Brown Noise Off"}
          </button>
        </div>
      </div>
    );
  }

  // 9. Flashcards & Anki TSV Exporter
  if (tool.mode === "flashcards") {
    const [cards, setCards] = useState([
      { q: "What is Big-O of binary search?", a: "O(log n)" },
      { q: "What does ACID stand for in databases?", a: "Atomicity, Consistency, Isolation, Durability" },
    ]);
    const [idx, setIdx] = useState(0);
    const [flipped, setFlipped] = useState(false);
    const [qIn, setQIn] = useState("");
    const [aIn, setAIn] = useState("");
    const current = cards[idx] || cards[0];
    return (
      <div className={styles.twoCol}>
        <div className={styles.fieldStack}>
          <span className="mk-section-title">Study Mode ({idx + 1} / {cards.length})</span>
          <button
            type="button"
            className={styles.panelCard}
            style={{ minHeight: 200, justifyContent: "center", alignItems: "center", textAlign: "center", fontSize: 17, fontWeight: 600 }}
            onClick={() => setFlipped((f) => !f)}
          >
            <span style={{ fontSize: 11, textTransform: "uppercase", color: "var(--fg-tertiary)" }}>
              {flipped ? "Answer (click to flip)" : "Question (click to reveal)"}
            </span>
            <div>{flipped ? current?.a : current?.q}</div>
          </button>
          <div className={styles.toolbarGroup}>
            <button type="button" className="mk-btn" onClick={() => { setFlipped(false); setIdx((i) => (i - 1 + cards.length) % cards.length); }}>Prev</button>
            <button type="button" className="mk-btn mk-btn--primary" onClick={() => { setFlipped(false); setIdx((i) => (i + 1) % cards.length); }}>Next Card</button>
            <button type="button" className="mk-btn" onClick={() => downloadText(cards.map((c) => `${c.q}\t${c.a}`).join("\n"), "anki-deck.tsv")}>
              <Download size={13} /> Export Anki TSV
            </button>
          </div>
        </div>
        <div className={styles.fieldStack}>
          <span className="mk-section-title">Add Flashcard</span>
          <input className="mk-input" placeholder="Question / Front" value={qIn} onChange={(e) => setQIn(e.target.value)} />
          <textarea className="mk-textarea" style={{ minHeight: 90 }} placeholder="Answer / Back" value={aIn} onChange={(e) => setAIn(e.target.value)} />
          <button
            type="button"
            className="mk-btn mk-btn--primary"
            style={{ alignSelf: "flex-start" }}
            onClick={() => {
              if (!qIn.trim() || !aIn.trim()) return;
              setCards((p) => [...p, { q: qIn.trim(), a: aIn.trim() }]);
              setQIn(""); setAIn("");
            }}
          >
            <Plus size={13} /> Add Card
          </button>
        </div>
      </div>
    );
  }

  // 10. Spaced Repetition & Deadlines & Cornell Notes
  if (tool.mode === "spaced-rep") {
    const [start, setStart] = useState(() => new Date().toISOString().slice(0, 10));
    const intervals = [1, 3, 7, 14, 30, 60];
    const base = new Date(start + "T12:00:00");
    return (
      <div className={styles.pane}>
        <div><label className="mk-label">Study Session Date</label><input type="date" className="mk-input" style={{ maxWidth: 220 }} value={start} onChange={(e) => setStart(e.target.value)} /></div>
        <div className={styles.fieldStack}>
          {intervals.map((days, i) => {
            const d = new Date(base.getTime() + days * 86400000);
            return (
              <div key={days} className={styles.listCard}>
                <span>Review #{i + 1} (+{days} days)</span>
                <strong>{d.toDateString()}</strong>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (tool.mode === "deadlines") {
    const [tasks, setTasks] = useState([
      { title: "CS201 Midterm Exam", due: new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10) },
      { title: "History Essay Draft", due: new Date(Date.now() + 11 * 86400000).toISOString().slice(0, 10) },
    ]);
    const [title, setTitle] = useState("");
    const [due, setDue] = useState(() => new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));
    return (
      <div className={styles.pane}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 170px auto", gap: 8 }}>
          <input className="mk-input" placeholder="Assignment or exam..." value={title} onChange={(e) => setTitle(e.target.value)} />
          <input type="date" className="mk-input" value={due} onChange={(e) => setDue(e.target.value)} />
          <button type="button" className="mk-btn mk-btn--primary" onClick={() => { if (!title.trim()) return; setTasks((p) => [...p, { title: title.trim(), due }]); setTitle(""); }}><Plus size={13} /> Add</button>
        </div>
        <div className={styles.fieldStack}>
          {[...tasks].sort((a, b) => a.due.localeCompare(b.due)).map((t, i) => {
            const daysLeft = Math.ceil((new Date(t.due).getTime() - Date.now()) / 86400000);
            return (
              <div key={i} className={styles.listCard}>
                <div><strong>{t.title}</strong><div style={{ fontSize: 12, color: "var(--fg-tertiary)" }}>Due {t.due}</div></div>
                <div className={styles.toolbarGroup}>
                  <span className="mk-pill">{daysLeft >= 0 ? `${daysLeft}d left` : "Past due"}</span>
                  <button type="button" className="mk-btn mk-btn--ghost mk-btn--icon" onClick={() => setTasks((p) => p.filter((x) => x !== t))}><Trash2 size={13} /></button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // Cornell Notes / Cheat Sheet Printable Builder
  const [topic, setTopic] = useState("Lecture 04 — Operating Systems Scheduling");
  const [cues, setCues] = useState("Round Robin?\nStarvation?\nContext Switch?");
  const [notes, setNotes] = useState("- Round Robin gives each process a fixed time quantum.\n- Priority scheduling can cause starvation unless aging is used.\n- Context switches save PCB registers to kernel stack.");
  const [summary, setSummary] = useState("CPU schedulers balance throughput, turnaround time, and fairness using time slices and priority queues.");
  return (
    <div className={styles.pane}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <input className="mk-input" style={{ maxWidth: 460, fontWeight: 600 }} value={topic} onChange={(e) => setTopic(e.target.value)} />
        <button type="button" className="mk-btn mk-btn--primary" onClick={() => window.print()}><Printer size={13} /> Print / Save PDF</button>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "minmax(180px, 260px) 1fr", gap: 12 }}>
        <div><label className="mk-label">Cues / Key Questions</label><textarea className={styles.editorArea} style={{ minHeight: 260 }} value={cues} onChange={(e) => setCues(e.target.value)} /></div>
        <div><label className="mk-label">Main Lecture Notes</label><textarea className={styles.editorArea} style={{ minHeight: 260 }} value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
      </div>
      <div><label className="mk-label">Summary</label><textarea className="mk-textarea" style={{ minHeight: 90 }} value={summary} onChange={(e) => setSummary(e.target.value)} /></div>
    </div>
  );
}
