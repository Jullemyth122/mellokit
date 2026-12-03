"use client";

import React, { useState } from "react";
import { Copy } from "lucide-react";
import type { ToolDefinition } from "@/types/tool";
import { useMellokit } from "@/context/MellokitContext";
import styles from "./EngineWorkspace.module.scss";

interface FieldSpec {
  key: string;
  label: string;
  defaultValue: number;
  step?: number;
}

interface CalcResult {
  primary: string;
  primaryLabel: string;
  metrics: { label: string; value: string }[];
  note?: string;
}

function gcd(a: number, b: number): number {
  a = Math.abs(Math.round(a));
  b = Math.abs(Math.round(b));
  while (b) [a, b] = [b, a % b];
  return a || 1;
}

function factorial(n: number): number {
  if (n < 0 || n > 170) return NaN;
  let r = 1;
  for (let i = 2; i <= Math.floor(n); i++) r *= i;
  return r;
}

function safeMathEval(expr: string): number {
  const input = expr.trim();
  if (!input) return NaN;

  type Tok = { type: "num"; v: number } | { type: "id"; v: string } | { type: "op"; v: string };
  const tokens: Tok[] = [];
  let i = 0;
  while (i < input.length) {
    const ch = input[i];
    if (/\s/.test(ch)) { i++; continue; }
    if (/[0-9.]/.test(ch)) {
      let s = "";
      while (i < input.length && /[0-9.eE]/.test(input[i])) {
        if ((input[i] === "e" || input[i] === "E") && (input[i + 1] === "+" || input[i + 1] === "-")) {
          s += input[i] + input[i + 1];
          i += 2;
        } else {
          s += input[i++];
        }
      }
      const num = Number(s);
      if (!Number.isFinite(num)) return NaN;
      tokens.push({ type: "num", v: num });
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let s = "";
      while (i < input.length && /[a-zA-Z0-9_]/.test(input[i])) s += input[i++];
      tokens.push({ type: "id", v: s.toLowerCase() });
      continue;
    }
    if ("+-*/%^(),".includes(ch)) {
      if (ch === "*" && input[i + 1] === "*") {
        tokens.push({ type: "op", v: "^" });
        i += 2;
      } else {
        tokens.push({ type: "op", v: ch });
        i++;
      }
      continue;
    }
    return NaN;
  }

  let pos = 0;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  const FUNCS: Record<string, (...a: number[]) => number> = {
    sin: Math.sin,
    cos: Math.cos,
    tan: Math.tan,
    asin: Math.asin,
    acos: Math.acos,
    atan: Math.atan,
    sqrt: Math.sqrt,
    abs: Math.abs,
    log: Math.log10,
    ln: Math.log,
    log10: Math.log10,
    log2: Math.log2,
    exp: Math.exp,
    ceil: Math.ceil,
    floor: Math.floor,
    round: Math.round,
    pow: Math.pow,
    min: Math.min,
    max: Math.max,
  };

  function parseAdd(): number {
    let left = parseMul();
    while (peek()?.type === "op" && (peek()!.v === "+" || peek()!.v === "-")) {
      const op = consume().v;
      const right = parseMul();
      left = op === "+" ? left + right : left - right;
    }
    return left;
  }

  function parseMul(): number {
    let left = parsePow();
    while (peek()?.type === "op" && (peek()!.v === "*" || peek()!.v === "/" || peek()!.v === "%")) {
      const op = consume().v;
      const right = parsePow();
      left = op === "*" ? left * right : op === "/" ? left / right : left % right;
    }
    return left;
  }

  function parsePow(): number {
    const base = parseUnary();
    if (peek()?.type === "op" && peek()!.v === "^") {
      consume();
      return Math.pow(base, parsePow());
    }
    return base;
  }

  function parseUnary(): number {
    if (peek()?.type === "op" && (peek()!.v === "+" || peek()!.v === "-")) {
      const op = consume().v;
      const v = parseUnary();
      return op === "-" ? -v : v;
    }
    return parsePrimary();
  }

  function parsePrimary(): number {
    const t = peek();
    if (!t) return NaN;
    if (t.type === "num") { consume(); return t.v; }
    if (t.type === "id") {
      consume();
      if (t.v === "pi") return Math.PI;
      if (t.v === "e") return Math.E;
      const fn = FUNCS[t.v];
      if (!fn || peek()?.type !== "op" || peek()!.v !== "(") return NaN;
      consume();
      const args: number[] = [];
      if (!(peek()?.type === "op" && peek()!.v === ")")) {
        args.push(parseAdd());
        while (peek()?.type === "op" && peek()!.v === ",") {
          consume();
          args.push(parseAdd());
        }
      }
      if (peek()?.type !== "op" || peek()!.v !== ")") return NaN;
      consume();
      return fn(...args);
    }
    if (t.type === "op" && t.v === "(") {
      consume();
      const val = parseAdd();
      if (peek()?.type !== "op" || peek()!.v !== ")") return NaN;
      consume();
      return val;
    }
    return NaN;
  }

  const result = parseAdd();
  if (pos !== tokens.length || !Number.isFinite(result)) return NaN;
  return result;
}

const SCHEMAS: Record<
  string,
  { fields: FieldSpec[]; compute: (v: Record<string, number>, cfg?: Record<string, unknown>) => CalcResult }
