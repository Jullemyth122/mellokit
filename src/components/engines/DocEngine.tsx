"use client";

import React, { useState } from "react";
import { Plus, Printer, Trash2 } from "lucide-react";
import type { ToolDefinition } from "@/types/tool";
import styles from "./EngineWorkspace.module.scss";

export function DocEngine({ tool }: { tool: ToolDefinition }) {
  // Student Resume / Cover Letter / Lab Report
  if (tool.mode === "resume" || tool.mode === "cover-letter" || tool.mode === "lab-report") {
    const [fullName, setFullName] = useState("Alex Chen");
    const [contact, setContact] = useState("alex.chen@university.edu · github.com/alexchen · San Francisco, CA");
    const [section1Title, setSection1Title] = useState(
      tool.mode === "resume" ? "Education" : tool.mode === "lab-report" ? "Abstract & Hypothesis" : "Dear Hiring Manager,"
    );
    const [section1Body, setSection1Body] = useState(
      tool.mode === "resume"
        ? "B.S. in Computer Science — State University (Expected May 2027) | GPA: 3.88 / 4.00\nRelevant Coursework: Data Structures, Operating Systems, Databases, Web Engineering"
        : tool.mode === "lab-report"
        ? "This experiment investigates the relationship between pendulum length and oscillation period under small-angle approximation."
        : "I am writing to apply for the Software Engineering Intern position. As a CS junior building local-first web applications, I love shipping fast, reliable tools."
    );
    const [section2Title, setSection2Title] = useState(
      tool.mode === "resume" ? "Projects & Experience" : tool.mode === "lab-report" ? "Methods & Results" : "Relevant Experience"
    );
    const [section2Body, setSection2Body] = useState(
      tool.mode === "resume"
        ? "• Built Mellokit, a 548-tool privacy-first browser utility platform with Next.js, TypeScript, and SCSS.\n• Reduced client image processing payloads by 62% using Canvas & WebP pipelines."
        : tool.mode === "lab-report"
        ? "Measured 5 trial lengths (0.2m – 1.0m) with ±0.01s precision. Calculated g = 9.79 m/s² (0.2% error)."
        : "At campus robotics lab, I automated telemetry dashboards and cut build times by 40%."
    );
    const [section3Title, setSection3Title] = useState(
      tool.mode === "resume" ? "Technical Skills" : tool.mode === "lab-report" ? "Conclusion" : "Closing"
    );
    const [section3Body, setSection3Body] = useState(
      tool.mode === "resume"
        ? "Languages: TypeScript, Python, SQL, C++ · Tools: Next.js, React, SCSS, Git, PostgreSQL, Linux"
        : tool.mode === "lab-report"
        ? "Experimental results closely confirmed T = 2π√(L/g) within expected measurement uncertainty."
        : "Thank you for your time and consideration.\n\nSincerely,\nAlex Chen"
    );

    return (
      <div className={styles.twoCol}>
        <div className={`${styles.fieldStack} no-print`}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span className="mk-section-title">Document Content</span>
            <button type="button" className="mk-btn mk-btn--primary mk-btn--sm" onClick={() => window.print()}>
              <Printer size={13} /> Print / Save PDF
            </button>
          </div>
          <div><label className="mk-label">{tool.mode === "lab-report" ? "Report Title" : "Full Name"}</label><input className="mk-input" value={fullName} onChange={(e) => setFullName(e.target.value)} /></div>
          <div><label className="mk-label">{tool.mode === "lab-report" ? "Author · Course · Date" : "Contact Line"}</label><input className="mk-input" value={contact} onChange={(e) => setContact(e.target.value)} /></div>
          <div><label className="mk-label">Section 1 Heading</label><input className="mk-input" value={section1Title} onChange={(e) => setSection1Title(e.target.value)} /></div>
          <textarea className="mk-textarea" style={{ minHeight: 90 }} value={section1Body} onChange={(e) => setSection1Body(e.target.value)} />
          <div><label className="mk-label">Section 2 Heading</label><input className="mk-input" value={section2Title} onChange={(e) => setSection2Title(e.target.value)} /></div>
          <textarea className="mk-textarea" style={{ minHeight: 100 }} value={section2Body} onChange={(e) => setSection2Body(e.target.value)} />
          <div><label className="mk-label">Section 3 Heading</label><input className="mk-input" value={section3Title} onChange={(e) => setSection3Title(e.target.value)} /></div>
          <textarea className="mk-textarea" style={{ minHeight: 80 }} value={section3Body} onChange={(e) => setSection3Body(e.target.value)} />
        </div>

        <div className={styles.paperSheet}>
          <h2 style={{ fontSize: 24, fontWeight: 700, letterSpacing: "-0.02em" }}>{fullName}</h2>
          <div style={{ fontSize: 12, color: "#52525b", marginBottom: 20, paddingBottom: 12, borderBottom: "1.5px solid #18181b" }}>{contact}</div>
          {[
            [section1Title, section1Body],
            [section2Title, section2Body],
            [section3Title, section3Body],
          ].map(([h, b]) => (
            <section key={h} style={{ marginBottom: 18 }}>
              <h3 style={{ fontSize: 12, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em", color: "#18181b", marginBottom: 6 }}>{h}</h3>
              <p style={{ fontSize: 13, lineHeight: 1.65, whiteSpace: "pre-wrap", color: "#27272a" }}>{b}</p>
            </section>
          ))}
        </div>
      </div>
    );
  }

  // Business 3-Pane Invoice / Receipt / Quote / PO / Expense Builder (clean, zero clipping!)
  const docLabel =
    tool.mode === "receipt" ? "RECEIPT" : tool.mode === "quote" ? "QUOTE" : tool.mode === "proforma" ? "PROFORMA INVOICE" : tool.mode === "po" ? "PURCHASE ORDER" : tool.mode === "expense" ? "EXPENSE REPORT" : "INVOICE";

  const [docNo, setDocNo] = useState("INV-2026-001");
  const [fromName, setFromName] = useState("Mellokit Studio");
  const [fromAddr, setFromAddr] = useState("hello@mellokit.com\nSan Francisco, CA");
  const [toName, setToName] = useState("Client Company Inc.");
  const [toAddr, setToAddr] = useState("500 Market St\nSan Francisco, CA");
  const [taxRate, setTaxRate] = useState(8.5);
  const [currency, setCurrency] = useState("$");
  const [items, setItems] = useState([
    { desc: "Web Design & Frontend Architecture", qty: 1, price: 2400 },
    { desc: "Brand System & Icon Assets", qty: 1, price: 900 },
    { desc: "Monthly Maintenance Retainer", qty: 3, price: 250 },
  ]);

  const subtotal = items.reduce((s, it) => s + it.qty * it.price, 0);
  const tax = subtotal * (taxRate / 100);
  const total = subtotal + tax;

  return (
    <div className={styles.threePane}>
      <div className={`${styles.pane} ${styles.paneBorderRight} no-print`}>
        <div className="mk-section-title">Line Items</div>
        <div className={styles.fieldStack}>
          {items.map((it, idx) => (
            <div key={idx} className={styles.panelCard} style={{ padding: 10 }}>
              <input
                className="mk-input"
                value={it.desc}
                placeholder="Description"
                onChange={(e) => setItems((p) => p.map((x, i) => (i === idx ? { ...x, desc: e.target.value } : x)))}
              />
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 32px", gap: 6 }}>
                <input
                  type="number"
                  className="mk-input"
                  value={it.qty}
                  placeholder="Qty"
                  onChange={(e) => setItems((p) => p.map((x, i) => (i === idx ? { ...x, qty: Number(e.target.value) || 0 } : x)))}
                />
                <input
                  type="number"
                  className="mk-input"
                  value={it.price}
                  placeholder="Unit $"
                  onChange={(e) => setItems((p) => p.map((x, i) => (i === idx ? { ...x, price: Number(e.target.value) || 0 } : x)))}
                />
                <button type="button" className="mk-btn mk-btn--ghost mk-btn--icon" onClick={() => setItems((p) => p.filter((_, i) => i !== idx))}>
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          ))}
        </div>
        <button type="button" className="mk-btn" onClick={() => setItems((p) => [...p, { desc: "New Item", qty: 1, price: 100 }])}>
          <Plus size={13} /> Add Line Item
        </button>
      </div>

      <div className={styles.pane} style={{ background: "var(--bg-subtle)" }}>
        <div className={styles.paperSheet}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16, marginBottom: 24 }}>
            <div>
              <div style={{ fontSize: 22, fontWeight: 700, letterSpacing: "-0.02em" }}>{docLabel}</div>
              <div style={{ fontSize: 12, color: "#71717a", fontFamily: "var(--font-mono)" }}>{docNo}</div>
            </div>
            <div style={{ textAlign: "right", fontSize: 12.5, lineHeight: 1.5 }}>
              <strong>{fromName}</strong>
              <div style={{ color: "#52525b", whiteSpace: "pre-wrap" }}>{fromAddr}</div>
            </div>
          </div>

          <div style={{ marginBottom: 22, paddingBottom: 14, borderBottom: "1px solid #e4e4e7", fontSize: 12.5 }}>
            <div style={{ fontSize: 10.5, fontWeight: 600, textTransform: "uppercase", color: "#71717a", marginBottom: 3 }}>Bill To</div>
            <strong>{toName}</strong>
            <div style={{ color: "#52525b", whiteSpace: "pre-wrap" }}>{toAddr}</div>
          </div>

          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5, marginBottom: 20 }}>
            <thead>
              <tr style={{ borderBottom: "1.5px solid #18181b" }}>
                <th style={{ textAlign: "left", padding: "8px 4px" }}>Description</th>
                <th style={{ textAlign: "right", padding: "8px 4px" }}>Qty</th>
                <th style={{ textAlign: "right", padding: "8px 4px" }}>Rate</th>
                <th style={{ textAlign: "right", padding: "8px 4px" }}>Amount</th>
              </tr>
            </thead>
            <tbody>
              {items.map((it, i) => (
                <tr key={i} style={{ borderBottom: "1px solid #e4e4e7" }}>
                  <td style={{ padding: "9px 4px" }}>{it.desc}</td>
                  <td style={{ textAlign: "right", padding: "9px 4px" }}>{it.qty}</td>
                  <td style={{ textAlign: "right", padding: "9px 4px" }}>{currency}{it.price.toLocaleString(undefined, { minimumFractionDigits: 2 })}</td>
                  <td style={{ textAlign: "right", padding: "9px 4px", fontWeight: 600 }}>{currency}{(it.qty * it.price).toLocaleString(undefined, { minimumFractionDigits: 2 })}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div style={{ marginLeft: "auto", maxWidth: 240, display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span style={{ color: "#52525b" }}>Subtotal</span>
              <span>{currency}{subtotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span style={{ color: "#52525b" }}>Tax ({taxRate}%)</span>
              <span>{currency}{tax.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", paddingTop: 8, borderTop: "1.5px solid #18181b", fontSize: 15, fontWeight: 700 }}>
              <span>Total</span>
              <span>{currency}{total.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
            </div>
          </div>
        </div>
      </div>

      <aside className={`${styles.inspector} no-print`}>
        <button type="button" className="mk-btn mk-btn--primary" onClick={() => window.print()}>
          <Printer size={14} /> Print / Save PDF
        </button>
        <div className={styles.divider} />
        <div><label className="mk-label">Document Number</label><input className="mk-input" value={docNo} onChange={(e) => setDocNo(e.target.value)} /></div>
        <div className={styles.fieldRow}>
          <div><label className="mk-label">Currency</label><select className="mk-select" value={currency} onChange={(e) => setCurrency(e.target.value)}><option value="$">$ USD</option><option value="€">€ EUR</option><option value="£">£ GBP</option><option value="₱">₱ PHP</option></select></div>
          <div><label className="mk-label">Tax (%)</label><input type="number" step="0.1" className="mk-input" value={taxRate} onChange={(e) => setTaxRate(Number(e.target.value) || 0)} /></div>
        </div>
        <div><label className="mk-label">From Name</label><input className="mk-input" value={fromName} onChange={(e) => setFromName(e.target.value)} /></div>
        <div><label className="mk-label">From Address</label><textarea className="mk-textarea" style={{ minHeight: 64 }} value={fromAddr} onChange={(e) => setFromAddr(e.target.value)} /></div>
        <div><label className="mk-label">Bill To Name</label><input className="mk-input" value={toName} onChange={(e) => setToName(e.target.value)} /></div>
        <div><label className="mk-label">Bill To Address</label><textarea className="mk-textarea" style={{ minHeight: 64 }} value={toAddr} onChange={(e) => setToAddr(e.target.value)} /></div>
      </aside>
    </div>
  );
}
