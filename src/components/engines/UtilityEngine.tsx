"use client";

import React, { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Copy, Download, Pause, Play, RefreshCw, RotateCcw } from "lucide-react";
import type { ToolDefinition } from "@/types/tool";
import { useMellokit } from "@/context/MellokitContext";
import { downloadBlob, downloadText } from "@/lib/storage";
import styles from "./EngineWorkspace.module.scss";

function toRoman(num: number): string {
  const n = Math.max(1, Math.min(3999, Math.floor(num)));
  const map: [number, string][] = [[1000,"M"],[900,"CM"],[500,"D"],[400,"CD"],[100,"C"],[90,"XC"],[50,"L"],[40,"XL"],[10,"X"],[9,"IX"],[5,"V"],[4,"IV"],[1,"I"]];
  let rem = n, out = "";
  for (const [v, s] of map) { while (rem >= v) { out += s; rem -= v; } }
  return out;
}

export function UtilityEngine({ tool }: { tool: ToolDefinition }) {
  const { notify, addTrayFile } = useMellokit();

  const copy = async (s: string) => {
    await navigator.clipboard.writeText(s);
    notify("Copied to clipboard");
  };

  // 1. QR Code Generator (URL, Wi-Fi, vCard, Email, SMS)
  if (tool.mode === "qr") {
    const qrType = (tool.config?.qrType as string) || "url";
    const [text, setText] = useState("https://mellokit.vercel.app");
    const [ssid, setSsid] = useState("Campus_WiFi");
    const [wifiPass, setWifiPass] = useState("study2026");
    const [vName, setVName] = useState("Alex Chen");
    const [vEmail, setVEmail] = useState("alex@university.edu");
    const [qrDark, setQrDark] = useState("#18181b");
    const [qrLight, setQrLight] = useState("#ffffff");
    const [dataUrl, setDataUrl] = useState("");
    const [svgOut, setSvgOut] = useState("");

    const payload =
      qrType === "wifi"
        ? `WIFI:T:WPA;S:${ssid};P:${wifiPass};;`
        : qrType === "vcard"
        ? `BEGIN:VCARD\nVERSION:3.0\nFN:${vName}\nEMAIL:${vEmail}\nEND:VCARD`
        : qrType === "email"
        ? `mailto:${vEmail}?subject=Hello`
        : qrType === "sms"
        ? `SMSTO:${vName}:${text}`
        : text;

    useEffect(() => {
      if (!payload.trim()) return;
      const color = { dark: qrDark, light: qrLight };
      void QRCode.toDataURL(payload, { width: 512, margin: 2, color }).then(setDataUrl);
      void QRCode.toString(payload, { type: "svg", margin: 2, color }).then(setSvgOut);
    }, [payload, qrDark, qrLight]);

    const savePng = async () => {
      if (!dataUrl) return;
      const res = await fetch(dataUrl);
      const blob = await res.blob();
      await addTrayFile(blob, `${tool.slug}.png`, tool.slug);
      downloadBlob(blob, `${tool.slug}.png`);
    };

    return (
      <div className={styles.splitLayout}>
        <div className={styles.pane}>
          {qrType === "wifi" ? (
            <div className={styles.fieldRow}>
              <div><label className="mk-label">Network Name (SSID)</label><input className="mk-input" value={ssid} onChange={(e) => setSsid(e.target.value)} /></div>
              <div><label className="mk-label">Wi-Fi Password</label><input className="mk-input" value={wifiPass} onChange={(e) => setWifiPass(e.target.value)} /></div>
            </div>
          ) : qrType === "vcard" || qrType === "email" ? (
            <div className={styles.fieldRow}>
              <div><label className="mk-label">Name</label><input className="mk-input" value={vName} onChange={(e) => setVName(e.target.value)} /></div>
              <div><label className="mk-label">Email</label><input className="mk-input" value={vEmail} onChange={(e) => setVEmail(e.target.value)} /></div>
            </div>
          ) : (
            <div><label className="mk-label">URL or Text Content</label><textarea className="mk-textarea" value={text} onChange={(e) => setText(e.target.value)} /></div>
          )}
          <div className={styles.previewStage}>
            {dataUrl && <img src={dataUrl} alt="Generated QR code" style={{ width: 240, height: 240, background: "#fff", padding: 10 }} />}
          </div>
        </div>
        <aside className={styles.inspector}>
          <div className="mk-section-title">QR Colors</div>
          <div className={styles.fieldRow}>
            <div>
              <label className="mk-label">Foreground</label>
              <input type="color" value={qrDark} onChange={(e) => setQrDark(e.target.value)} style={{ width: "100%", height: 34 }} aria-label="QR foreground color" />
            </div>
            <div>
              <label className="mk-label">Background</label>
              <input type="color" value={qrLight} onChange={(e) => setQrLight(e.target.value)} style={{ width: "100%", height: 34 }} aria-label="QR background color" />
            </div>
          </div>
          <div className="mk-section-title">Export QR Code</div>
          <button type="button" className="mk-btn mk-btn--primary" onClick={savePng}><Download size={13} /> Download PNG (512px)</button>
          <button type="button" className="mk-btn" onClick={() => downloadText(svgOut, `${tool.slug}.svg`, "image/svg+xml")}><Download size={13} /> Download SVG</button>
          <div className="mk-section-title">Encoded Payload</div>
          <pre className="mk-code-block">{payload}</pre>
        </aside>
      </div>
    );
  }

  // 2. Barcode Generator (SVG)
  if (tool.mode === "barcode") {
    const [val, setVal] = useState("MELLOKIT-2026");
    const bars: number[] = [];
    for (const ch of val) {
      const code = ch.charCodeAt(0);
      for (let b = 6; b >= 0; b--) bars.push((code >> b) & 1);
      bars.push(0);
    }
    const width = Math.max(220, bars.length * 3 + 40);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="120" viewBox="0 0 ${width} 120"><rect width="100%" height="100%" fill="#ffffff"/>${bars.map((bit, i) => (bit ? `<rect x="${20 + i * 3}" y="14" width="2.4" height="76" fill="#0a0a0a"/>` : "")).join("")}<text x="50%" y="108" text-anchor="middle" font-family="monospace" font-size="13" fill="#0a0a0a">${val}</text></svg>`;
    return (
      <div className={styles.pane}>
        <div><label className="mk-label">Barcode Value</label><input className="mk-input" style={{ maxWidth: 320, fontFamily: "var(--font-mono)" }} value={val} onChange={(e) => setVal(e.target.value)} /></div>
        <div className={styles.previewStage}><img src={`data:image/svg+xml,${encodeURIComponent(svg)}`} alt="Barcode" /></div>
        <button type="button" className="mk-btn mk-btn--primary" style={{ alignSelf: "flex-start" }} onClick={() => downloadText(svg, "barcode.svg", "image/svg+xml")}><Download size={13} /> Download SVG</button>
      </div>
    );
  }

  // 3. Random Number / Dice / Coin / Picker / Teams / Username
  if (["random-number", "dice", "coin", "picker", "teams", "username"].includes(tool.mode)) {
    const [min, setMin] = useState(1);
    const [max, setMax] = useState(100);
    const [sides, setSides] = useState(20);
    const [names, setNames] = useState("Alex\nMaya\nLiam\nSofia\nNoah\nChloe");
    const [teamCount, setTeamCount] = useState(2);
    const [out, setOut] = useState("");

    const roll = () => {
      const randInt = (a: number, b: number) => {
        const arr = new Uint32Array(1);
        crypto.getRandomValues(arr);
        return a + (arr[0] % Math.max(1, b - a + 1));
      };
      if (tool.mode === "random-number") setOut(String(randInt(min, max)));
      else if (tool.mode === "dice") setOut(`Rolled D${sides}: ${randInt(1, sides)}`);
      else if (tool.mode === "coin") setOut(randInt(0, 1) === 0 ? "HEADS" : "TAILS");
      else if (tool.mode === "picker") {
        const list = names.split("\n").map((s) => s.trim()).filter(Boolean);
        setOut(list.length ? `Winner: ${list[randInt(0, list.length - 1)]}` : "Add items above");
      } else if (tool.mode === "teams") {
        const list = names.split("\n").map((s) => s.trim()).filter(Boolean);
        for (let i = list.length - 1; i > 0; i--) {
          const j = randInt(0, i);
          [list[i], list[j]] = [list[j], list[i]];
        }
        const groups: string[][] = Array.from({ length: Math.max(2, teamCount) }, () => []);
        list.forEach((p, idx) => groups[idx % groups.length].push(p));
        setOut(groups.map((g, i) => `Team ${i + 1}: ${g.join(", ")}`).join("\n"));
      } else {
        const adj = ["swift","calm","solar","neon","crisp","mint","polar","velvet"];
        const noun = ["fox","kit","dev","owl","wave","spark","peak","core"];
        setOut(Array.from({ length: 8 }, () => `@${adj[randInt(0, adj.length - 1)]}${noun[randInt(0, noun.length - 1)]}${randInt(10, 99)}`).join("\n"));
      }
    };

    useEffect(() => { roll(); }, [tool.mode]);

    return (
      <div className={styles.pane}>
        {tool.mode === "random-number" && (
          <div className={styles.fieldRow}>
            <div><label className="mk-label">Min</label><input type="number" className="mk-input" value={min} onChange={(e) => setMin(Number(e.target.value))} /></div>
            <div><label className="mk-label">Max</label><input type="number" className="mk-input" value={max} onChange={(e) => setMax(Number(e.target.value))} /></div>
          </div>
        )}
        {tool.mode === "dice" && (
          <div className={styles.toolbarGroup}>
            {[4, 6, 8, 10, 12, 20, 100].map((d) => (
              <button key={d} type="button" className="mk-btn mk-btn--sm" onClick={() => setSides(d)}>D{d}</button>
            ))}
          </div>
        )}
        {(tool.mode === "picker" || tool.mode === "teams") && (
          <>
            <textarea className="mk-textarea" value={names} onChange={(e) => setNames(e.target.value)} />
            {tool.mode === "teams" && (
              <div><label className="mk-label">Number of Teams</label><input type="number" className="mk-input" style={{ maxWidth: 120 }} min={2} max={10} value={teamCount} onChange={(e) => setTeamCount(Number(e.target.value))} /></div>
            )}
          </>
        )}
        <div className={styles.resultHero}>
          <pre style={{ fontFamily: "var(--font-mono)", fontSize: 22, fontWeight: 700, whiteSpace: "pre-wrap" }}>{out}</pre>
          <div className={styles.toolbarGroup} style={{ marginTop: 12 }}>
            <button type="button" className="mk-btn mk-btn--primary" onClick={roll}><RefreshCw size={13} /> Generate Again</button>
            <button type="button" className="mk-btn" onClick={() => copy(out)}><Copy size={13} /> Copy</button>
          </div>
        </div>
      </div>
    );
  }

  // 4. Date Diff / Age / Date Add / World Clock
  if (["date-diff", "age", "date-add", "timezone"].includes(tool.mode)) {
    const [d1, setD1] = useState("2004-05-15");
    const [d2, setD2] = useState(() => new Date().toISOString().slice(0, 10));
    const [daysOffset, setDaysOffset] = useState(90);

    if (tool.mode === "timezone") {
      const zones = ["UTC", "America/New_York", "America/Los_Angeles", "Europe/London", "Asia/Singapore", "Asia/Tokyo"];
      const [now, setNow] = useState<Date | null>(null);
      useEffect(() => {
        setNow(new Date());
        const id = setInterval(() => setNow(new Date()), 1000);
        return () => clearInterval(id);
      }, []);
      return (
        <div className={styles.pane}>
          <div className="mk-stat-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
            {zones.map((tz) => (
              <div key={tz} className="mk-stat-box">
                <div className="mk-stat-box__label">{tz}</div>
                <div className="mk-stat-box__value" style={{ fontSize: 16 }}>
                  {now ? new Intl.DateTimeFormat("en-US", { timeZone: tz, dateStyle: "medium", timeStyle: "medium" }).format(now) : "—"}
                </div>
              </div>
            ))}
          </div>
        </div>
      );
    }

    if (tool.mode === "date-add") {
      const target = new Date(new Date(d2 + "T12:00:00").getTime() + daysOffset * 86400000);
      return (
        <div className={styles.pane}>
          <div className={styles.fieldRow}>
            <div><label className="mk-label">Start Date</label><input type="date" className="mk-input" value={d2} onChange={(e) => setD2(e.target.value)} /></div>
            <div><label className="mk-label">Days to Add (negative to subtract)</label><input type="number" className="mk-input" value={daysOffset} onChange={(e) => setDaysOffset(Number(e.target.value))} /></div>
          </div>
          <div className={styles.resultHero}><div className={styles.resultSub}>Result Date</div><div className={styles.resultBig}>{target.toDateString()}</div></div>
        </div>
      );
    }

    const start = new Date(d1 + "T00:00:00");
    const end = new Date(d2 + "T00:00:00");
    const diffDays = Math.round(Math.abs(end.getTime() - start.getTime()) / 86400000);
    let weekdays = 0;
    const minT = Math.min(start.getTime(), end.getTime());
    const maxT = Math.max(start.getTime(), end.getTime());
    for (let t = minT; t <= maxT && diffDays <= 5000; t += 86400000) {
      const day = new Date(t).getDay();
      if (day !== 0 && day !== 6) weekdays++;
    }
    return (
      <div className={styles.pane}>
        <div className={styles.fieldRow}>
          <div><label className="mk-label">{tool.mode === "age" ? "Date of Birth" : "Start Date"}</label><input type="date" className="mk-input" value={d1} onChange={(e) => setD1(e.target.value)} /></div>
          <div><label className="mk-label">End Date</label><input type="date" className="mk-input" value={d2} onChange={(e) => setD2(e.target.value)} /></div>
        </div>
        <div className="mk-stat-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))" }}>
          <div className="mk-stat-box"><div className="mk-stat-box__label">Total Days</div><div className="mk-stat-box__value">{diffDays.toLocaleString()}</div></div>
          <div className="mk-stat-box"><div className="mk-stat-box__label">Approx Years</div><div className="mk-stat-box__value">{(diffDays / 365.25).toFixed(2)}</div></div>
          <div className="mk-stat-box"><div className="mk-stat-box__label">Weeks</div><div className="mk-stat-box__value">{(diffDays / 7).toFixed(1)}</div></div>
          {diffDays <= 5000 && <div className="mk-stat-box"><div className="mk-stat-box__label">Business Days</div><div className="mk-stat-box__value">{weekdays}</div></div>}
        </div>
      </div>
    );
  }

  // 5. Stopwatch & Countdown
  if (tool.mode === "stopwatch" || tool.mode === "countdown") {
    const [ms, setMs] = useState(tool.mode === "countdown" ? 300000 : 0);
    const [running, setRunning] = useState(false);
    useEffect(() => {
      if (!running) return;
      const t = setInterval(() => setMs((m) => (tool.mode === "countdown" ? Math.max(0, m - 100) : m + 100)), 100);
      return () => clearInterval(t);
    }, [running, tool.mode]);
    const totalSec = Math.floor(ms / 1000);
    const mm = String(Math.floor(totalSec / 60)).padStart(2, "0");
    const ss = String(totalSec % 60).padStart(2, "0");
    const ds = Math.floor((ms % 1000) / 100);
    return (
      <div className={styles.pane} style={{ alignItems: "center", textAlign: "center", padding: "40px 20px" }}>
        <div style={{ fontSize: 64, fontWeight: 700, fontFamily: "var(--font-mono)" }}>{mm}:{ss}.{ds}</div>
        <div className={styles.toolbarGroup}>
          <button type="button" className="mk-btn mk-btn--primary mk-btn--lg" onClick={() => setRunning((r) => !r)}>
            {running ? <Pause size={15} /> : <Play size={15} />} {running ? "Pause" : "Start"}
          </button>
          <button type="button" className="mk-btn mk-btn--lg" onClick={() => { setRunning(false); setMs(tool.mode === "countdown" ? 300000 : 0); }}>
            <RotateCcw size={15} /> Reset
          </button>
        </div>
      </div>
    );
  }

  // 6. Roman Numeral & Scientific Notation
  const [val, setVal] = useState("2026");
  const num = Number(val);
  return (
    <div className={styles.pane}>
      <div><label className="mk-label">Number</label><input type="number" className="mk-input" style={{ maxWidth: 260 }} value={val} onChange={(e) => setVal(e.target.value)} /></div>
      <div className={styles.resultHero}>
        <div className={styles.resultSub}>{tool.mode === "roman" ? "Roman Numeral" : "Scientific Notation"}</div>
        <div className={styles.resultBig}>
          {Number.isFinite(num) ? (tool.mode === "roman" ? toRoman(num) : num.toExponential(4)) : "—"}
        </div>
      </div>
    </div>
  );
}