> = {
  percentage: {
    fields: [
      { key: "x", label: "Percentage (%)", defaultValue: 20 },
      { key: "y", label: "Of Number", defaultValue: 250 },
    ],
    compute: (v) => ({
      primaryLabel: `${v.x}% of ${v.y}`,
      primary: ((v.x / 100) * v.y).toFixed(2),
      metrics: [
        { label: `${v.x} is what % of ${v.y}`, value: `${((v.x / (v.y || 1)) * 100).toFixed(2)}%` },
        { label: `${v.y} + ${v.x}%`, value: (v.y * (1 + v.x / 100)).toFixed(2) },
        { label: `${v.y} - ${v.x}%`, value: (v.y * (1 - v.x / 100)).toFixed(2) },
      ],
    }),
  },
  "pct-change": {
    fields: [
      { key: "oldVal", label: "Original Value", defaultValue: 80 },
      { key: "newVal", label: "New Value", defaultValue: 105 },
    ],
    compute: (v) => {
      const diff = v.newVal - v.oldVal;
      const pct = (diff / (v.oldVal || 1)) * 100;
      return {
        primaryLabel: "Percentage Change",
        primary: `${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%`,
        metrics: [
          { label: "Absolute Difference", value: `${diff >= 0 ? "+" : ""}${diff.toFixed(2)}` },
          { label: "Multiplier", value: `${(v.newVal / (v.oldVal || 1)).toFixed(3)}×` },
        ],
      };
    },
  },
  tip: {
    fields: [
      { key: "bill", label: "Bill Amount ($)", defaultValue: 64.5 },
      { key: "tip", label: "Tip (%)", defaultValue: 18 },
      { key: "people", label: "Split Between (People)", defaultValue: 3 },
    ],
    compute: (v) => {
      const tipAmt = v.bill * (v.tip / 100);
      const total = v.bill + tipAmt;
      const people = Math.max(1, Math.round(v.people));
      return {
        primaryLabel: "Per Person Total",
        primary: `$${(total / people).toFixed(2)}`,
        metrics: [
          { label: "Total Tip", value: `$${tipAmt.toFixed(2)}` },
          { label: "Grand Total", value: `$${total.toFixed(2)}` },
          { label: "Tip / Person", value: `$${(tipAmt / people).toFixed(2)}` },
        ],
      };
    },
  },
  discount: {
    fields: [
      { key: "price", label: "Original Price ($)", defaultValue: 120 },
      { key: "off", label: "Discount (%)", defaultValue: 25 },
      { key: "tax", label: "Sales Tax (%)", defaultValue: 8 },
    ],
    compute: (v) => {
      const saved = v.price * (v.off / 100);
      const sub = v.price - saved;
      const final = sub * (1 + v.tax / 100);
      return {
        primaryLabel: "Final Price",
        primary: `$${final.toFixed(2)}`,
        metrics: [
          { label: "You Save", value: `$${saved.toFixed(2)}` },
          { label: "Pre-Tax Sale Price", value: `$${sub.toFixed(2)}` },
          { label: "Tax Added", value: `$${(final - sub).toFixed(2)}` },
        ],
      };
    },
  },
  "sales-tax": {
    fields: [
      { key: "amount", label: "Amount ($)", defaultValue: 100 },
      { key: "rate", label: "Tax / VAT Rate (%)", defaultValue: 8.5 },
    ],
    compute: (v) => {
      const tax = v.amount * (v.rate / 100);
      const reverseBase = v.amount / (1 + v.rate / 100);
      return {
        primaryLabel: "Total (Tax Added)",
        primary: `$${(v.amount + tax).toFixed(2)}`,
        metrics: [
          { label: "Tax Amount", value: `$${tax.toFixed(2)}` },
          { label: "If Tax-Inclusive → Pre-Tax", value: `$${reverseBase.toFixed(2)}` },
          { label: "Extracted Tax", value: `$${(v.amount - reverseBase).toFixed(2)}` },
        ],
      };
    },
  },
  ratio: {
    fields: [
      { key: "a", label: "A", defaultValue: 16 },
      { key: "b", label: "B", defaultValue: 9 },
      { key: "c", label: "New A (solve B)", defaultValue: 1920 },
    ],
    compute: (v) => {
      const g = gcd(v.a, v.b);
      const x = (v.c * v.b) / (v.a || 1);
      return {
        primaryLabel: "Solved Proportion (X)",
        primary: x.toFixed(2),
        metrics: [
          { label: "Simplified Ratio", value: `${Math.round(v.a / g)} : ${Math.round(v.b / g)}` },
          { label: "Decimal Ratio", value: (v.a / (v.b || 1)).toFixed(4) },
        ],
      };
    },
  },
  fraction: {
    fields: [
      { key: "num", label: "Numerator", defaultValue: 42 },
      { key: "den", label: "Denominator", defaultValue: 56 },
    ],
    compute: (v) => {
      const d = v.den || 1;
      const g = gcd(v.num, d);
      const sn = Math.round(v.num / g);
      const sd = Math.round(d / g);
      return {
        primaryLabel: "Simplified Fraction",
        primary: `${sn} / ${sd}`,
        metrics: [
          { label: "Decimal", value: (v.num / d).toFixed(6) },
          { label: "Percentage", value: `${((v.num / d) * 100).toFixed(2)}%` },
          { label: "GCD", value: String(g) },
        ],
      };
    },
  },
  prime: {
    fields: [{ key: "n", label: "Integer to Test", defaultValue: 360 }],
    compute: (v) => {
      const n = Math.max(2, Math.floor(Math.abs(v.n)));
      const factors: number[] = [];
      let rem = n;
      for (let d = 2; d * d <= rem; d++) {
        while (rem % d === 0) {
          factors.push(d);
          rem /= d;
        }
      }
      if (rem > 1) factors.push(rem);
      const isPrime = factors.length === 1 && factors[0] === n;
      return {
        primaryLabel: `Is ${n} Prime?`,
        primary: isPrime ? "Yes — Prime" : "Composite",
        metrics: [
          { label: "Prime Factorization", value: factors.join(" × ") },
          { label: "Total Prime Factors", value: String(factors.length) },
        ],
      };
    },
  },
  "gcd-lcm": {
    fields: [
      { key: "a", label: "First Integer", defaultValue: 48 },
      { key: "b", label: "Second Integer", defaultValue: 180 },
    ],
    compute: (v) => {
      const g = gcd(v.a, v.b);
      const l = Math.abs(Math.round(v.a) * Math.round(v.b)) / g;
      return {
        primaryLabel: "GCD / LCM",
        primary: `GCD ${g} · LCM ${l}`,
        metrics: [
          { label: "Greatest Common Divisor", value: String(g) },
          { label: "Least Common Multiple", value: String(l) },
        ],
      };
    },
  },
  quadratic: {
    fields: [
      { key: "a", label: "a (x²)", defaultValue: 1 },
      { key: "b", label: "b (x)", defaultValue: -5 },
      { key: "c", label: "c (constant)", defaultValue: 6 },
    ],
    compute: (v) => {
      const a = v.a || 1;
      const disc = v.b * v.b - 4 * a * v.c;
      const vx = -v.b / (2 * a);
      const vy = a * vx * vx + v.b * vx + v.c;
      if (disc >= 0) {
        const r1 = (-v.b + Math.sqrt(disc)) / (2 * a);
        const r2 = (-v.b - Math.sqrt(disc)) / (2 * a);
        return {
          primaryLabel: "Real Roots",
          primary: `x₁ = ${r1.toFixed(4)}, x₂ = ${r2.toFixed(4)}`,
          metrics: [
            { label: "Discriminant (Δ)", value: disc.toFixed(3) },
            { label: "Vertex", value: `(${vx.toFixed(2)}, ${vy.toFixed(2)})` },
          ],
        };
      }
      const imag = Math.sqrt(-disc) / (2 * a);
      return {
        primaryLabel: "Complex Roots",
        primary: `${vx.toFixed(3)} ± ${Math.abs(imag).toFixed(3)}i`,
        metrics: [
          { label: "Discriminant (Δ)", value: disc.toFixed(3) },
          { label: "Vertex", value: `(${vx.toFixed(2)}, ${vy.toFixed(2)})` },
        ],
      };
    },
  },
  circle: {
    fields: [{ key: "r", label: "Radius (r)", defaultValue: 10 }],
    compute: (v) => ({
      primaryLabel: "Area",
      primary: (Math.PI * v.r * v.r).toFixed(4),
      metrics: [
        { label: "Circumference", value: (2 * Math.PI * v.r).toFixed(4) },
        { label: "Diameter", value: (2 * v.r).toFixed(4) },
      ],
    }),
  },
  triangle: {
    fields: [
      { key: "a", label: "Leg a", defaultValue: 3 },
      { key: "b", label: "Leg b", defaultValue: 4 },
    ],
    compute: (v) => {
      const c = Math.hypot(v.a, v.b);
      return {
        primaryLabel: "Hypotenuse (c)",
        primary: c.toFixed(4),
        metrics: [
          { label: "Area", value: ((v.a * v.b) / 2).toFixed(4) },
          { label: "Perimeter", value: (v.a + v.b + c).toFixed(4) },
          { label: "Angle A", value: `${((Math.atan2(v.a, v.b) * 180) / Math.PI).toFixed(2)}°` },
        ],
      };
    },
  },
  rectangle: {
    fields: [
      { key: "w", label: "Width", defaultValue: 12 },
      { key: "h", label: "Height", defaultValue: 8 },
    ],
    compute: (v) => ({
      primaryLabel: "Area",
      primary: (v.w * v.h).toFixed(2),
      metrics: [
        { label: "Perimeter", value: (2 * (v.w + v.h)).toFixed(2) },
        { label: "Diagonal", value: Math.hypot(v.w, v.h).toFixed(4) },
      ],
    }),
  },
  sphere: {
    fields: [{ key: "r", label: "Radius (r)", defaultValue: 5 }],
    compute: (v) => ({
      primaryLabel: "Volume",
      primary: ((4 / 3) * Math.PI * v.r ** 3).toFixed(4),
      metrics: [
        { label: "Surface Area", value: (4 * Math.PI * v.r ** 2).toFixed(4) },
        { label: "Diameter", value: (2 * v.r).toFixed(2) },
      ],
    }),
  },
  cylinder: {
    fields: [
      { key: "r", label: "Radius (r)", defaultValue: 4 },
      { key: "h", label: "Height (h)", defaultValue: 10 },
    ],
    compute: (v) => ({
      primaryLabel: "Volume",
      primary: (Math.PI * v.r * v.r * v.h).toFixed(4),
      metrics: [
        { label: "Total Surface Area", value: (2 * Math.PI * v.r * (v.r + v.h)).toFixed(4) },
        { label: "Lateral Area", value: (2 * Math.PI * v.r * v.h).toFixed(4) },
      ],
    }),
  },
  cone: {
    fields: [
      { key: "r", label: "Radius (r)", defaultValue: 4 },
      { key: "h", label: "Height (h)", defaultValue: 9 },
    ],
    compute: (v) => {
      const s = Math.hypot(v.r, v.h);
      return {
        primaryLabel: "Volume",
        primary: ((Math.PI * v.r * v.r * v.h) / 3).toFixed(4),
        metrics: [
          { label: "Slant Height", value: s.toFixed(4) },
          { label: "Surface Area", value: (Math.PI * v.r * (v.r + s)).toFixed(4) },
        ],
      };
    },
  },
  combinatorics: {
    fields: [
      { key: "n", label: "Total Items (n)", defaultValue: 10 },
      { key: "r", label: "Chosen (r)", defaultValue: 3 },
    ],
    compute: (v) => {
      const n = Math.max(0, Math.floor(v.n));
      const r = Math.min(n, Math.max(0, Math.floor(v.r)));
      const npr = factorial(n) / factorial(n - r);
      const ncr = npr / factorial(r);
      return {
        primaryLabel: `C(${n}, ${r}) Combinations`,
        primary: Math.round(ncr).toLocaleString(),
        metrics: [
          { label: `P(${n}, ${r}) Permutations`, value: Math.round(npr).toLocaleString() },
          { label: `${n}! Factorial`, value: factorial(n).toLocaleString() },
        ],
      };
    },
  },
  log: {
    fields: [
      { key: "x", label: "Value (x)", defaultValue: 1024 },
      { key: "base", label: "Custom Base (b)", defaultValue: 2 },
    ],
    compute: (v) => ({
      primaryLabel: `log_${v.base}(${v.x})`,
      primary: (Math.log(v.x) / Math.log(v.base)).toFixed(6),
      metrics: [
        { label: "Natural Log ln(x)", value: Math.log(v.x).toFixed(6) },
        { label: "log₁₀(x)", value: Math.log10(v.x).toFixed(6) },
        { label: "log₂(x)", value: Math.log2(v.x).toFixed(6) },
      ],
    }),
  },
  bmi: {
    fields: [
      { key: "kg", label: "Weight (kg)", defaultValue: 70 },
      { key: "cm", label: "Height (cm)", defaultValue: 175 },
    ],
    compute: (v) => {
      const m = (v.cm || 175) / 100;
      const bmi = v.kg / (m * m);
      const cat =
        bmi < 18.5 ? "Underweight" : bmi < 25 ? "Healthy range" : bmi < 30 ? "Overweight" : "Obese";
      return {
        primaryLabel: "Body Mass Index",
        primary: bmi.toFixed(1),
        metrics: [
          { label: "Category", value: cat },
          { label: "Healthy Range (kg)", value: `${(18.5 * m * m).toFixed(1)} – ${(24.9 * m * m).toFixed(1)} kg` },
        ],
      };
    },
  },
  tdee: {
    fields: [
      { key: "kg", label: "Weight (kg)", defaultValue: 72 },
      { key: "cm", label: "Height (cm)", defaultValue: 176 },
      { key: "age", label: "Age (years)", defaultValue: 21 },
      { key: "act", label: "Activity Multiplier (1.2–1.9)", defaultValue: 1.55, step: 0.05 },
    ],
    compute: (v) => {
      const bmr = 10 * v.kg + 6.25 * v.cm - 5 * v.age + 5;
      const tdee = bmr * v.act;
      return {
        primaryLabel: "Estimated Daily Maintenance (TDEE)",
        primary: `${Math.round(tdee)} kcal/day`,
        metrics: [
          { label: "Resting BMR", value: `${Math.round(bmr)} kcal` },
          { label: "Mild Deficit (-300)", value: `${Math.round(tdee - 300)} kcal` },
          { label: "Lean Surplus (+300)", value: `${Math.round(tdee + 300)} kcal` },
        ],
      };
    },
  },
  pace: {
    fields: [
      { key: "km", label: "Distance (km)", defaultValue: 5 },
      { key: "min", label: "Total Time (minutes)", defaultValue: 25 },
    ],
    compute: (v) => {
      const paceKm = v.min / (v.km || 1);
      const paceMi = paceKm * 1.60934;
      const fmt = (m: number) => `${Math.floor(m)}:${String(Math.round((m % 1) * 60)).padStart(2, "0")}`;
      return {
        primaryLabel: "Pace per Kilometer",
        primary: `${fmt(paceKm)} / km`,
        metrics: [
          { label: "Pace per Mile", value: `${fmt(paceMi)} / mi` },
          { label: "Speed", value: `${((v.km / (v.min || 1)) * 60).toFixed(2)} km/h` },
          { label: "10K Estimate", value: `${fmt(paceKm * 10)} min` },
        ],
      };
    },
  },
  sleep: {
    fields: [
      { key: "wakeHr", label: "Wake-Up Hour (0–23)", defaultValue: 7 },
      { key: "wakeMin", label: "Wake-Up Minute (0–59)", defaultValue: 0 },
    ],
    compute: (v) => {
      const target = ((v.wakeHr % 24) * 60 + (v.wakeMin % 60));
      const fmt = (mins: number) => {
        const m = ((mins % 1440) + 1440) % 1440;
        const h = Math.floor(m / 60);
        const mm = m % 60;
        return `${String(h).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
      };
      return {
        primaryLabel: "Ideal Bedtime (5 Cycles · 7.5h + 15m fall asleep)",
        primary: fmt(target - 465),
        metrics: [
          { label: "6 Cycles (9h sleep)", value: fmt(target - 555) },
          { label: "5 Cycles (7.5h sleep)", value: fmt(target - 465) },
          { label: "4 Cycles (6h sleep)", value: fmt(target - 375) },
        ],
      };
    },
  },
  "unit-price": {
    fields: [
      { key: "p1", label: "Option A Price ($)", defaultValue: 4.99 },
      { key: "q1", label: "Option A Size (oz/g/count)", defaultValue: 16 },
      { key: "p2", label: "Option B Price ($)", defaultValue: 7.49 },
      { key: "q2", label: "Option B Size (oz/g/count)", defaultValue: 28 },
    ],
    compute: (v) => {
      const u1 = v.p1 / (v.q1 || 1);
      const u2 = v.p2 / (v.q2 || 1);
      const winner = u1 < u2 ? "Option A is cheaper" : u2 < u1 ? "Option B is cheaper" : "Equal value";
      const diffPct = Math.abs((u1 - u2) / Math.max(u1, u2, 0.0001)) * 100;
      return {
        primaryLabel: "Best Value",
        primary: `${winner} (${diffPct.toFixed(1)}% less)`,
        metrics: [
          { label: "Option A Unit Price", value: `$${u1.toFixed(4)} / unit` },
          { label: "Option B Unit Price", value: `$${u2.toFixed(4)} / unit` },
        ],
      };
    },
  },
  electricity: {
    fields: [
      { key: "watts", label: "Device Power (Watts)", defaultValue: 350 },
      { key: "hours", label: "Hours per Day", defaultValue: 6 },
      { key: "rate", label: "Electricity Rate ($/kWh)", defaultValue: 0.16, step: 0.01 },
    ],
    compute: (v) => {
      const kwhDay = (v.watts * v.hours) / 1000;
      const daily = kwhDay * v.rate;
      return {
        primaryLabel: "Monthly Cost (30 days)",
        primary: `$${(daily * 30).toFixed(2)}`,
        metrics: [
          { label: "Daily Cost", value: `$${daily.toFixed(3)}` },
          { label: "Yearly Cost", value: `$${(daily * 365).toFixed(2)}` },
          { label: "Monthly kWh", value: `${(kwhDay * 30).toFixed(1)} kWh` },
        ],
      };
    },
  },
  slope: {
    fields: [
      { key: "x1", label: "x₁", defaultValue: 1 },
      { key: "y1", label: "y₁", defaultValue: 2 },
      { key: "x2", label: "x₂", defaultValue: 5 },
      { key: "y2", label: "y₂", defaultValue: 10 },
    ],
    compute: (v) => {
      const dx = v.x2 - v.x1;
      const dy = v.y2 - v.y1;
      const m = dx === 0 ? Infinity : dy / dx;
      return {
        primaryLabel: "Slope (m)",
        primary: Number.isFinite(m) ? m.toFixed(4) : "Undefined (vertical)",
        metrics: [
          { label: "Distance", value: Math.hypot(dx, dy).toFixed(4) },
          { label: "Midpoint", value: `(${((v.x1 + v.x2) / 2).toFixed(2)}, ${((v.y1 + v.y2) / 2).toFixed(2)})` },
          { label: "Grade %", value: Number.isFinite(m) ? `${(m * 100).toFixed(1)}%` : "∞" },
        ],
      };
    },
  },
  // Finance & Business
  compound: {
    fields: [
      { key: "p", label: "Starting Principal ($)", defaultValue: 5000 },
      { key: "monthly", label: "Monthly Contribution ($)", defaultValue: 300 },
      { key: "rate", label: "Annual Return (%)", defaultValue: 8 },
      { key: "years", label: "Years", defaultValue: 10 },
    ],
    compute: (v) => {
      const r = v.rate / 100 / 12;
      const n = v.years * 12;
      const fvPrincipal = v.p * Math.pow(1 + r, n);
      const fvContrib = r === 0 ? v.monthly * n : v.monthly * ((Math.pow(1 + r, n) - 1) / r);
      const total = fvPrincipal + fvContrib;
      const invested = v.p + v.monthly * n;
      return {
        primaryLabel: `Future Value (${v.years} yrs)`,
        primary: `$${total.toLocaleString(undefined, { maximumFractionDigits: 2 })}`,
        metrics: [
          { label: "Total Contributed", value: `$${invested.toLocaleString()}` },
          { label: "Compound Interest Earned", value: `$${(total - invested).toLocaleString(undefined, { maximumFractionDigits: 2 })}` },
        ],
      };
    },
  },
  "simple-interest": {
    fields: [
      { key: "p", label: "Principal ($)", defaultValue: 2000 },
      { key: "r", label: "Annual Rate (%)", defaultValue: 5 },
      { key: "t", label: "Years", defaultValue: 4 },
    ],
    compute: (v) => {
      const interest = v.p * (v.r / 100) * v.t;
      return {
        primaryLabel: "Total Balance",
        primary: `$${(v.p + interest).toFixed(2)}`,
        metrics: [{ label: "Simple Interest", value: `$${interest.toFixed(2)}` }],
      };
    },
  },
  loan: {
    fields: [
      { key: "p", label: "Loan Amount ($)", defaultValue: 25000 },
      { key: "apr", label: "Annual Interest Rate (%)", defaultValue: 6.5, step: 0.1 },
      { key: "years", label: "Loan Term (Years)", defaultValue: 10 },
    ],
    compute: (v) => {
      const r = v.apr / 100 / 12;
      const n = Math.max(1, v.years * 12);
      const pmt = r === 0 ? v.p / n : (v.p * r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1);
      const total = pmt * n;
      return {
        primaryLabel: "Monthly Payment",
        primary: `$${pmt.toFixed(2)} / mo`,
        metrics: [
          { label: "Total Repaid", value: `$${total.toLocaleString(undefined, { maximumFractionDigits: 2 })}` },
          { label: "Total Interest", value: `$${(total - v.p).toLocaleString(undefined, { maximumFractionDigits: 2 })}` },
        ],
      };
    },
  },
  "savings-goal": {
    fields: [
      { key: "goal", label: "Target Amount ($)", defaultValue: 10000 },
      { key: "current", label: "Saved So Far ($)", defaultValue: 1500 },
      { key: "months", label: "Months Until Goal", defaultValue: 18 },
    ],
    compute: (v) => {
      const rem = Math.max(0, v.goal - v.current);
      const perMonth = rem / Math.max(1, v.months);
      return {
        primaryLabel: "Required Monthly Savings",
        primary: `$${perMonth.toFixed(2)} / mo`,
        metrics: [
          { label: "Remaining Needed", value: `$${rem.toLocaleString()}` },
          { label: "Per Week", value: `$${(perMonth / 4.33).toFixed(2)}` },
        ],
      };
    },
  },
  roi: {
    fields: [
      { key: "cost", label: "Initial Investment ($)", defaultValue: 1000 },
      { key: "returned", label: "Final Value ($)", defaultValue: 1450 },
    ],
    compute: (v) => {
      const gain = v.returned - v.cost;
      const roi = (gain / (v.cost || 1)) * 100;
      return {
        primaryLabel: "Return on Investment (ROI)",
        primary: `${roi >= 0 ? "+" : ""}${roi.toFixed(2)}%`,
        metrics: [
          { label: "Net Profit / Loss", value: `$${gain.toFixed(2)}` },
          { label: "Return Multiple", value: `${(v.returned / (v.cost || 1)).toFixed(2)}×` },
        ],
      };
    },
  },
  margin: {
    fields: [
      { key: "cost", label: "Unit Cost ($)", defaultValue: 30 },
      { key: "price", label: "Selling Price ($)", defaultValue: 75 },
    ],
    compute: (v) => {
      const profit = v.price - v.cost;
      return {
        primaryLabel: "Gross Profit Margin",
        primary: `${((profit / (v.price || 1)) * 100).toFixed(2)}%`,
        metrics: [
          { label: "Gross Profit", value: `$${profit.toFixed(2)}` },
          { label: "Markup %", value: `${((profit / (v.cost || 1)) * 100).toFixed(2)}%` },
        ],
      };
    },
  },
  markup: {
    fields: [
      { key: "cost", label: "Unit Cost ($)", defaultValue: 25 },
      { key: "markup", label: "Desired Markup (%)", defaultValue: 60 },
    ],
    compute: (v) => {
      const price = v.cost * (1 + v.markup / 100);
      return {
        primaryLabel: "Target Selling Price",
        primary: `$${price.toFixed(2)}`,
        metrics: [
          { label: "Gross Profit", value: `$${(price - v.cost).toFixed(2)}` },
          { label: "Resulting Margin", value: `${(((price - v.cost) / (price || 1)) * 100).toFixed(2)}%` },
        ],
      };
    },
  },
  "break-even": {
    fields: [
      { key: "fixed", label: "Monthly Fixed Costs ($)", defaultValue: 4000 },
      { key: "price", label: "Price per Unit ($)", defaultValue: 49 },
      { key: "varCost", label: "Variable Cost / Unit ($)", defaultValue: 14 },
    ],
    compute: (v) => {
      const contrib = Math.max(0.01, v.price - v.varCost);
      const units = Math.ceil(v.fixed / contrib);
      return {
        primaryLabel: "Break-Even Units",
        primary: `${units.toLocaleString()} units`,
        metrics: [
          { label: "Break-Even Revenue", value: `$${(units * v.price).toLocaleString()}` },
          { label: "Contribution Margin / Unit", value: `$${contrib.toFixed(2)}` },
        ],
      };
    },
  },
  "freelance-rate": {
    fields: [
      { key: "income", label: "Target Net Annual Income ($)", defaultValue: 75000 },
      { key: "expenses", label: "Annual Overhead & Tax %", defaultValue: 30 },
      { key: "hours", label: "Billable Hours / Week", defaultValue: 25 },
      { key: "weeks", label: "Working Weeks / Year", defaultValue: 46 },
    ],
    compute: (v) => {
      const gross = v.income / Math.max(0.1, 1 - v.expenses / 100);
      const billable = Math.max(1, v.hours * v.weeks);
      const hourly = gross / billable;
      return {
        primaryLabel: "Recommended Hourly Rate",
        primary: `$${hourly.toFixed(2)} / hr`,
        metrics: [
          { label: "Day Rate (8h)", value: `$${(hourly * 8).toFixed(0)}` },
          { label: "Required Gross Revenue", value: `$${Math.round(gross).toLocaleString()}` },
        ],
      };
    },
  },
  "salary-hourly": {
    fields: [
      { key: "salary", label: "Annual Salary ($)", defaultValue: 85000 },
      { key: "hours", label: "Hours / Week", defaultValue: 40 },
    ],
    compute: (v) => {
      const hr = v.salary / ((v.hours || 40) * 52);
      return {
        primaryLabel: "Hourly Equivalent",
        primary: `$${hr.toFixed(2)} / hr`,
        metrics: [
          { label: "Monthly Gross", value: `$${(v.salary / 12).toFixed(2)}` },
          { label: "Biweekly Gross", value: `$${(v.salary / 26).toFixed(2)}` },
          { label: "Daily (8h)", value: `$${(hr * 8).toFixed(2)}` },
        ],
      };
    },
  },
  "hourly-salary": {
    fields: [
      { key: "rate", label: "Hourly Rate ($)", defaultValue: 32 },
      { key: "hours", label: "Hours / Week", defaultValue: 40 },
      { key: "weeks", label: "Weeks / Year", defaultValue: 52 },
    ],
    compute: (v) => {
      const annual = v.rate * v.hours * v.weeks;
      return {
        primaryLabel: "Annual Gross Income",
        primary: `$${annual.toLocaleString(undefined, { maximumFractionDigits: 2 })}`,
        metrics: [
          { label: "Monthly", value: `$${(annual / 12).toFixed(2)}` },
          { label: "Weekly", value: `$${(v.rate * v.hours).toFixed(2)}` },
        ],
      };
    },
  },
  "payment-fee": {
    fields: [{ key: "amount", label: "Charge Amount ($)", defaultValue: 100 }],
    compute: (v, cfg) => {
      const pct = Number(cfg?.pct ?? 2.9) / 100;
      const fixed = Number(cfg?.fixed ?? 0.3);
      const fee = v.amount * pct + fixed;
      const grossUp = (v.amount + fixed) / (1 - pct);
      return {
        primaryLabel: "You Receive (Net)",
        primary: `$${(v.amount - fee).toFixed(2)}`,
        metrics: [
          { label: "Processing Fee", value: `$${fee.toFixed(2)}` },
          { label: `To Net $${v.amount.toFixed(2)} → Ask For`, value: `$${grossUp.toFixed(2)}` },
        ],
      };
    },
  },
  inflation: {
    fields: [
      { key: "amount", label: "Current Amount ($)", defaultValue: 1000 },
      { key: "rate", label: "Annual Inflation (%)", defaultValue: 3.2, step: 0.1 },
      { key: "years", label: "Years", defaultValue: 10 },
    ],
    compute: (v) => {
      const future = v.amount * Math.pow(1 + v.rate / 100, v.years);
      const real = v.amount / Math.pow(1 + v.rate / 100, v.years);
      return {
        primaryLabel: `Equivalent Cost in ${v.years} Years`,
        primary: `$${future.toFixed(2)}`,
        metrics: [
          { label: "Purchasing Power Today", value: `$${real.toFixed(2)}` },
          { label: "Cumulative Inflation", value: `${((future / (v.amount || 1) - 1) * 100).toFixed(1)}%` },
        ],
      };
    },
  },
  subscription: {
    fields: [{ key: "mo", label: "Monthly Price ($)", defaultValue: 19.99 }],
    compute: (v) => ({
      primaryLabel: "Annual Cost",
      primary: `$${(v.mo * 12).toFixed(2)} / yr`,
      metrics: [
        { label: "3-Year Cost", value: `$${(v.mo * 36).toFixed(2)}` },
        { label: "5-Year Cost", value: `$${(v.mo * 60).toFixed(2)}` },
      ],
    }),
  },
  runway: {
    fields: [
      { key: "cash", label: "Cash in Bank ($)", defaultValue: 180000 },
      { key: "rev", label: "Monthly Revenue ($)", defaultValue: 8000 },
      { key: "spend", label: "Monthly Expenses ($)", defaultValue: 23000 },
    ],
    compute: (v) => {
      const netBurn = v.spend - v.rev;
      return {
        primaryLabel: "Estimated Runway",
        primary: netBurn <= 0 ? "Profitable (∞)" : `${(v.cash / netBurn).toFixed(1)} months`,
        metrics: [
          { label: "Monthly Net Burn", value: `$${netBurn.toLocaleString()}` },
          { label: "Annualized Burn", value: `$${(netBurn * 12).toLocaleString()}` },
        ],
      };
    },
  },
  "saas-metrics": {
    fields: [
      { key: "customers", label: "Paying Customers", defaultValue: 120 },
      { key: "arpu", label: "Monthly Price / ARPU ($)", defaultValue: 29 },
      { key: "churn", label: "Monthly Churn (%)", defaultValue: 3.5, step: 0.1 },
    ],
    compute: (v) => {
      const mrr = v.customers * v.arpu;
      const ltv = v.churn > 0 ? v.arpu / (v.churn / 100) : Infinity;
      return {
        primaryLabel: "Monthly Recurring Revenue (MRR)",
        primary: `$${mrr.toLocaleString()}`,
        metrics: [
          { label: "ARR", value: `$${(mrr * 12).toLocaleString()}` },
          { label: "Customer LTV", value: Number.isFinite(ltv) ? `$${ltv.toFixed(0)}` : "∞" },
          { label: "Avg Customer Lifespan", value: v.churn > 0 ? `${(100 / v.churn).toFixed(1)} mo` : "∞" },
        ],
      };
    },
  },
  "meeting-cost": {
    fields: [
      { key: "people", label: "Attendees", defaultValue: 6 },
      { key: "rate", label: "Avg Hourly Rate ($)", defaultValue: 65 },
      { key: "mins", label: "Duration (Minutes)", defaultValue: 60 },
    ],
    compute: (v) => {
      const cost = v.people * v.rate * (v.mins / 60);
      return {
        primaryLabel: "Single Meeting Cost",
        primary: `$${cost.toFixed(2)}`,
        metrics: [
          { label: "If Weekly (50x/yr)", value: `$${(cost * 50).toLocaleString()}` },
          { label: "Person-Hours Used", value: `${((v.people * v.mins) / 60).toFixed(1)} hrs` },
        ],
      };
    },
  },
  // Student & Design Calcs
  "pct-to-gpa": {
    fields: [{ key: "pct", label: "Percentage Score (0–100)", defaultValue: 91 }],
    compute: (v) => {
      const p = Math.min(100, Math.max(0, v.pct));
      const gpa4 = p >= 93 ? 4.0 : p >= 90 ? 3.7 : p >= 87 ? 3.3 : p >= 83 ? 3.0 : p >= 80 ? 2.7 : p >= 77 ? 2.3 : p >= 73 ? 2.0 : p >= 70 ? 1.7 : p >= 67 ? 1.3 : p >= 65 ? 1.0 : 0.0;
      const letter = p >= 93 ? "A" : p >= 90 ? "A-" : p >= 87 ? "B+" : p >= 83 ? "B" : p >= 80 ? "B-" : p >= 77 ? "C+" : p >= 73 ? "C" : p >= 70 ? "C-" : p >= 65 ? "D" : "F";
      return {
        primaryLabel: "4.0 Scale GPA",
        primary: `${gpa4.toFixed(2)} (${letter})`,
        metrics: [
          { label: "Linear 4.0 Estimate", value: Math.max(0, ((p - 55) / 10)).toFixed(2) },
          { label: "5.0 Scale Equivalent", value: ((gpa4 / 4) * 5).toFixed(2) },
        ],
      };
    },
  },
  "credit-hours": {
    fields: [
      { key: "credits", label: "Enrolled Credits", defaultValue: 15 },
      { key: "ratio", label: "Study Hours per Credit (2–3 recommended)", defaultValue: 2.5, step: 0.5 },
    ],
    compute: (v) => ({
      primaryLabel: "Total Weekly Academic Time",
      primary: `${(v.credits * (1 + v.ratio)).toFixed(1)} hrs / wk`,
      metrics: [
        { label: "In-Class Lecture Hours", value: `${v.credits} hrs/wk` },
        { label: "Outside Study Hours", value: `${(v.credits * v.ratio).toFixed(1)} hrs/wk` },
      ],
    }),
  },
  "grade-curve": {
    fields: [
      { key: "score", label: "Your Raw Score (%)", defaultValue: 72 },
      { key: "highest", label: "Highest Score in Class (%)", defaultValue: 91 },
    ],
    compute: (v) => ({
      primaryLabel: "Square-Root Curve (10 × √score)",
      primary: `${(10 * Math.sqrt(Math.max(0, v.score))).toFixed(1)}%`,
      metrics: [
        { label: "Flat Curve (100 - highest)", value: `${Math.min(100, v.score + (100 - v.highest)).toFixed(1)}%` },
        { label: "Linear Scale (score / highest)", value: `${Math.min(100, (v.score / (v.highest || 1)) * 100).toFixed(1)}%` },
      ],
    }),
  },
  attendance: {
    fields: [
      { key: "total", label: "Total Classes So Far", defaultValue: 24 },
      { key: "attended", label: "Classes Attended", defaultValue: 20 },
      { key: "target", label: "Required Attendance (%)", defaultValue: 75 },
    ],
    compute: (v) => {
      const pct = (v.attended / (v.total || 1)) * 100;
      const canMiss = Math.floor(v.attended / (v.target / 100) - v.total);
      const mustAttend = Math.max(
        0,
        Math.ceil((v.target / 100 * v.total - v.attended) / (1 - v.target / 100))
      );
      return {
        primaryLabel: "Current Attendance",
        primary: `${pct.toFixed(1)}%`,
        metrics: [
          { label: "Status", value: pct >= v.target ? "Above requirement" : "Below requirement" },
          {
            label: pct >= v.target ? "Safe Classes You Can Skip" : "Consecutive Classes Needed",
            value: String(pct >= v.target ? Math.max(0, canMiss) : mustAttend),
          },
        ],
      };
    },
  },
  "target-gpa": {
    fields: [
      { key: "curGpa", label: "Current Cumulative GPA", defaultValue: 3.35, step: 0.01 },
      { key: "curCr", label: "Completed Credits", defaultValue: 45 },
      { key: "nextCr", label: "Upcoming Semester Credits", defaultValue: 15 },
      { key: "target", label: "Target Cumulative GPA", defaultValue: 3.5, step: 0.01 },
    ],
    compute: (v) => {
      const needed = (v.target * (v.curCr + v.nextCr) - v.curGpa * v.curCr) / (v.nextCr || 1);
      return {
        primaryLabel: "Required Next-Semester GPA",
        primary: needed > 4 ? `${needed.toFixed(2)} (Above 4.0)` : needed.toFixed(2),
        metrics: [
          { label: "Total Credits After Term", value: String(v.curCr + v.nextCr) },
          { label: "Feasible on 4.0 Scale?", value: needed <= 4.0 ? "Yes" : "Needs 2+ semesters" },
        ],
      };
    },
  },
  "essay-pages": {
    fields: [
      { key: "words", label: "Word Count", defaultValue: 1500 },
      { key: "wpp", label: "Words / Page (250 double, 500 single)", defaultValue: 250 },
    ],
    compute: (v) => ({
      primaryLabel: "Estimated Pages",
      primary: `${(v.words / (v.wpp || 250)).toFixed(1)} pages`,
      metrics: [
        { label: "Double-Spaced (12pt Times)", value: `${(v.words / 250).toFixed(1)} pages` },
        { label: "Single-Spaced", value: `${(v.words / 500).toFixed(1)} pages` },
        { label: "Approx Reading Time", value: `${Math.ceil(v.words / 230)} min` },
      ],
    }),
  },
  "reading-pace": {
    fields: [
      { key: "pages", label: "Total Pages to Read", defaultValue: 180 },
      { key: "days", label: "Days Until Exam", defaultValue: 9 },
      { key: "minPerPage", label: "Minutes per Page", defaultValue: 2.5, step: 0.5 },
    ],
    compute: (v) => {
      const perDay = v.pages / Math.max(1, v.days);
      return {
        primaryLabel: "Daily Reading Target",
        primary: `${Math.ceil(perDay)} pages / day`,
        metrics: [
          { label: "Daily Time Needed", value: `${Math.round(perDay * v.minPerPage)} min/day` },
          { label: "Total Study Hours", value: `${((v.pages * v.minPerPage) / 60).toFixed(1)} hrs` },
        ],
      };
    },
  },
  kinematics: {
    fields: [
      { key: "v0", label: "Initial Velocity v₀ (m/s)", defaultValue: 0 },
      { key: "a", label: "Acceleration a (m/s²)", defaultValue: 9.81, step: 0.01 },
      { key: "t", label: "Time t (seconds)", defaultValue: 3 },
    ],
    compute: (v) => {
      const vf = v.v0 + v.a * v.t;
      const d = v.v0 * v.t + 0.5 * v.a * v.t * v.t;
      return {
        primaryLabel: "Displacement (Δx)",
        primary: `${d.toFixed(3)} m`,
        metrics: [
          { label: "Final Velocity (v)", value: `${vf.toFixed(3)} m/s` },
          { label: "Average Velocity", value: `${((v.v0 + vf) / 2).toFixed(3)} m/s` },
        ],
      };
    },
  },
  "px-rem": {
    fields: [
      { key: "px", label: "Pixels (px)", defaultValue: 16 },
      { key: "base", label: "Root Base (px)", defaultValue: 16 },
    ],
    compute: (v) => ({
      primaryLabel: "REM Value",
      primary: `${(v.px / (v.base || 16)).toFixed(4)}rem`,
      metrics: [{ label: "Points (pt)", value: `${(v.px * 0.75).toFixed(2)}pt` }],
    }),
  },
  "rem-px": {
    fields: [
      { key: "rem", label: "REM Value", defaultValue: 1.5, step: 0.125 },
      { key: "base", label: "Root Base (px)", defaultValue: 16 },
    ],
    compute: (v) => ({
      primaryLabel: "Pixel Value",
      primary: `${(v.rem * v.base).toFixed(2)}px`,
      metrics: [{ label: "Points (pt)", value: `${(v.rem * v.base * 0.75).toFixed(2)}pt` }],
    }),
  },
  "aspect-ratio": {
    fields: [
      { key: "w", label: "Width (px)", defaultValue: 1920 },
      { key: "h", label: "Height (px)", defaultValue: 1080 },
      { key: "newW", label: "Target Width (px)", defaultValue: 1280 },
    ],
    compute: (v) => {
      const g = gcd(v.w, v.h);
      const newH = Math.round((v.newW * v.h) / (v.w || 1));
      return {
        primaryLabel: "Aspect Ratio",
        primary: `${Math.round(v.w / g)} : ${Math.round(v.h / g)}`,
        metrics: [
          { label: `Height for ${v.newW}px wide`, value: `${newH} px` },
          { label: "Megapixels", value: `${((v.w * v.h) / 1e6).toFixed(2)} MP` },
        ],
      };
    },
  },
  "golden-ratio": {
    fields: [{ key: "total", label: "Total Width / Base Size (px)", defaultValue: 1200 }],
    compute: (v) => {
      const phi = 1.6180339887;
      const major = v.total / phi;
      const minor = v.total - major;
      return {
        primaryLabel: "Major / Minor Split",
        primary: `${major.toFixed(1)}px / ${minor.toFixed(1)}px`,
        metrics: [
          { label: "Larger Segment (a)", value: `${major.toFixed(2)} px` },
          { label: "Smaller Segment (b)", value: `${minor.toFixed(2)} px` },
          { label: "Next Step Up (× φ)", value: `${(v.total * phi).toFixed(2)} px` },
        ],
      };
    },
  },
  "dpi-print": {
    fields: [
      { key: "w", label: "Image Width (px)", defaultValue: 3000 },
      { key: "h", label: "Image Height (px)", defaultValue: 2000 },
      { key: "dpi", label: "Print DPI (300 = photo quality)", defaultValue: 300 },
    ],
    compute: (v) => {
      const dpi = Math.max(1, v.dpi);
      return {
        primaryLabel: `Max Crisp Print Size (${dpi} DPI)`,
        primary: `${(v.w / dpi).toFixed(2)}" × ${(v.h / dpi).toFixed(2)}"`,
        metrics: [
          { label: "Centimeters", value: `${((v.w / dpi) * 2.54).toFixed(1)} × ${((v.h / dpi) * 2.54).toFixed(1)} cm` },
          { label: "Total Pixels", value: `${((v.w * v.h) / 1e6).toFixed(2)} MP` },
        ],
      };
    },
  },
};

export function CalcEngine({ tool }: { tool: ToolDefinition }) {
  const { notify } = useMellokit();

  if (tool.mode === "expr-eval") {
    const [expr, setExpr] = useState("sqrt(144) + (25 * 4) / 2");
    const result = safeMathEval(expr);
    return (
      <div className={styles.pane}>
        <label className="mk-label">Math Expression (supports + - * / ^ pi e sin cos tan sqrt log log2 log10)</label>
        <input
          className="mk-input"
          style={{ fontFamily: "var(--font-mono)", fontSize: 15, height: 42 }}
          value={expr}
          onChange={(e) => setExpr(e.target.value)}
        />
        <div className={styles.resultHero}>
          <div className={styles.resultSub}>Result</div>
          <div className={styles.resultBig}>
            {Number.isFinite(result) ? Number(result.toFixed(10)).toString() : "Invalid expression"}
          </div>
        </div>
      </div>
    );
  }

  const schema = SCHEMAS[tool.mode] || SCHEMAS.percentage;
  const [values, setValues] = useState<Record<string, number>>(() =>
    Object.fromEntries(schema.fields.map((f) => [f.key, f.defaultValue]))
  );

  const out = schema.compute(values, tool.config);

  return (
    <div className={styles.splitLayout}>
      <div className={styles.pane}>
        <div className="mk-section-title">Inputs</div>
        <div className={styles.fieldRow}>
          {schema.fields.map((f) => (
            <div key={f.key}>
              <label className="mk-label">{f.label}</label>
              <input
                type="number"
                step={f.step ?? "any"}
                className="mk-input"
                value={values[f.key] ?? f.defaultValue}
                onChange={(e) =>
                  setValues((prev) => ({
                    ...prev,
                    [f.key]: parseFloat(e.target.value) || 0,
                  }))
                }
              />
            </div>
          ))}
        </div>
      </div>

      <aside className={styles.inspector}>
        <div className={styles.resultHero}>
          <div className={styles.resultSub}>{out.primaryLabel}</div>
          <div className={styles.resultBig} style={{ fontSize: 24, marginTop: 4 }}>
            {out.primary}
          </div>
          <button
            type="button"
            className="mk-btn mk-btn--sm"
            style={{ marginTop: 12 }}
            onClick={async () => {
              await navigator.clipboard.writeText(out.primary);
              notify("Copied result");
            }}
          >
            <Copy size={12} /> Copy Result
          </button>
        </div>

        <div className="mk-section-title">Breakdown</div>
        <div className={styles.fieldStack}>
          {out.metrics.map((m) => (
            <div key={m.label} className={styles.listCard}>
              <span style={{ fontSize: 12, color: "var(--fg-secondary)" }}>{m.label}</span>
              <span style={{ fontFamily: "var(--font-mono)", fontSize: 13, fontWeight: 600 }}>
                {m.value}
              </span>
            </div>
          ))}
        </div>
      </aside>
    </div>
  );
}
