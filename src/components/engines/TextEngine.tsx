"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Copy, Download, RefreshCw, Trash2 } from "lucide-react";
import type { ToolDefinition } from "@/types/tool";
import { useMellokit } from "@/context/MellokitContext";
import { downloadText } from "@/lib/storage";
import styles from "./EngineWorkspace.module.scss";

const STOP_WORDS = new Set([
  "the","and","for","that","this","with","you","are","from","have","not","but",
  "was","were","your","will","can","all","has","been","one","our","out","into",
  "more","their","about","which","when","what","there","they","them","than",
]);

const MORSE: Record<string, string> = {
  A: ".-", B: "-...", C: "-.-.", D: "-..", E: ".", F: "..-.", G: "--.", H: "....",
  I: "..", J: ".---", K: "-.-", L: ".-..", M: "--", N: "-.", O: "---", P: ".--.",
  Q: "--.-", R: ".-.", S: "...", T: "-", U: "..-", V: "...-", W: ".--", X: "-..-",
  Y: "-.--", Z: "--..", "0": "-----", "1": ".----", "2": "..---", "3": "...--",
  "4": "....-", "5": ".....", "6": "-....", "7": "--...", "8": "---..", "9": "----.",
  " ": "/",
};

const NATO: Record<string, string> = {
  A: "Alfa", B: "Bravo", C: "Charlie", D: "Delta", E: "Echo", F: "Foxtrot",
  G: "Golf", H: "Hotel", I: "India", J: "Juliett", K: "Kilo", L: "Lima",
  M: "Mike", N: "November", O: "Oscar", P: "Papa", Q: "Quebec", R: "Romeo",
  S: "Sierra", T: "Tango", U: "Uniform", V: "Victor", W: "Whiskey", X: "X-ray",
  Y: "Yankee", Z: "Zulu",
};

const LOREM_PARAS = [
  "Mellokit runs every utility directly inside your browser using local memory and Web APIs so sensitive files never touch a remote server.",
  "Design teams, students, and engineers rely on clean, fast interfaces that remove friction from daily document, image, and data workflows.",
  "Consistent typography, hairline borders, and predictable keyboard shortcuts keep complex toolsets calm and approachable across long sessions.",
  "Local-first software pairs instant responsiveness with verifiable privacy, letting you work offline on airplanes, campuses, or secure networks.",
  "Modular engines make hundreds of focused tools feel unified, letting outputs flow seamlessly from one step to the next without repetitive downloads.",
];

