"use client";

import React, { useState } from "react";
import { Copy, Download, Shuffle } from "lucide-react";
import type { ToolDefinition } from "@/types/tool";
import { useMellokit } from "@/context/MellokitContext";
import { downloadBlob, downloadText } from "@/lib/storage";
import styles from "./EngineWorkspace.module.scss";

function hexToRgb(hex: string): [number, number, number] {
  const c = hex.replace("#", "").trim();
  const full = c.length === 3 ? c.split("").map((x) => x + x).join("") : c.padEnd(6, "0");
  const n = parseInt(full.slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex(r: number, g: number, b: number): string {
  return (
    "#" +
    [r, g, b]
      .map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, "0"))
      .join("")
  );
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = ((g - b) / d + (g < b ? 6 : 0)) / 6; break;
      case g: h = ((b - r) / d + 2) / 6; break;
      case b: h = ((r - g) / d + 4) / 6; break;
    }
  }
  return [Math.round(h * 360), Math.round(s * 100), Math.round(l * 100)];
}

function hslToHex(h: number, s: number, l: number): string {
  h = ((h % 360) + 360) % 360;
  s /= 100; l /= 100;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const c = l - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
    return Math.round(255 * c);
  };
  return rgbToHex(f(0), f(8), f(4));
}

function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(fg: string, bg: string): number {
  const l1 = luminance(fg);
  const l2 = luminance(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

export function DesignEngine({ tool }: { tool: ToolDefinition }) {
  const { notify } = useMellokit();
  const [color, setColor] = useState("#2563eb");
  const [colorB, setColorB] = useState("#ffffff");

  const copy = async (s: string) => {
    await navigator.clipboard.writeText(s);
    notify("Copied to clipboard");
  };

  // 1. Color Picker / Converter
  if (tool.mode === "color-picker") {
    const [r, g, b] = hexToRgb(color);
    const [h, s, l] = rgbToHsl(r, g, b);
    const k = 1 - Math.max(r, g, b) / 255;
    const c = k === 1 ? 0 : (1 - r / 255 - k) / (1 - k);
    const m = k === 1 ? 0 : (1 - g / 255 - k) / (1 - k);
    const y = k === 1 ? 0 : (1 - b / 255 - k) / (1 - k);
    const formats = [
      ["HEX", color.toUpperCase()],
      ["RGB", `rgb(${r}, ${g}, ${b})`],
      ["HSL", `hsl(${h}deg ${s}% ${l}%)`],
      ["CMYK", `cmyk(${Math.round(c * 100)}%, ${Math.round(m * 100)}%, ${Math.round(y * 100)}%, ${Math.round(k * 100)}%)`],
      ["CSS Var", `--color-accent: ${color.toLowerCase()};`],
    ];
    return (
      <div className={styles.splitLayout}>
        <div className={styles.pane}>
          <div style={{ height: 220, borderRadius: 12, background: color, border: "1px solid var(--border-default)" }} />
          <div className={styles.fieldRow}>
            <div>
              <label className="mk-label">Pick Color</label>
              <input type="color" value={color} onChange={(e) => setColor(e.target.value)} style={{ width: "100%", height: 42, border: "1px solid var(--border-default)", borderRadius: 8 }} />
            </div>
            <div>
              <label className="mk-label">Hex Code</label>
              <input className="mk-input" style={{ fontFamily: "var(--font-mono)", height: 42 }} value={color} onChange={(e) => setColor(e.target.value)} />
            </div>
          </div>
        </div>
        <aside className={styles.inspector}>
          <div className="mk-section-title">Formats</div>
          {formats.map(([label, val]) => (
            <div key={label} className={styles.listCard}>
              <div style={{ minWidth: 0 }}>
                <div className="mk-label">{label}</div>
                <code style={{ fontFamily: "var(--font-mono)", fontSize: 12 }}>{val}</code>
              </div>
              <button type="button" className="mk-btn mk-btn--sm" onClick={() => copy(val)}><Copy size={12} /></button>
            </div>
          ))}
        </aside>
      </div>
    );
  }

  // 2. WCAG Contrast Checker
  if (tool.mode === "contrast") {
    const ratio = contrastRatio(color, colorB);
    return (
      <div className={styles.splitLayout}>
        <div className={styles.pane}>
          <div style={{ background: colorB, color, padding: 36, borderRadius: 12, border: "1px solid var(--border-default)" }}>
            <div style={{ fontSize: 24, fontWeight: 700, marginBottom: 8 }}>Crisp Accessible Typography</div>
            <p style={{ fontSize: 14.5, lineHeight: 1.6 }}>
              Checking foreground and background contrast ensures students and readers can read every interface comfortably in light or dark environments.
            </p>
          </div>
          <div className={styles.fieldRow}>
            <div>
              <label className="mk-label">Foreground / Text Color</label>
              <div style={{ display: "flex", gap: 8 }}>
                <input type="color" value={color} onChange={(e) => setColor(e.target.value)} style={{ width: 42, height: 34 }} />
                <input className="mk-input" value={color} onChange={(e) => setColor(e.target.value)} />
              </div>
            </div>
            <div>
              <label className="mk-label">Background Color</label>
              <div style={{ display: "flex", gap: 8 }}>
                <input type="color" value={colorB} onChange={(e) => setColorB(e.target.value)} style={{ width: 42, height: 34 }} />
                <input className="mk-input" value={colorB} onChange={(e) => setColorB(e.target.value)} />
              </div>
            </div>
          </div>
        </div>
        <aside className={styles.inspector}>
          <div className={styles.resultHero}>
            <div className={styles.resultSub}>WCAG Contrast Ratio</div>
            <div className={styles.resultBig}>{ratio.toFixed(2)} : 1</div>
          </div>
          {[
            ["AA Normal Text (≥ 4.5)", ratio >= 4.5],
            ["AAA Normal Text (≥ 7.0)", ratio >= 7.0],
            ["AA Large Text / UI (≥ 3.0)", ratio >= 3.0],
          ].map(([label, pass]) => (
            <div key={String(label)} className={styles.listCard}>
              <span style={{ fontSize: 12.5 }}>{String(label)}</span>
              <span style={{ fontWeight: 600, color: pass ? "var(--accent-success)" : "var(--accent-danger)" }}>
                {pass ? "PASS" : "FAIL"}
              </span>
            </div>
          ))}
        </aside>
      </div>
    );
  }

  // 3. Gradient Generator (Linear / Radial / Conic / Mesh)
  if (tool.mode === "gradient") {
    const [type, setType] = useState<"linear" | "radial" | "conic">(
      tool.config?.gradientType === "radial" ? "radial" : tool.config?.gradientType === "conic" ? "conic" : "linear"
    );
    const [angle, setAngle] = useState(135);
    const [c1, setC1] = useState("#1e3a8a");
    const [c2, setC2] = useState("#6366f1");
    const [c3, setC3] = useState("#ec4899");
    const cssBg =
      type === "linear"
        ? `linear-gradient(${angle}deg, ${c1} 0%, ${c2} 52%, ${c3} 100%)`
        : type === "radial"
        ? `radial-gradient(circle at 30% 30%, ${c1} 0%, ${c2} 55%, ${c3} 100%)`
        : `conic-gradient(from ${angle}deg, ${c1}, ${c2}, ${c3}, ${c1})`;
    const exportPng = () => {
      const canvas = document.createElement("canvas");
      canvas.width = 1600; canvas.height = 900;
      const ctx = canvas.getContext("2d")!;
      const grad = ctx.createLinearGradient(0, 0, 1600, 900);
      grad.addColorStop(0, c1); grad.addColorStop(0.52, c2); grad.addColorStop(1, c3);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 1600, 900);
      canvas.toBlob((blob) => blob && downloadBlob(blob, "mellokit-gradient.png"));
    };
    const randomize = () => {
      const r = () => `#${Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, "0")}`;
      setC1(r()); setC2(r()); setC3(r());
    };
    return (
      <div className={styles.splitLayout}>
        <div className={styles.pane}>
          <div style={{ height: 340, borderRadius: 12, background: cssBg, border: "1px solid var(--border-default)" }} />
          <pre className="mk-code-block">{`background: ${cssBg};`}</pre>
        </div>
        <aside className={styles.inspector}>
          <div className="mk-tabs">
            {(["linear", "radial", "conic"] as const).map((t) => (
              <button key={t} type="button" data-active={type === t} onClick={() => setType(t)}>{t}</button>
            ))}
          </div>
          <div>
            <label className="mk-label">Angle: {angle}°</label>
            <input type="range" className="mk-range" min={0} max={360} value={angle} onChange={(e) => setAngle(Number(e.target.value))} />
          </div>
          {[["Stop 1 (0%)", c1, setC1], ["Stop 2 (52%)", c2, setC2], ["Stop 3 (100%)", c3, setC3]].map(([label, val, setter]) => (
            <div key={String(label)} style={{ display: "grid", gridTemplateColumns: "38px 1fr", gap: 8, alignItems: "center" }}>
              <input type="color" value={String(val)} onChange={(e) => (setter as (v: string) => void)(e.target.value)} style={{ width: 38, height: 34 }} />
              <input className="mk-input" style={{ fontFamily: "var(--font-mono)" }} value={String(val)} onChange={(e) => (setter as (v: string) => void)(e.target.value)} />
            </div>
          ))}
          <div className={styles.toolbarGroup}>
            <button type="button" className="mk-btn mk-btn--sm" onClick={randomize}><Shuffle size={12} /> Random</button>
            <button type="button" className="mk-btn mk-btn--primary mk-btn--sm" onClick={() => copy(`background: ${cssBg};`)}><Copy size={12} /> Copy CSS</button>
            <button type="button" className="mk-btn mk-btn--sm" onClick={exportPng}><Download size={12} /> PNG</button>
          </div>
        </aside>
      </div>
    );
  }

  // 4. Palettes / Shades / Blender
  if (["palette", "shades", "blender"].includes(tool.mode)) {
    const [r, g, b] = hexToRgb(color);
    const [h, s, l] = rgbToHsl(r, g, b);
    const swatches: { label: string; hex: string }[] =
      tool.mode === "shades"
        ? [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950].map((step, i) => ({
            label: `${step}`,
            hex: hslToHex(h, Math.max(18, s), Math.max(8, Math.min(97, 96 - i * 8.5))),
          }))
        : tool.mode === "blender"
        ? Array.from({ length: 7 }, (_, i) => {
            const t = i / 6;
            const [r2, g2, b2] = hexToRgb(colorB === "#ffffff" ? "#ec4899" : colorB);
            return {
              label: `${Math.round(t * 100)}%`,
              hex: rgbToHex(r + (r2 - r) * t, g + (g2 - g) * t, b + (b2 - b) * t),
            };
          })
        : [
            { label: "Base", hex: color },
            { label: "Complement", hex: hslToHex(h + 180, s, l) },
            { label: "Analogous -30°", hex: hslToHex(h - 30, s, l) },
            { label: "Analogous +30°", hex: hslToHex(h + 30, s, l) },
            { label: "Triad 1", hex: hslToHex(h + 120, s, l) },
            { label: "Triad 2", hex: hslToHex(h + 240, s, l) },
          ];
    const scssVars = swatches.map((sw) => `$color-${sw.label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}: ${sw.hex};`).join("\n");
    return (
      <div className={styles.pane}>
        <div className={styles.toolbarGroup}>
          <input type="color" value={color} onChange={(e) => setColor(e.target.value)} style={{ width: 42, height: 34 }} />
          <input className="mk-input" style={{ maxWidth: 140, fontFamily: "var(--font-mono)" }} value={color} onChange={(e) => setColor(e.target.value)} />
          <button type="button" className="mk-btn mk-btn--primary mk-btn--sm" onClick={() => copy(scssVars)}><Copy size={12} /> Copy SCSS Vars</button>
        </div>
        <div className={styles.swatchGrid}>
          {swatches.map((sw) => (
            <button key={sw.label} type="button" className={styles.swatch} onClick={() => copy(sw.hex)}>
              <div className={styles.swatch__color} style={{ background: sw.hex }} />
              <div className={styles.swatch__meta}><strong>{sw.label}</strong><br />{sw.hex}</div>
            </button>
          ))}
        </div>
      </div>
    );
  }

  // 5. Box Shadow / Text Shadow / Border Radius / Glassmorphism / Flexbox / Grid / Clamp / Type Scale / SVG / Blob / Pattern / Placeholder / Clip-Path
  const [valA, setValA] = useState(16);
  const [valB, setValB] = useState(32);
  const [valC, setValC] = useState(12);
  const [svgCode, setSvgCode] = useState(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120"><rect width="120" height="120" rx="24" fill="#0a0a0a"/><circle cx="60" cy="60" r="28" fill="#ffffff"/></svg>`);

  if (tool.mode === "svg-viewer") {
    const minified = svgCode.replace(/<!--[\s\S]*?-->/g, "").replace(/\s+/g, " ").trim();
    const dataUri = `url("data:image/svg+xml,${encodeURIComponent(minified)}")`;
    return (
      <div className={styles.twoCol}>
        <div className={styles.fieldStack}>
          <span className="mk-section-title">SVG Markup</span>
          <textarea className={`${styles.editorArea} ${styles["editorArea--mono"]}`} value={svgCode} onChange={(e) => setSvgCode(e.target.value)} />
        </div>
        <div className={styles.fieldStack}>
          <div className={styles.previewStage}>
            <img src={`data:image/svg+xml,${encodeURIComponent(minified)}`} alt="SVG preview" />
          </div>
          <div className={styles.toolbarGroup}>
            <button type="button" className="mk-btn mk-btn--primary mk-btn--sm" onClick={() => copy(minified)}><Copy size={12} /> Copy Minified</button>
            <button type="button" className="mk-btn mk-btn--sm" onClick={() => copy(dataUri)}><Copy size={12} /> Copy CSS Data URI</button>
            <button type="button" className="mk-btn mk-btn--sm" onClick={() => downloadText(minified, "icon.svg", "image/svg+xml")}><Download size={12} /> Save SVG</button>
          </div>
        </div>
      </div>
    );
  }

  if (tool.mode === "clamp") {
    const minPx = valA, maxPx = valB, minVw = 375, maxVw = 1280;
    const slope = (maxPx - minPx) / (maxVw - minVw);
    const yAxis = -minVw * slope + minPx;
    const css = `font-size: clamp(${(minPx / 16).toFixed(3)}rem, ${(yAxis / 16).toFixed(3)}rem + ${(slope * 100).toFixed(3)}vw, ${(maxPx / 16).toFixed(3)}rem);`;
    return (
      <div className={styles.pane}>
        <div className={styles.fieldRow}>
          <div><label className="mk-label">Min Size (px at 375px): {minPx}px</label><input type="range" className="mk-range" min={12} max={48} value={minPx} onChange={(e) => setValA(Number(e.target.value))} /></div>
          <div><label className="mk-label">Max Size (px at 1280px): {maxPx}px</label><input type="range" className="mk-range" min={16} max={96} value={maxPx} onChange={(e) => setValB(Number(e.target.value))} /></div>
        </div>
        <pre className="mk-code-block">{css}</pre>
        <button type="button" className="mk-btn mk-btn--primary" style={{ alignSelf: "flex-start" }} onClick={() => copy(css)}><Copy size={13} /> Copy clamp()</button>
      </div>
    );
  }

  if (tool.mode === "placeholder") {
    const w = Math.max(64, valA * 40), h = Math.max(64, valB * 14);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="#f4f4f5"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" font-family="system-ui" font-size="24" fill="#71717a">${w} × ${h}</text></svg>`;
    return (
      <div className={styles.pane}>
        <div className={styles.fieldRow}>
          <div><label className="mk-label">Width: {w}px</label><input type="range" className="mk-range" min={4} max={40} value={valA} onChange={(e) => setValA(Number(e.target.value))} /></div>
          <div><label className="mk-label">Height: {h}px</label><input type="range" className="mk-range" min={8} max={60} value={valB} onChange={(e) => setValB(Number(e.target.value))} /></div>
        </div>
        <div className={styles.previewStage}><img src={`data:image/svg+xml,${encodeURIComponent(svg)}`} alt="Placeholder" /></div>
        <button type="button" className="mk-btn mk-btn--primary" style={{ alignSelf: "flex-start" }} onClick={() => downloadText(svg, `placeholder-${w}x${h}.svg`, "image/svg+xml")}><Download size={13} /> Download SVG</button>
      </div>
    );
  }

  if (tool.mode === "text-shadow") {
    const css = `text-shadow: ${valA - 20}px ${Math.round(valC / 2)}px ${valB}px ${color}66;`;
    return (
      <div className={styles.splitLayout}>
        <div className={styles.pane}>
          <div className={styles.previewStage}>
            <div style={{ fontSize: 42, fontWeight: 800, color: "var(--fg-primary)", textShadow: `${valA - 20}px ${Math.round(valC / 2)}px ${valB}px ${color}66`, letterSpacing: "-0.02em" }}>
              Mellokit Studio
            </div>
          </div>
          <pre className="mk-code-block">{css}</pre>
        </div>
        <aside className={styles.inspector}>
          <div className="mk-section-title">Text Shadow Controls</div>
          <div><label className="mk-label">Offset X ({valA - 20}px)</label><input type="range" className="mk-range" min={0} max={40} value={valA} onChange={(e) => setValA(Number(e.target.value))} /></div>
          <div><label className="mk-label">Offset Y ({Math.round(valC / 2)}px)</label><input type="range" className="mk-range" min={0} max={40} value={valC} onChange={(e) => setValC(Number(e.target.value))} /></div>
          <div><label className="mk-label">Blur Radius ({valB}px)</label><input type="range" className="mk-range" min={0} max={48} value={valB} onChange={(e) => setValB(Number(e.target.value))} /></div>
          <div><label className="mk-label">Shadow Tint</label><input type="color" value={color} onChange={(e) => setColor(e.target.value)} style={{ width: "100%", height: 34 }} aria-label="Shadow color" /></div>
          <button type="button" className="mk-btn mk-btn--primary" onClick={() => copy(css)}><Copy size={13} /> Copy CSS</button>
        </aside>
      </div>
    );
  }

  if (tool.mode === "type-scale") {
    const base = Math.max(12, Math.min(24, valA));
    const ratios = [
      { label: "Minor Third (1.200)", v: 1.2 },
      { label: "Major Third (1.250)", v: 1.25 },
      { label: "Perfect Fourth (1.333)", v: 1.333 },
      { label: "Golden Ratio (1.618)", v: 1.618 },
    ];
    const ratio = ratios[Math.min(ratios.length - 1, Math.floor(valC / 13))]?.v ?? 1.25;
    const steps = [
      { tag: "H1", p: 4 },
      { tag: "H2", p: 3 },
      { tag: "H3", p: 2 },
      { tag: "H4", p: 1 },
      { tag: "Body", p: 0 },
      { tag: "Small", p: -1 },
    ];
    const cssOut = steps
      .map((s) => `--font-${s.tag.toLowerCase()}: ${(base * Math.pow(ratio, s.p)).toFixed(1)}px;`)
      .join("\n");
    return (
      <div className={styles.splitLayout}>
        <div className={styles.pane}>
          <div className={styles.panelCard} style={{ gap: 14 }}>
            {steps.map((s) => {
              const px = Number((base * Math.pow(ratio, s.p)).toFixed(1));
              return (
                <div key={s.tag} style={{ display: "flex", alignItems: "baseline", gap: 12, borderBottom: "1px solid var(--border-subtle)", paddingBottom: 8 }}>
                  <span className="mk-pill" style={{ minWidth: 74, justifyContent: "center" }}>{s.tag} · {px}px</span>
                  <span style={{ fontSize: Math.min(54, px), fontWeight: s.p > 0 ? 700 : 400, lineHeight: 1.2 }}>
                    The quick brown fox jumps over the lazy dog
                  </span>
                </div>
              );
            })}
          </div>
          <pre className="mk-code-block">{`:root {\n${cssOut}\n}`}</pre>
        </div>
        <aside className={styles.inspector}>
          <div className="mk-section-title">Modular Type Scale</div>
          <div><label className="mk-label">Base Body Size ({base}px)</label><input type="range" className="mk-range" min={12} max={24} value={base} onChange={(e) => setValA(Number(e.target.value))} /></div>
          <div>
            <label className="mk-label">Scale Ratio ({ratio})</label>
            <select className="mk-select" value={ratio} onChange={(e) => setValC(ratios.findIndex((r) => r.v === Number(e.target.value)) * 13)}>
              {ratios.map((r) => <option key={r.label} value={r.v}>{r.label}</option>)}
            </select>
          </div>
          <button type="button" className="mk-btn mk-btn--primary" onClick={() => copy(`:root {\n${cssOut}\n}`)}><Copy size={13} /> Copy CSS Scale</button>
        </aside>
      </div>
    );
  }

  if (tool.mode === "blob") {
    const pts = Math.max(5, Math.min(12, Math.round(valA / 5) + 4));
    const amp = Math.max(6, Math.min(34, Math.round(valB / 2.2)));
    const seed = valC + 1;
    const cx = 150, cy = 150, r = 96;
    const coords = Array.from({ length: pts }, (_, i) => {
      const ang = (i / pts) * Math.PI * 2;
      const rad = r + Math.sin(i * seed * 1.7 + seed) * amp;
      return [cx + Math.cos(ang) * rad, cy + Math.sin(ang) * rad];
    });
    const d = coords.map((p, i) => {
      const next = coords[(i + 1) % coords.length];
      const mx = (p[0] + next[0]) / 2;
      const my = (p[1] + next[1]) / 2;
      return i === 0 ? `M ${mx.toFixed(1)} ${my.toFixed(1)}` : `Q ${p[0].toFixed(1)} ${p[1].toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)}`;
    }).join(" ") + ` Q ${coords[0][0].toFixed(1)} ${coords[0][1].toFixed(1)} ${((coords[0][0] + coords[1][0]) / 2).toFixed(1)} ${((coords[0][1] + coords[1][1]) / 2).toFixed(1)} Z`;
    const blobSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300"><path d="${d}" fill="${color}" /></svg>`;
    return (
      <div className={styles.splitLayout}>
        <div className={styles.pane}>
          <div className={styles.previewStage}>
            <svg viewBox="0 0 300 300" style={{ width: 260, height: 260 }} aria-label="Generated organic SVG blob">
              <path d={d} fill={color} />
            </svg>
          </div>
          <pre className="mk-code-block">{blobSvg}</pre>
        </div>
        <aside className={styles.inspector}>
          <div className="mk-section-title">SVG Blob Generator</div>
          <div><label className="mk-label">Complexity ({pts} lobes)</label><input type="range" className="mk-range" min={5} max={40} value={valA} onChange={(e) => setValA(Number(e.target.value))} /></div>
          <div><label className="mk-label">Contrast / Wobble ({amp})</label><input type="range" className="mk-range" min={10} max={70} value={valB} onChange={(e) => setValB(Number(e.target.value))} /></div>
          <div><label className="mk-label">Shape Seed ({seed})</label><input type="range" className="mk-range" min={1} max={48} value={valC} onChange={(e) => setValC(Number(e.target.value))} /></div>
          <div><label className="mk-label">Fill Color</label><input type="color" value={color} onChange={(e) => setColor(e.target.value)} style={{ width: "100%", height: 34 }} aria-label="Blob fill color" /></div>
          <div className={styles.toolbarGroup}>
            <button type="button" className="mk-btn mk-btn--primary mk-btn--sm" onClick={() => copy(blobSvg)}><Copy size={12} /> Copy SVG</button>
            <button type="button" className="mk-btn mk-btn--sm" onClick={() => downloadText(blobSvg, "mellokit-blob.svg", "image/svg+xml")}><Download size={12} /> Save SVG</button>
          </div>
        </aside>
      </div>
    );
  }

  // Visual CSS Playground (box-shadow, border-radius, glassmorphism, flexbox, grid, pattern, clip-path)
  const cssSnippet =
    tool.mode === "border-radius"
      ? `border-radius: ${valA}px ${valB}px ${valC}px ${valA}px;`
      : tool.mode === "glassmorphism"
      ? `background: rgba(255, 255, 255, 0.65);\nbackdrop-filter: blur(${valA}px);\nborder: 1px solid rgba(255, 255, 255, 0.35);\nborder-radius: ${valC}px;`
      : tool.mode === "flexbox"
      ? `display: flex;\njustify-content: space-between;\nalign-items: center;\ngap: ${valA}px;`
      : tool.mode === "grid"
      ? `display: grid;\ngrid-template-columns: repeat(${Math.max(2, Math.min(6, Math.round(valA / 5)))}, minmax(0, 1fr));\ngap: ${valC}px;`
      : tool.mode === "pattern"
      ? `background-image: radial-gradient(#d4d4d8 1px, transparent 1px);\nbackground-size: ${valA}px ${valA}px;`
      : tool.mode === "clip-path"
      ? `clip-path: polygon(50% 0%, 100% 38%, 82% 100%, 18% 100%, 0% 38%);`
      : `box-shadow: 0 ${valA}px ${valB}px -4px rgba(0, 0, 0, 0.14);`;

  return (
    <div className={styles.splitLayout}>
      <div className={styles.pane}>
        <div className={styles.previewStage}>
          <div
            style={{
              width: 220,
              height: 150,
              background: tool.mode === "pattern" ? `radial-gradient(#a1a1aa 1.2px, transparent 1.2px) 0 0 / ${valA}px ${valA}px #fafafa` : "var(--bg-canvas)",
              border: "1px solid var(--border-default)",
              borderRadius: tool.mode === "border-radius" ? `${valA}px ${valB}px ${valC}px ${valA}px` : 12,
              boxShadow: tool.mode === "box-shadow" ? `0 ${valA}px ${valB}px -4px rgba(0,0,0,0.16)` : undefined,
              clipPath: tool.mode === "clip-path" ? "polygon(50% 0%, 100% 38%, 82% 100%, 18% 100%, 0% 38%)" : undefined,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontWeight: 600,
              fontSize: 13,
            }}
          >
            Live Preview
          </div>
        </div>
        <pre className="mk-code-block">{cssSnippet}</pre>
      </div>
      <aside className={styles.inspector}>
        <div className="mk-section-title">Controls</div>
        <div><label className="mk-label">Primary ({valA}px)</label><input type="range" className="mk-range" min={0} max={64} value={valA} onChange={(e) => setValA(Number(e.target.value))} /></div>
        <div><label className="mk-label">Blur / Secondary ({valB}px)</label><input type="range" className="mk-range" min={0} max={80} value={valB} onChange={(e) => setValB(Number(e.target.value))} /></div>
        <div><label className="mk-label">Radius / Gap ({valC}px)</label><input type="range" className="mk-range" min={0} max={48} value={valC} onChange={(e) => setValC(Number(e.target.value))} /></div>
        <button type="button" className="mk-btn mk-btn--primary" onClick={() => copy(cssSnippet)}><Copy size={13} /> Copy CSS</button>
      </aside>
    </div>
  );
}
