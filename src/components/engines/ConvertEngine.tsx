"use client";

import React, { useMemo, useState } from "react";
import { ArrowLeftRight, Copy } from "lucide-react";
import type { ToolDefinition } from "@/types/tool";
import { useMellokit } from "@/context/MellokitContext";
import styles from "./EngineWorkspace.module.scss";

interface UnitDef {
  id: string;
  label: string;
  factor: number; // multiply by factor to reach base unit
}

const UNIT_GROUPS: Record<string, UnitDef[]> = {
  length: [
    { id: "m", label: "Meters (m)", factor: 1 },
    { id: "km", label: "Kilometers (km)", factor: 1000 },
    { id: "cm", label: "Centimeters (cm)", factor: 0.01 },
    { id: "mm", label: "Millimeters (mm)", factor: 0.001 },
    { id: "in", label: "Inches (in)", factor: 0.0254 },
    { id: "ft", label: "Feet (ft)", factor: 0.3048 },
    { id: "yd", label: "Yards (yd)", factor: 0.9144 },
    { id: "mi", label: "Miles (mi)", factor: 1609.344 },
    { id: "nmi", label: "Nautical Miles (nmi)", factor: 1852 },
  ],
  mass: [
    { id: "kg", label: "Kilograms (kg)", factor: 1 },
    { id: "g", label: "Grams (g)", factor: 0.001 },
    { id: "mg", label: "Milligrams (mg)", factor: 1e-6 },
    { id: "lb", label: "Pounds (lb)", factor: 0.45359237 },
    { id: "oz", label: "Ounces (oz)", factor: 0.028349523125 },
    { id: "st", label: "Stone (st)", factor: 6.35029318 },
    { id: "t", label: "Metric Tons (t)", factor: 1000 },
  ],
  area: [
    { id: "sqm", label: "Square Meters (m²)", factor: 1 },
    { id: "sqft", label: "Square Feet (ft²)", factor: 0.09290304 },
    { id: "sqin", label: "Square Inches (in²)", factor: 0.00064516 },
    { id: "sqyd", label: "Square Yards (yd²)", factor: 0.83612736 },
    { id: "acre", label: "Acres", factor: 4046.8564224 },
    { id: "ha", label: "Hectares (ha)", factor: 10000 },
    { id: "sqkm", label: "Square Kilometers (km²)", factor: 1e6 },
    { id: "sqmi", label: "Square Miles (mi²)", factor: 2589988.110336 },
  ],
  volume: [
    { id: "l", label: "Liters (L)", factor: 1 },
    { id: "ml", label: "Milliliters (mL)", factor: 0.001 },
    { id: "gal", label: "US Gallons (gal)", factor: 3.785411784 },
    { id: "qt", label: "US Quarts (qt)", factor: 0.946352946 },
    { id: "pt", label: "US Pints (pt)", factor: 0.473176473 },
    { id: "cup", label: "US Cups", factor: 0.2365882365 },
    { id: "floz", label: "US Fluid Ounces (fl oz)", factor: 0.0295735296 },
    { id: "m3", label: "Cubic Meters (m³)", factor: 1000 },
  ],
  speed: [
    { id: "mps", label: "Meters / sec (m/s)", factor: 1 },
    { id: "kmh", label: "Kilometers / hr (km/h)", factor: 1 / 3.6 },
    { id: "mph", label: "Miles / hr (mph)", factor: 0.44704 },
    { id: "kn", label: "Knots (kn)", factor: 0.514444 },
    { id: "mach", label: "Mach (sea level)", factor: 343 },
  ],
  time: [
    { id: "s", label: "Seconds (s)", factor: 1 },
    { id: "ms", label: "Milliseconds (ms)", factor: 0.001 },
    { id: "min", label: "Minutes (min)", factor: 60 },
    { id: "hr", label: "Hours (hr)", factor: 3600 },
    { id: "day", label: "Days", factor: 86400 },
    { id: "wk", label: "Weeks", factor: 604800 },
    { id: "yr", label: "Years (365.25d)", factor: 31557600 },
  ],
  storage: [
    { id: "B", label: "Bytes (B)", factor: 1 },
    { id: "KB", label: "Kilobytes (KB)", factor: 1e3 },
    { id: "MB", label: "Megabytes (MB)", factor: 1e6 },
    { id: "GB", label: "Gigabytes (GB)", factor: 1e9 },
    { id: "TB", label: "Terabytes (TB)", factor: 1e12 },
    { id: "KiB", label: "Kibibytes (KiB)", factor: 1024 },
    { id: "MiB", label: "Mebibytes (MiB)", factor: 1024 ** 2 },
    { id: "GiB", label: "Gibibytes (GiB)", factor: 1024 ** 3 },
  ],
  transfer: [
    { id: "Mbps", label: "Megabits / sec (Mbps)", factor: 1 },
    { id: "MBps", label: "Megabytes / sec (MB/s)", factor: 8 },
    { id: "Gbps", label: "Gigabits / sec (Gbps)", factor: 1000 },
    { id: "GBps", label: "Gigabytes / sec (GB/s)", factor: 8000 },
    { id: "Kbps", label: "Kilobits / sec (Kbps)", factor: 0.001 },
  ],
  pressure: [
    { id: "pa", label: "Pascals (Pa)", factor: 1 },
    { id: "kpa", label: "Kilopascals (kPa)", factor: 1000 },
    { id: "bar", label: "Bar", factor: 100000 },
    { id: "psi", label: "PSI (lbf/in²)", factor: 6894.757 },
    { id: "atm", label: "Atmospheres (atm)", factor: 101325 },
    { id: "mmhg", label: "mmHg / Torr", factor: 133.322 },
  ],
  energy: [
    { id: "j", label: "Joules (J)", factor: 1 },
    { id: "kj", label: "Kilojoules (kJ)", factor: 1000 },
    { id: "cal", label: "Calories (cal)", factor: 4.184 },
    { id: "kcal", label: "Kilocalories (kcal)", factor: 4184 },
    { id: "wh", label: "Watt-hours (Wh)", factor: 3600 },
    { id: "kwh", label: "Kilowatt-hours (kWh)", factor: 3600000 },
    { id: "btu", label: "BTU", factor: 1055.06 },
  ],
  power: [
    { id: "w", label: "Watts (W)", factor: 1 },
    { id: "kw", label: "Kilowatts (kW)", factor: 1000 },
    { id: "mw", label: "Megawatts (MW)", factor: 1e6 },
    { id: "hp", label: "Horsepower (HP)", factor: 745.69987 },
  ],
  frequency: [
    { id: "hz", label: "Hertz (Hz)", factor: 1 },
    { id: "khz", label: "Kilohertz (kHz)", factor: 1e3 },
    { id: "mhz", label: "Megahertz (MHz)", factor: 1e6 },
    { id: "ghz", label: "Gigahertz (GHz)", factor: 1e9 },
  ],
  angle: [
    { id: "deg", label: "Degrees (°)", factor: 1 },
    { id: "rad", label: "Radians (rad)", factor: 180 / Math.PI },
    { id: "grad", label: "Gradians (gon)", factor: 0.9 },
    { id: "turn", label: "Turns (rev)", factor: 360 },
  ],
  cooking: [
    { id: "ml", label: "Milliliters (mL)", factor: 1 },
    { id: "tsp", label: "Teaspoons (tsp)", factor: 4.92892 },
    { id: "tbsp", label: "Tablespoons (tbsp)", factor: 14.7868 },
    { id: "floz", label: "Fluid Ounces (fl oz)", factor: 29.5735 },
    { id: "cup", label: "US Cups", factor: 236.588 },
    { id: "l", label: "Liters (L)", factor: 1000 },
  ],
  force: [
    { id: "n", label: "Newtons (N)", factor: 1 },
    { id: "kn", label: "Kilonewtons (kN)", factor: 1000 },
    { id: "lbf", label: "Pound-force (lbf)", factor: 4.44822 },
    { id: "kgf", label: "Kilogram-force (kgf)", factor: 9.80665 },
  ],
  torque: [
    { id: "nm", label: "Newton-meters (N·m)", factor: 1 },
    { id: "ftlb", label: "Foot-pounds (ft-lb)", factor: 1.355818 },
    { id: "inlb", label: "Inch-pounds (in-lb)", factor: 0.112985 },
  ],
  illuminance: [
    { id: "lx", label: "Lux (lx)", factor: 1 },
    { id: "klx", label: "Kilolux (klx)", factor: 1000 },
    { id: "fc", label: "Foot-candles (fc)", factor: 10.7639 },
  ],
  flow: [
    { id: "lpm", label: "Liters / min (L/min)", factor: 1 },
    { id: "gpm", label: "US Gallons / min (GPM)", factor: 3.78541 },
    { id: "m3h", label: "Cubic Meters / hr (m³/h)", factor: 16.6667 },
  ],
  typography: [
    { id: "px", label: "CSS Pixels (px)", factor: 1 },
    { id: "pt", label: "Points (pt)", factor: 96 / 72 },
    { id: "pc", label: "Picas (pc)", factor: 16 },
    { id: "in", label: "Inches (in)", factor: 96 },
    { id: "mm", label: "Millimeters (mm)", factor: 96 / 25.4 },
    { id: "cm", label: "Centimeters (cm)", factor: 96 / 2.54 },
  ],
};