function toWords(str: string): string[] {
  return str
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_\-./]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function runTransform(input: string, op: string): string {
  switch (op) {
    case "upper":
      return input.toUpperCase();
    case "lower":
      return input.toLowerCase();
    case "title": {
      const minor = new Set(["a","an","the","and","but","or","for","nor","on","at","to","from","by","of","in"]);
      return input.replace(/\w\S*/g, (w, idx) => {
        const lower = w.toLowerCase();
        if (idx > 0 && minor.has(lower)) return lower;
        return lower.charAt(0).toUpperCase() + lower.slice(1);
      });
    }
    case "sentence":
      return input
        .toLowerCase()
        .replace(/(^\s*\w|[.!?]\s+\w)/g, (c) => c.toUpperCase());
    case "camel":
      return input
        .split("\n")
        .map((line) => {
          const ws = toWords(line);
          return ws
            .map((w, i) =>
              i === 0
                ? w.toLowerCase()
                : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()
            )
            .join("");
        })
        .join("\n");
    case "pascal":
      return input
        .split("\n")
        .map((line) =>
          toWords(line)
            .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
            .join("")
        )
        .join("\n");
    case "snake":
      return input
        .split("\n")
        .map((line) => toWords(line).map((w) => w.toLowerCase()).join("_"))
        .join("\n");
    case "kebab":
      return input
        .split("\n")
        .map((line) => toWords(line).map((w) => w.toLowerCase()).join("-"))
        .join("\n");
    case "constant":
      return input
        .split("\n")
        .map((line) => toWords(line).map((w) => w.toUpperCase()).join("_"))
        .join("\n");
    case "dot":
      return input
        .split("\n")
        .map((line) => toWords(line).map((w) => w.toLowerCase()).join("."))
        .join("\n");
    case "alternating":
      return [...input]
        .map((ch, i) => (i % 2 === 0 ? ch.toLowerCase() : ch.toUpperCase()))
        .join("");
    case "inverse":
      return [...input]
        .map((ch) =>
          ch === ch.toUpperCase() ? ch.toLowerCase() : ch.toUpperCase()
        )
        .join("");
    case "slug":
      return input
        .split("\n")
        .map((line) =>
          line
            .normalize("NFKD")
            .replace(/[\u0300-\u036f]/g, "")
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "")
        )
        .join("\n");
    case "clean":
      return input
        .replace(/[\u2018\u2019]/g, "'")
        .replace(/[\u201C\u201D]/g, '"')
        .replace(/\r\n/g, "\n")
        .replace(/[ \t]+/g, " ")
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean)
        .join("\n");
    case "dedupe": {
      const seen = new Set<string>();
      return input
        .split("\n")
        .filter((l) => {
          if (seen.has(l)) return false;
          seen.add(l);
          return true;
        })
        .join("\n");
    }
    case "remove-empty":
      return input
        .split("\n")
        .filter((l) => l.trim().length > 0)
        .join("\n");
    case "sort-az":
      return [...input.split("\n")]
        .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }))
        .join("\n");
    case "sort-za":
      return [...input.split("\n")]
        .sort((a, b) => b.localeCompare(a, undefined, { sensitivity: "base" }))
        .join("\n");
    case "sort-len":
      return [...input.split("\n")].sort((a, b) => a.length - b.length).join("\n");
    case "shuffle": {
      const lines = [...input.split("\n")];
      for (let i = lines.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [lines[i], lines[j]] = [lines[j], lines[i]];
      }
      return lines.join("\n");
    }
    case "reverse-lines":
      return [...input.split("\n")].reverse().join("\n");
    case "reverse-chars":
      return [...input].reverse().join("");
    case "reverse-words":
      return input
        .split("\n")
        .map((l) => l.trim().split(/\s+/).reverse().join(" "))
        .join("\n");
    case "trim":
      return input
        .split("\n")
        .map((l) => l.trim())
        .join("\n");
    case "collapse-spaces":
      return input.replace(/[ \t]{2,}/g, " ");
    case "tabs-to-spaces":
      return input.replace(/\t/g, "  ");
    case "spaces-to-tabs":
      return input.replace(/^((?:  )+)/gm, (m) => "\t".repeat(m.length / 2));
    case "add-line-numbers":
      return input
        .split("\n")
        .map((l, i) => `${i + 1}. ${l}`)
        .join("\n");
    case "strip-line-numbers":
      return input
        .split("\n")
        .map((l) => l.replace(/^\s*\d+[.):\-\s]+/, ""))
        .join("\n");
    case "unwrap":
      return input
        .replace(/\r\n/g, "\n")
        .replace(/([^\n])\n([^\n])/g, "$1 $2");
    case "extract-urls":
      return [...new Set(input.match(/https?:\/\/[^\s"'<>()]+/g) || [])].join("\n");
    case "extract-emails":
      return [
        ...new Set(
          input.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) || []
        ),
      ].join("\n");
    case "extract-hashtags":
      return [...new Set(input.match(/#[\w-]+/g) || [])].join("\n");
    case "extract-mentions":
      return [...new Set(input.match(/@[\w.]+/g) || [])].join("\n");
    case "extract-numbers":
      return (input.match(/-?\d+(?:\.\d+)?/g) || []).join("\n");
    case "extract-ips":
      return [
        ...new Set(
          input.match(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g) || []
        ),
      ].join("\n");
    case "strip-html":
      return input
        .replace(/<script[\s\S]*?<\/script>/gi, "")
        .replace(/<style[\s\S]*?<\/style>/gi, "")
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ")
        .trim();
    case "strip-markdown":
      return input
        .replace(/```[\s\S]*?```/g, "")
        .replace(/`([^`]+)`/g, "$1")
        .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
        .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
        .replace(/^#{1,6}\s+/gm, "")
        .replace(/[*_~>]+/g, "")
        .trim();
    case "html-to-md":
      return input
        .replace(/<h1[^>]*>(.*?)<\/h1>/gi, "# $1\n")
        .replace(/<h2[^>]*>(.*?)<\/h2>/gi, "## $1\n")
        .replace(/<h3[^>]*>(.*?)<\/h3>/gi, "### $1\n")
        .replace(/<(strong|b)[^>]*>(.*?)<\/\1>/gi, "**$2**")
        .replace(/<(em|i)[^>]*>(.*?)<\/\1>/gi, "*$2*")
        .replace(/<a[^>]*href="([^"]*)"[^>]*>(.*?)<\/a>/gi, "[$2]($1)")
        .replace(/<li[^>]*>(.*?)<\/li>/gi, "- $1\n")
        .replace(/<p[^>]*>(.*?)<\/p>/gi, "$1\n\n")
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<[^>]+>/g, "")
        .trim();
    case "rot13":
      return input.replace(/[a-zA-Z]/g, (c) => {
        const base = c <= "Z" ? 65 : 97;
        return String.fromCharCode(((c.charCodeAt(0) - base + 13) % 26) + base);
      });
    case "morse":
      return input
        .toUpperCase()
        .split("")
        .map((c) => MORSE[c] ?? c)
        .join(" ");
    case "nato":
      return input
        .toUpperCase()
        .split("")
        .map((c) => (NATO[c] ? NATO[c] : c === " " ? " / " : c))
        .join(" ");
    case "to-binary":
      return [...new TextEncoder().encode(input)]
        .map((b) => b.toString(2).padStart(8, "0"))
        .join(" ");
    case "from-binary": {
      const bytes = input
        .trim()
        .split(/\s+/)
        .filter((s) => /^[01]{1,8}$/.test(s))
        .map((s) => parseInt(s, 2));
      return new TextDecoder().decode(new Uint8Array(bytes));
    }
    case "ig-breaks":
      return input.replace(/\n\n/g, "\n\u2063\n");
    case "make-hashtags":
      return [
        ...new Set(
          input
            .split(/[\n,#]+/)
            .map((w) => w.trim().replace(/[^a-zA-Z0-9]/g, ""))
            .filter(Boolean)
            .map((w) => `#${w.toLowerCase()}`)
        ),
      ].join(" ");
    case "strip-emoji":
      return input.replace(/\p{Extended_Pictographic}/gu, "").replace(/\s{2,}/g, " ");
    default:
      return input;
  }
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function simpleMarkdownToHtml(md: string): string {
  const safe = escapeHtml(md);
  return safe
    .replace(/^### (.+)$/gm, "<h3>$1</h3>")
    .replace(/^## (.+)$/gm, "<h2>$1</h2>")
    .replace(/^# (.+)$/gm, "<h1>$1</h1>")
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*(.+?)\*/g, "<em>$1</em>")
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/^- (.+)$/gm, "<li>$1</li>")
    .replace(/(<li>.*<\/li>\n?)+/g, (m) => `<ul>${m}</ul>`)
    .replace(/\n{2,}/g, "</p><p>")
    .replace(/^(.+)$/s, "<p>$1</p>");
}

function toUnicodeStyle(text: string, style: "bold" | "italic" | "mono"): string {
  const ranges = {
    bold: { upper: 0x1d5d4, lower: 0x1d5ee, digit: 0x1d7ec },
    italic: { upper: 0x1d608, lower: 0x1d622, digit: 0x30 },
    mono: { upper: 0x1d670, lower: 0x1d68a, digit: 0x1d7f6 },
  }[style];
  return [...text]
    .map((ch) => {
      const code = ch.charCodeAt(0);
      if (code >= 65 && code <= 90)
        return String.fromCodePoint(ranges.upper + (code - 65));
      if (code >= 97 && code <= 122)
        return String.fromCodePoint(ranges.lower + (code - 97));
      if (code >= 48 && code <= 57 && style !== "italic")
        return String.fromCodePoint(ranges.digit + (code - 48));
      return ch;
    })
    .join("");
}

export function TextEngine({ tool }: { tool: ToolDefinition }) {
  const { notify, setStatusText, consumePendingFile } = useMellokit();
  const [text, setText] = useState(
    tool.mode === "markdown"
      ? "# Mellokit Notes\n\nEverything runs **100% locally** in your browser.\n\n- Zero uploads\n- Zero sign-up\n- Instant export\n"
      : ""
  );
  const [textB, setTextB] = useState("");
  const [wpm, setWpm] = useState(230);
  const [findStr, setFindStr] = useState("");
  const [replaceStr, setReplaceStr] = useState("");
  const [useRegex, setUseRegex] = useState(false);
  const [prefix, setPrefix] = useState("- ");
  const [suffix, setSuffix] = useState("");
  const [loremCount, setLoremCount] = useState(3);
  const [threadLimit, setThreadLimit] = useState(275);
  const [mdTab, setMdTab] = useState<"preview" | "html">(
    (tool.config?.defaultTab as "preview" | "html") || "preview"
  );

  const op = (tool.config?.op as string) || "clean";

  useEffect(() => {
    const file = consumePendingFile();
    if (file) {
      void file.text().then((t) => {
        setText(t);
        notify(`Loaded ${file.name}`);
      });
    }
  }, [consumePendingFile, notify]);

  const stats = useMemo(() => {
    const trimmed = text.trim();
    const words = trimmed ? trimmed.split(/\s+/).filter(Boolean) : [];
    const chars = text.length;
    const charsNoSpace = text.replace(/\s/g, "").length;
    const sentences = trimmed
      ? trimmed.split(/[.!?]+/).filter((s) => s.trim().length > 0).length
      : 0;
    const paragraphs = trimmed
      ? trimmed.split(/\n\s*\n/).filter((p) => p.trim().length > 0).length
      : 0;
    const lines = text ? text.split("\n").length : 0;
    const bytes = new TextEncoder().encode(text).length;
    const uniqueWords = new Set(words.map((w) => w.toLowerCase().replace(/[^a-z0-9]/g, "")).filter(Boolean)).size;
    const readSec = Math.round((words.length / Math.max(80, wpm)) * 60);
    const speakSec = Math.round((words.length / 135) * 60);

    const freq = new Map<string, number>();
    for (const w of words) {
      const clean = w.toLowerCase().replace(/[^a-z0-9]/g, "");
      if (clean.length > 2 && !STOP_WORDS.has(clean)) {
        freq.set(clean, (freq.get(clean) || 0) + 1);
      }
    }
    const topWords = [...freq.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8);

    const syllables = words.reduce((acc, w) => {
      const m = w.toLowerCase().replace(/[^a-z]/g, "").match(/[aeiouy]{1,2}/g);
      return acc + Math.max(1, m ? m.length : 1);
    }, 0);
    const fkGrade =
      words.length > 0 && sentences > 0
        ? Math.max(
            1,
            0.39 * (words.length / sentences) +
              11.8 * (syllables / words.length) -
              15.59
          )
        : 0;

    return {
      words: words.length,
      chars,
      charsNoSpace,
      sentences,
      paragraphs,
      lines,
      bytes,
      uniqueWords,
      readSec,
      speakSec,
      topWords,
      fkGrade,
    };
  }, [text, wpm]);

  useEffect(() => {
    setStatusText(`${stats.words} words · ${stats.chars} characters · ${stats.bytes} bytes`);
  }, [stats, setStatusText]);

  const copyText = async (val: string) => {
    await navigator.clipboard.writeText(val);
    notify("Copied to clipboard");
  };

  // Mode 1: Analyze / Word Counter
  if (tool.mode === "analyze") {
    const fmtTime = (sec: number) =>
      sec < 60 ? `${sec} sec` : `${Math.floor(sec / 60)}m ${sec % 60}s`;
    return (
      <div className={styles.splitLayout}>
        <div className={styles.pane}>
          <div className={styles.toolbarGroup}>
            <button
              type="button"
              className="mk-btn mk-btn--sm"
              onClick={() => copyText(text)}
              disabled={!text}
            >
              <Copy size={13} /> Copy
            </button>
            <button
              type="button"
              className="mk-btn mk-btn--sm"
              onClick={() => downloadText(text, "mellokit-text.txt")}
              disabled={!text}
            >
              <Download size={13} /> Export TXT
            </button>
            <button
              type="button"
              className="mk-btn mk-btn--ghost mk-btn--sm"
              onClick={() => setText("")}
              disabled={!text}
            >
              <Trash2 size={13} /> Clear
            </button>
          </div>
          <textarea
            className={styles.editorArea}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Paste or type your essay, article, or notes here. Statistics update live locally..."
          />
        </div>

        <aside className={styles.inspector}>
          <div className="mk-section-title">Counts</div>
          <div className="mk-stat-grid">
            <div className="mk-stat-box">
              <div className="mk-stat-box__label">Words</div>
              <div className="mk-stat-box__value">{stats.words}</div>
            </div>
            <div className="mk-stat-box">
              <div className="mk-stat-box__label">Characters</div>
              <div className="mk-stat-box__value">{stats.chars}</div>
            </div>
            <div className="mk-stat-box">
              <div className="mk-stat-box__label">No Spaces</div>
              <div className="mk-stat-box__value">{stats.charsNoSpace}</div>
            </div>
            <div className="mk-stat-box">
              <div className="mk-stat-box__label">Sentences</div>
              <div className="mk-stat-box__value">{stats.sentences}</div>
            </div>
            <div className="mk-stat-box">
              <div className="mk-stat-box__label">Paragraphs</div>
              <div className="mk-stat-box__value">{stats.paragraphs}</div>
            </div>
            <div className="mk-stat-box">
              <div className="mk-stat-box__label">Unique Words</div>
              <div className="mk-stat-box__value">{stats.uniqueWords}</div>
            </div>
          </div>

          <div className={styles.divider} />
          <div className="mk-section-title">Readability & Timing</div>
          <div className="mk-stat-grid">
            <div className="mk-stat-box">
              <div className="mk-stat-box__label">Reading Time</div>
              <div className="mk-stat-box__value" style={{ fontSize: 15 }}>
                {fmtTime(stats.readSec)}
              </div>
            </div>
            <div className="mk-stat-box">
              <div className="mk-stat-box__label">Speaking Time</div>
              <div className="mk-stat-box__value" style={{ fontSize: 15 }}>
                {fmtTime(stats.speakSec)}
              </div>
            </div>
            <div className="mk-stat-box">
              <div className="mk-stat-box__label">Grade Level</div>
              <div className="mk-stat-box__value" style={{ fontSize: 15 }}>
                {stats.fkGrade ? `Grade ${stats.fkGrade.toFixed(1)}` : "—"}
              </div>
            </div>
            <div className="mk-stat-box">
              <div className="mk-stat-box__label">UTF-8 Bytes</div>
              <div className="mk-stat-box__value" style={{ fontSize: 15 }}>
                {stats.bytes}
              </div>
            </div>
          </div>

          <div>
            <label className="mk-label" htmlFor="wpm-input">
              Reading speed (words / min)
            </label>
            <input
              id="wpm-input"
              type="number"
              className="mk-input"
              value={wpm}
              min={80}
              max={600}
              onChange={(e) => setWpm(Number(e.target.value) || 230)}
            />
          </div>

          <div className={styles.divider} />
          <div className="mk-section-title">Top Keywords</div>
          {stats.topWords.length === 0 ? (
            <p style={{ fontSize: 12, color: "var(--fg-tertiary)" }}>
              Start typing to inspect top keyword density.
            </p>
          ) : (
            <div className={styles.fieldStack}>
              {stats.topWords.map(([word, count]) => (
                <div
                  key={word}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: 12.5,
                  }}
                >
                  <span>{word}</span>
                  <span style={{ color: "var(--fg-tertiary)", fontFamily: "var(--font-mono)" }}>
                    {count} ({((count / Math.max(1, stats.words)) * 100).toFixed(1)}%)
                  </span>
                </div>
              ))}
            </div>
          )}
        </aside>
      </div>
    );
  }

  // Mode 2: Markdown Editor
  if (tool.mode === "markdown") {
    const htmlOut = simpleMarkdownToHtml(text);
    return (
      <div className={styles.twoCol}>
        <div className={styles.fieldStack}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span className="mk-section-title">Markdown Source</span>
            <button
              type="button"
              className="mk-btn mk-btn--sm"
              onClick={() => downloadText(text, "document.md", "text/markdown")}
            >
              <Download size={13} /> Save .md
            </button>
          </div>
          <textarea
            className={`${styles.editorArea} ${styles["editorArea--mono"]}`}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="# Write Markdown here..."
          />
        </div>

        <div className={styles.fieldStack}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div className="mk-tabs">
              <button
                type="button"
                data-active={mdTab === "preview"}
                onClick={() => setMdTab("preview")}
              >
                Preview
              </button>
              <button
                type="button"
                data-active={mdTab === "html"}
                onClick={() => setMdTab("html")}
              >
                HTML
              </button>
            </div>
            <button
              type="button"
              className="mk-btn mk-btn--sm"
              onClick={() => copyText(htmlOut)}
            >
              <Copy size={13} /> Copy HTML
            </button>
          </div>
          {mdTab === "preview" ? (
            <div
              className={styles.panelCard}
              style={{ minHeight: 360, lineHeight: 1.7 }}
              dangerouslySetInnerHTML={{ __html: htmlOut }}
            />
          ) : (
            <pre className="mk-code-block" style={{ minHeight: 360 }}>
              {htmlOut}
            </pre>
          )}
        </div>
      </div>
    );
  }

  // Mode 3: Diff Checker
  if (tool.mode === "diff") {
    const linesA = text.split("\n");
    const linesB = textB.split("\n");
    const maxLen = Math.max(linesA.length, linesB.length);
    const diffRows: { type: "same" | "add" | "del"; line: string }[] = [];
    for (let i = 0; i < maxLen; i++) {
      const a = linesA[i];
      const b = linesB[i];
      if (a === b && a !== undefined) {
        diffRows.push({ type: "same", line: `  ${a}` });
      } else {
        if (a !== undefined) diffRows.push({ type: "del", line: `- ${a}` });
        if (b !== undefined) diffRows.push({ type: "add", line: `+ ${b}` });
      }
    }
    return (
      <div className={styles.pane}>
        <div className={styles.fieldRow}>
          <div>
            <label className="mk-label">Original Text / Code</label>
            <textarea
              className={`${styles.editorArea} ${styles["editorArea--mono"]}`}
              style={{ minHeight: 210 }}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Paste original version..."
            />
          </div>
          <div>
            <label className="mk-label">Modified Text / Code</label>
            <textarea
              className={`${styles.editorArea} ${styles["editorArea--mono"]}`}
              style={{ minHeight: 210 }}
              value={textB}
              onChange={(e) => setTextB(e.target.value)}
              placeholder="Paste updated version..."
            />
          </div>
        </div>
        <div className="mk-section-title">Line-by-Line Diff</div>
        <div className={styles.panelCard} style={{ padding: 0, overflow: "hidden" }}>
          {diffRows.map((row, idx) => (
            <div
              key={idx}
              className={`${styles.diffLine} ${
                row.type === "add"
                  ? styles["diffLine--add"]
                  : row.type === "del"
                  ? styles["diffLine--del"]
                  : styles["diffLine--same"]
              }`}
            >
              {row.line}
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Mode 4: Social Character Counter
  if (tool.mode === "social-counter") {
    const platforms = [
      { name: "X / Twitter Post", max: 280 },
      { name: "Bluesky Post", max: 300 },
      { name: "Threads Post", max: 500 },
      { name: "Instagram Caption", max: 2200 },
      { name: "LinkedIn Post", max: 3000 },
      { name: "YouTube Title", max: 100 },
      { name: "Google Meta Title", max: 60 },
      { name: "Google Meta Description", max: 160 },
      { name: "Email Subject (Mobile)", max: 45 },
    ];
    return (
      <div className={styles.splitLayout}>
        <div className={styles.pane}>
          <textarea
            className={styles.editorArea}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Write your social post, title, or caption to check every platform limit..."
          />
        </div>
        <aside className={styles.inspector}>
          <div className="mk-section-title">Platform Limits</div>
          <div className={styles.fieldStack}>
            {platforms.map((p) => {
              const rem = p.max - text.length;
              const over = rem < 0;
              return (
                <div key={p.name} className={styles.listCard}>
                  <span style={{ fontSize: 12.5, fontWeight: 500 }}>{p.name}</span>
                  <span
                    style={{
                      fontFamily: "var(--font-mono)",
                      fontSize: 12,
                      fontWeight: 600,
                      color: over ? "var(--accent-danger)" : "var(--accent-success)",
                    }}
                  >
                    {text.length} / {p.max}
                  </span>
                </div>
              );
            })}
          </div>
        </aside>
      </div>
    );
  }

  // Mode 5: Thread Splitter
  if (tool.mode === "thread-split") {
    const words = text.trim().split(/\s+/).filter(Boolean);
    const posts: string[] = [];
    let current = "";
    for (const w of words) {
      if ((current + " " + w).trim().length > threadLimit - 8) {
        if (current) posts.push(current.trim());
        current = w;
      } else {
        current = (current + " " + w).trim();
      }
    }
    if (current) posts.push(current.trim());
    const numbered = posts.map((p, i) => `${p} (${i + 1}/${posts.length})`);

    return (
      <div className={styles.twoCol}>
        <div className={styles.fieldStack}>
          <label className="mk-label">Long Draft</label>
          <textarea
            className={styles.editorArea}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Paste your long-form post here to split automatically into clean numbered thread posts..."
          />
          <div>
            <label className="mk-label">Character limit per post: {threadLimit}</label>
            <input
              type="range"
              className="mk-range"
              min={140}
              max={500}
              value={threadLimit}
              onChange={(e) => setThreadLimit(Number(e.target.value))}
            />
          </div>
        </div>
        <div className={styles.fieldStack}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span className="mk-section-title">Thread Preview ({numbered.length} posts)</span>
            <button
              type="button"
              className="mk-btn mk-btn--sm"
              disabled={numbered.length === 0}
              onClick={() => copyText(numbered.join("\n\n"))}
            >
              <Copy size={13} /> Copy All
            </button>
          </div>
          {numbered.length === 0 ? (
            <div className="mk-empty">Type on the left to split into numbered posts.</div>
          ) : (
            numbered.map((post, idx) => (
              <div key={idx} className={styles.panelCard}>
                <div style={{ fontSize: 13.5, lineHeight: 1.55 }}>{post}</div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontSize: 11.5, color: "var(--fg-tertiary)" }}>
                    {post.length} chars
                  </span>
                  <button
                    type="button"
                    className="mk-btn mk-btn--sm"
                    onClick={() => copyText(post)}
                  >
                    <Copy size={12} /> Copy #{idx + 1}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  // Mode 6: Unicode Social Fonts
  if (tool.mode === "unicode-style") {
    const sample = text || "Mellokit makes your LinkedIn & X hooks stand out.";
    const variants: { label: string; value: string }[] = [
      { label: "Sans Bold", value: toUnicodeStyle(sample, "bold") },
      { label: "Sans Italic", value: toUnicodeStyle(sample, "italic") },
      { label: "Monospace", value: toUnicodeStyle(sample, "mono") },
    ];
    return (
      <div className={styles.pane}>
        <label className="mk-label">Your Heading or Hook</label>
        <textarea
          className={styles.editorArea}
          style={{ minHeight: 120 }}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Type text to style in copyable Unicode..."
        />
        <div className={styles.fieldStack}>
          {variants.map((v) => (
            <div key={v.label} className={styles.listCard}>
              <div style={{ minWidth: 0 }}>
                <div className="mk-label">{v.label}</div>
                <div style={{ fontSize: 15 }}>{v.value}</div>
              </div>
              <button
                type="button"
                className="mk-btn mk-btn--sm"
                onClick={() => copyText(v.value)}
              >
                <Copy size={13} /> Copy
              </button>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Mode 7: Lorem Ipsum
  if (tool.mode === "lorem") {
    const output = Array.from(
      { length: loremCount },
      (_, i) => LOREM_PARAS[i % LOREM_PARAS.length]
    ).join("\n\n");
    return (
      <div className={styles.pane}>
        <div className={styles.toolbarGroup}>
          <label className="mk-label" style={{ margin: 0 }}>
            Paragraphs: {loremCount}
          </label>
          <input
            type="range"
            className="mk-range"
            style={{ maxWidth: 220 }}
            min={1}
            max={12}
            value={loremCount}
            onChange={(e) => setLoremCount(Number(e.target.value))}
          />
          <button
            type="button"
            className="mk-btn mk-btn--primary mk-btn--sm"
            onClick={() => copyText(output)}
          >
            <Copy size={13} /> Copy Paragraphs
          </button>
        </div>
        <textarea className={styles.editorArea} readOnly value={output} />
      </div>
    );
  }

  // Mode 8: Find & Replace / Prefix-Suffix / YouTube Chapters / Standard Transform
  let output = "";
  if (tool.mode === "find-replace") {
    if (!findStr) output = text;
    else {
      try {
        output = useRegex
          ? text.replace(new RegExp(findStr, "g"), replaceStr)
          : text.split(findStr).join(replaceStr);
      } catch {
        output = "Invalid regular expression pattern.";
      }
    }
  } else if (tool.mode === "prefix-suffix") {
    output = text
      .split("\n")
      .map((l) => `${prefix}${l}${suffix}`)
      .join("\n");
  } else if (tool.mode === "yt-chapters") {
    output = text
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l, i) =>
        /^\d{1,2}:\d{2}/.test(l) ? l : `${String(i * 2).padStart(2, "0")}:00 ${l}`
      )
      .join("\n");
  } else {
    output = runTransform(text, op);
  }

  return (
    <div className={styles.pane}>
      {tool.mode === "find-replace" && (
        <div className={styles.fieldRow}>
          <div>
            <label className="mk-label">Find</label>
            <input
              className="mk-input"
              value={findStr}
              onChange={(e) => setFindStr(e.target.value)}
              placeholder="Search term or regex..."
            />
          </div>
          <div>
            <label className="mk-label">Replace with</label>
            <input
              className="mk-input"
              value={replaceStr}
              onChange={(e) => setReplaceStr(e.target.value)}
              placeholder="Replacement text..."
            />
          </div>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 12.5 }}>
            <input
              type="checkbox"
              checked={useRegex}
              onChange={(e) => setUseRegex(e.target.checked)}
            />
            Use Regular Expression
          </label>
        </div>
      )}

      {tool.mode === "prefix-suffix" && (
        <div className={styles.fieldRow}>
          <div>
            <label className="mk-label">Prefix (start of each line)</label>
            <input
              className="mk-input"
              value={prefix}
              onChange={(e) => setPrefix(e.target.value)}
            />
          </div>
          <div>
            <label className="mk-label">Suffix (end of each line)</label>
            <input
              className="mk-input"
              value={suffix}
              onChange={(e) => setSuffix(e.target.value)}
            />
          </div>
        </div>
      )}

      <div className={styles.fieldRow}>
        <div className={styles.fieldStack}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span className="mk-section-title">Input</span>
            <button
              type="button"
              className="mk-btn mk-btn--ghost mk-btn--sm"
              onClick={() => setText("")}
              disabled={!text}
            >
              <Trash2 size={13} /> Clear
            </button>
          </div>
          <textarea
            className={styles.editorArea}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={`Paste text to run ${tool.name}...`}
          />
        </div>

        <div className={styles.fieldStack}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span className="mk-section-title">Output</span>
            <div className={styles.toolbarGroup}>
              <button
                type="button"
                className="mk-btn mk-btn--sm"
                onClick={() => setText(output)}
                disabled={!output}
              >
                <RefreshCw size={12} /> Use as Input
              </button>
              <button
                type="button"
                className="mk-btn mk-btn--primary mk-btn--sm"
                onClick={() => copyText(output)}
                disabled={!output}
              >
                <Copy size={13} /> Copy
              </button>
              <button
                type="button"
                className="mk-btn mk-btn--sm"
                onClick={() => downloadText(output, `${tool.slug}.txt`)}
                disabled={!output}
              >
                <Download size={13} /> Save
              </button>
            </div>
          </div>
          <textarea
            className={styles.editorArea}
            readOnly
            value={output}
            placeholder="Instant transformed result appears here..."
          />
        </div>
      </div>
    </div>
  );
}