function fmtNum(n: number): string {
  if (!Number.isFinite(n)) return "—";
  if (Math.abs(n) !== 0 && (Math.abs(n) >= 1e9 || Math.abs(n) < 1e-5)) {
    return n.toExponential(4);
  }
  return Number(n.toFixed(6)).toString();
}

export function ConvertEngine({ tool }: { tool: ToolDefinition }) {
  const { notify } = useMellokit();
  const [value, setValue] = useState("1");

  const units = UNIT_GROUPS[tool.mode] || UNIT_GROUPS.length;
  const [fromId, setFromId] = useState(units[0].id);
  const [toId, setToId] = useState(units[1]?.id || units[0].id);

  const num = parseFloat(value);

  // Special converters: temperature, fuel, shoe
  if (tool.mode === "temperature") {
    const [tUnit, setTUnit] = useState<"C" | "F" | "K">("C");
    const c =
      tUnit === "C" ? num : tUnit === "F" ? ((num - 32) * 5) / 9 : num - 273.15;
    const f = (c * 9) / 5 + 32;
    const k = c + 273.15;
    return (
      <div className={styles.pane}>
        <div className={styles.fieldRow}>
          <div>
            <label className="mk-label">Temperature Value</label>
            <input
              type="number"
              className="mk-input"
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />
          </div>
          <div>
            <label className="mk-label">Input Scale</label>
            <select
              className="mk-select"
              value={tUnit}
              onChange={(e) => setTUnit(e.target.value as "C" | "F" | "K")}
            >
              <option value="C">Celsius (°C)</option>
              <option value="F">Fahrenheit (°F)</option>
              <option value="K">Kelvin (K)</option>
            </select>
          </div>
        </div>
        <div className="mk-stat-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))" }}>
          <div className="mk-stat-box">
            <div className="mk-stat-box__label">Celsius (°C)</div>
            <div className="mk-stat-box__value">{fmtNum(c)} °C</div>
          </div>
          <div className="mk-stat-box">
            <div className="mk-stat-box__label">Fahrenheit (°F)</div>
            <div className="mk-stat-box__value">{fmtNum(f)} °F</div>
          </div>
          <div className="mk-stat-box">
            <div className="mk-stat-box__label">Kelvin (K)</div>
            <div className="mk-stat-box__value">{fmtNum(k)} K</div>
          </div>
        </div>
      </div>
    );
  }

  if (tool.mode === "fuel") {
    const mpg = Number.isFinite(num) && num > 0 ? num : 30;
    const l100 = 235.214583 / mpg;
    const kml = mpg * 0.425144;
    return (
      <div className={styles.pane}>
        <div>
          <label className="mk-label">US Miles per Gallon (MPG)</label>
          <input
            type="number"
            className="mk-input"
            value={value === "1" ? "30" : value}
            onChange={(e) => setValue(e.target.value)}
          />
        </div>
        <div className="mk-stat-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))" }}>
          <div className="mk-stat-box">
            <div className="mk-stat-box__label">Liters / 100 km</div>
            <div className="mk-stat-box__value">{l100.toFixed(2)} L/100km</div>
          </div>
          <div className="mk-stat-box">
            <div className="mk-stat-box__label">Kilometers / Liter</div>
            <div className="mk-stat-box__value">{kml.toFixed(2)} km/L</div>
          </div>
          <div className="mk-stat-box">
            <div className="mk-stat-box__label">UK Imperial MPG</div>
            <div className="mk-stat-box__value">{(mpg * 1.20095).toFixed(2)} MPG</div>
          </div>
        </div>
      </div>
    );
  }

  if (tool.mode === "shoe") {
    const us = Number.isFinite(num) && num > 3 ? num : 9;
    const eu = Math.round((us + 33) * 2) / 2;
    const uk = us - 1;
    const cm = (us * 0.846 + 18.6).toFixed(1);
    return (
      <div className={styles.pane}>
        <div>
          <label className="mk-label">US Men&apos;s Shoe Size</label>
          <input
            type="number"
            step="0.5"
            className="mk-input"
            value={value === "1" ? "9" : value}
            onChange={(e) => setValue(e.target.value)}
          />
        </div>
        <div className="mk-stat-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))" }}>
          <div className="mk-stat-box">
            <div className="mk-stat-box__label">US Men</div>
            <div className="mk-stat-box__value">{us}</div>
          </div>
          <div className="mk-stat-box">
            <div className="mk-stat-box__label">US Women</div>
            <div className="mk-stat-box__value">{us + 1.5}</div>
          </div>
          <div className="mk-stat-box">
            <div className="mk-stat-box__label">EU</div>
            <div className="mk-stat-box__value">{eu}</div>
          </div>
          <div className="mk-stat-box">
            <div className="mk-stat-box__label">UK</div>
            <div className="mk-stat-box__value">{uk}</div>
          </div>
          <div className="mk-stat-box">
            <div className="mk-stat-box__label">Foot Length (cm)</div>
            <div className="mk-stat-box__value">{cm} cm</div>
          </div>
        </div>
      </div>
    );
  }

  const fromUnit = units.find((u) => u.id === fromId) || units[0];
  const toUnit = units.find((u) => u.id === toId) || units[1] || units[0];

  const baseVal = Number.isFinite(num) ? num * fromUnit.factor : NaN;
  const converted = baseVal / toUnit.factor;

  const allRows = useMemo(
    () =>
      units.map((u) => ({
        ...u,
        result: Number.isFinite(baseVal) ? baseVal / u.factor : NaN,
      })),
    [units, baseVal]
  );

  return (
    <div className={styles.pane}>
      <div className={styles.fieldRow}>
        <div>
          <label className="mk-label">Value</label>
          <input
            type="number"
            className="mk-input"
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr auto 1fr", gap: 8, alignItems: "end" }}>
          <div>
            <label className="mk-label">From</label>
            <select
              className="mk-select"
              value={fromUnit.id}
              onChange={(e) => setFromId(e.target.value)}
            >
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.label}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            className="mk-btn mk-btn--icon"
            aria-label="Swap units"
            onClick={() => {
              setFromId(toUnit.id);
              setToId(fromUnit.id);
            }}
          >
            <ArrowLeftRight size={14} />
          </button>
          <div>
            <label className="mk-label">To</label>
            <select
              className="mk-select"
              value={toUnit.id}
              onChange={(e) => setToId(e.target.value)}
            >
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      <div className={styles.resultHero}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
          <div>
            <div className={styles.resultBig}>
              {fmtNum(converted)} {toUnit.id}
            </div>
            <div className={styles.resultSub}>
              {value || "0"} {fromUnit.label} = {fmtNum(converted)} {toUnit.label}
            </div>
          </div>
          <button
            type="button"
            className="mk-btn mk-btn--sm"
            onClick={async () => {
              await navigator.clipboard.writeText(fmtNum(converted));
              notify("Copied converted value");
            }}
          >
            <Copy size={13} /> Copy
          </button>
        </div>
      </div>

      <div className="mk-section-title">All Equivalents</div>
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Unit</th>
              <th>Value</th>
              <th style={{ width: 80 }}>Action</th>
            </tr>
          </thead>
          <tbody>
            {allRows.map((row) => (
              <tr key={row.id}>
                <td>{row.label}</td>
                <td style={{ fontFamily: "var(--font-mono)", fontWeight: 500 }}>
                  {fmtNum(row.result)}
                </td>
                <td>
                  <button
                    type="button"
                    className="mk-btn mk-btn--ghost mk-btn--sm"
                    onClick={async () => {
                      await navigator.clipboard.writeText(fmtNum(row.result));
                      notify(`Copied ${row.id}`);
                    }}
                  >
                    Copy
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
