"use client";

import React, { useEffect, useState } from "react";
import { Copy, KeyRound, Lock, RefreshCw, ShieldCheck, Upload } from "lucide-react";
import type { ToolDefinition } from "@/types/tool";
import { useMellokit } from "@/context/MellokitContext";
import { formatBytes } from "@/lib/storage";
import styles from "./EngineWorkspace.module.scss";

const WORDLIST = [
  "amber","anchor","atlas","aurora","bamboo","beacon","birch","breeze","canyon","cedar",
  "cobalt","comet","coral","cosmos","crystal","delta","ember","falcon","fjord","forest",
  "galaxy","glacier","granite","harbor","horizon","indigo","island","jasper","juniper","kelp",
  "lantern","linden","lotus","lunar","marble","meadow","meteor","mosaic","nebula","nordic",
  "oasis","obsidian","olive","onyx","orbit","osprey","pebble","phoenix","pine","planet",
  "quartz","quiver","raven","redwood","ripple","river","saffron","sequoia","shadow","silver",
  "solstice","sparrow","spruce","summit","timber","topaz","tundra","velvet","vertex","zephyr",
];

function hex(buf: ArrayBuffer | Uint8Array): string {
  const arr = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  return [...arr].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function crc32(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let crc = 0xffffffff;
  for (const b of bytes) {
    crc ^= b;
    for (let j = 0; j < 8; j++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return ((crc ^ 0xffffffff) >>> 0).toString(16).padStart(8, "0");
}

// Compact pure-TS MD5 for legacy checksums
function md5(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const len = bytes.length;
  const wordsLen = (((len + 8) >>> 6) + 1) * 16;
  const x = new Uint32Array(wordsLen);
  for (let i = 0; i < len; i++) x[i >> 2] |= bytes[i] << ((i % 4) * 8);
  x[len >> 2] |= 0x80 << ((len % 4) * 8);
  x[wordsLen - 2] = (len * 8) >>> 0;
  x[wordsLen - 1] = Math.floor((len * 8) / 0x100000000);
  let a = 0x67452301, b = 0xefcdab89, c = 0x98badcfe, d = 0x10325476;
  const s = [7,12,17,22,5,9,14,20,4,11,16,23,6,10,15,21];
  const k = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0);
  const rotl = (v: number, n: number) => ((v << n) | (v >>> (32 - n))) >>> 0;
  for (let i = 0; i < wordsLen; i += 16) {
    let aa = a, bb = b, cc = c, dd = d;
    for (let j = 0; j < 64; j++) {
      let f = 0, g = 0;
      if (j < 16) { f = (bb & cc) | (~bb & dd); g = j; }
      else if (j < 32) { f = (dd & bb) | (~dd & cc); g = (5 * j + 1) % 16; }
      else if (j < 48) { f = bb ^ cc ^ dd; g = (3 * j + 5) % 16; }
      else { f = cc ^ (bb | ~dd); g = (7 * j) % 16; }
      const shift = s[(Math.floor(j / 16) * 4) + (j % 4)];
      const tmp = dd;
      dd = cc;
      cc = bb;
      bb = (bb + rotl((aa + f + k[j] + x[i + g]) >>> 0, shift)) >>> 0;
      aa = tmp;
    }
    a = (a + aa) >>> 0; b = (b + bb) >>> 0; c = (c + cc) >>> 0; d = (d + dd) >>> 0;
  }
  const toLe = (n: number) =>
    [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255]
      .map((v) => v.toString(16).padStart(2, "0"))
      .join("");
  return toLe(a) + toLe(b) + toLe(c) + toLe(d);
}

function genPassword(len: number, upper: boolean, lower: boolean, nums: boolean, syms: boolean): string {
  let pool = "";
  if (lower) pool += "abcdefghijkmnopqrstuvwxyz";
  if (upper) pool += "ABCDEFGHJKLMNPQRSTUVWXYZ";
  if (nums) pool += "23456789";
  if (syms) pool += "!@#$%^&*()-_=+[]{}";
  if (!pool) pool = "abcdefghijkmnopqrstuvwxyz23456789";
  const arr = new Uint32Array(len);
  crypto.getRandomValues(arr);
  return [...arr].map((n) => pool[n % pool.length]).join("");
}

function base32Encode(str: string): string {
  const alpha = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bytes = new TextEncoder().encode(str);
  let bits = 0, val = 0, out = "";
  for (const b of bytes) {
    val = (val << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += alpha[(val >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += alpha[(val << (5 - bits)) & 31];
  return out;
}

export function SecurityEngine({ tool }: { tool: ToolDefinition }) {
  const { notify, consumePendingFile } = useMellokit();

  const copy = async (s: string) => {
    await navigator.clipboard.writeText(s);
    notify("Copied securely to clipboard");
  };

  // 1. Password / Passphrase / PIN / Token
  if (["password", "passphrase", "pin", "token", "totp"].includes(tool.mode)) {
    const [len, setLen] = useState(tool.mode === "pin" ? 6 : tool.mode === "passphrase" ? 5 : 20);
    const [upper, setUpper] = useState(true);
    const [nums, setNums] = useState(true);
    const [syms, setSyms] = useState(true);
    const [prefix, setPrefix] = useState("mk_live_");
    const [bulk, setBulk] = useState(Boolean(tool.config?.bulk));
    const [output, setOutput] = useState("");

    const regenerate = () => {
      const makeOne = () => {
        if (tool.mode === "pin") {
          const arr = new Uint32Array(len);
          crypto.getRandomValues(arr);
          return [...arr].map((n) => String(n % 10)).join("");
        }
        if (tool.mode === "passphrase") {
          const arr = new Uint32Array(len);
          crypto.getRandomValues(arr);
          return [...arr].map((n) => WORDLIST[n % WORDLIST.length]).join("-");
        }
        if (tool.mode === "totp") {
          const b = new Uint8Array(20);
          crypto.getRandomValues(b);
          const sec = base32Encode(String.fromCharCode(...b)).slice(0, 32);
          return `Secret (Base32): ${sec}\notpauth://totp/Mellokit:user?secret=${sec}&issuer=Mellokit`;
        }
        if (tool.mode === "token") {
          const b = new Uint8Array(Math.max(16, len));
          crypto.getRandomValues(b);
          return tool.config?.format === "hex" ? hex(b) : `${prefix}${hex(b)}`;
        }
        return genPassword(len, upper, true, nums, syms);
      };
      setOutput(bulk ? Array.from({ length: 15 }, makeOne).join("\n") : makeOne());
    };

    useEffect(() => {
      regenerate();
    }, [len, upper, nums, syms, prefix, bulk, tool.mode]);

    return (
      <div className={styles.pane}>
        <div className={styles.resultHero}>
          <pre style={{ fontFamily: "var(--font-mono)", fontSize: bulk ? 13 : 18, fontWeight: 600, whiteSpace: "pre-wrap", wordBreak: "break-all" }}>
            {output}
          </pre>
          <div className={styles.toolbarGroup} style={{ marginTop: 14 }}>
            <button type="button" className="mk-btn mk-btn--primary" onClick={regenerate}>
              <RefreshCw size={13} /> Regenerate
            </button>
            <button type="button" className="mk-btn" onClick={() => copy(output)}>
              <Copy size={13} /> Copy
            </button>
          </div>
        </div>

        <div className={styles.fieldRow}>
          <div>
            <label className="mk-label">
              {tool.mode === "passphrase" ? `Words: ${len}` : tool.mode === "token" ? `Bytes: ${len}` : `Length: ${len}`}
            </label>
            <input type="range" className="mk-range" min={tool.mode === "passphrase" ? 3 : 4} max={tool.mode === "passphrase" ? 10 : 64} value={len} onChange={(e) => setLen(Number(e.target.value))} />
          </div>
          {tool.mode === "token" && tool.config?.format !== "hex" && (
            <div>
              <label className="mk-label">Key Prefix</label>
              <input className="mk-input" value={prefix} onChange={(e) => setPrefix(e.target.value)} />
            </div>
          )}
          {tool.mode === "password" && (
            <div className={styles.toolbarGroup}>
              <label style={{ display: "inline-flex", gap: 6, fontSize: 12.5 }}><input type="checkbox" checked={upper} onChange={(e) => setUpper(e.target.checked)} /> Uppercase</label>
              <label style={{ display: "inline-flex", gap: 6, fontSize: 12.5 }}><input type="checkbox" checked={nums} onChange={(e) => setNums(e.target.checked)} /> Numbers</label>
              <label style={{ display: "inline-flex", gap: 6, fontSize: 12.5 }}><input type="checkbox" checked={syms} onChange={(e) => setSyms(e.target.checked)} /> Symbols</label>
              <label style={{ display: "inline-flex", gap: 6, fontSize: 12.5 }}><input type="checkbox" checked={bulk} onChange={(e) => setBulk(e.target.checked)} /> Bulk (15)</label>
            </div>
          )}
        </div>
      </div>
    );
  }

  // 2. Password Strength Analyzer
  if (tool.mode === "strength") {
    const [pw, setPw] = useState("");
    let pool = 0;
    if (/[a-z]/.test(pw)) pool += 26;
    if (/[A-Z]/.test(pw)) pool += 26;
    if (/[0-9]/.test(pw)) pool += 10;
    if (/[^a-zA-Z0-9]/.test(pw)) pool += 33;
    const entropy = pw.length && pool ? pw.length * Math.log2(pool) : 0;
    const verdict = entropy >= 80 ? "Very Strong" : entropy >= 60 ? "Strong" : entropy >= 40 ? "Moderate" : "Weak";
    return (
      <div className={styles.pane}>
        <label className="mk-label">Enter password to test locally (never transmitted)</label>
        <input className="mk-input" style={{ fontFamily: "var(--font-mono)" }} value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Type or paste a test password..." />
        <div className="mk-stat-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))" }}>
          <div className="mk-stat-box"><div className="mk-stat-box__label">Strength</div><div className="mk-stat-box__value">{pw ? verdict : "—"}</div></div>
          <div className="mk-stat-box"><div className="mk-stat-box__label">Entropy</div><div className="mk-stat-box__value">{entropy.toFixed(1)} bits</div></div>
          <div className="mk-stat-box"><div className="mk-stat-box__label">Character Pool</div><div className="mk-stat-box__value">{pool} chars</div></div>
          <div className="mk-stat-box"><div className="mk-stat-box__label">Length</div><div className="mk-stat-box__value">{pw.length}</div></div>
        </div>
      </div>
    );
  }

  // 3. Hash Generator & SRI
  if (tool.mode === "hash" || tool.mode === "sri") {
    const [text, setText] = useState("Mellokit local hash");
    const [hashes, setHashes] = useState<Record<string, string>>({});
    useEffect(() => {
      let active = true;
      (async () => {
        const enc = new TextEncoder().encode(text);
        const [s1, s256, s384, s512] = await Promise.all([
          crypto.subtle.digest("SHA-1", enc),
          crypto.subtle.digest("SHA-256", enc),
          crypto.subtle.digest("SHA-384", enc),
          crypto.subtle.digest("SHA-512", enc),
        ]);
        if (!active) return;
        const sri384 = `sha384-${btoa(String.fromCharCode(...new Uint8Array(s384)))}`;
        setHashes({
          "SHA-256": hex(s256),
          "SHA-512": hex(s512),
          "SHA-384": hex(s384),
          "SHA-1": hex(s1),
          MD5: md5(text),
          CRC32: crc32(text),
          "SRI (sha384)": sri384,
        });
      })();
      return () => { active = false; };
    }, [text]);
    return (
      <div className={styles.pane}>
        <label className="mk-label">Input Text</label>
        <textarea className={`${styles.editorArea} ${styles["editorArea--mono"]}`} style={{ minHeight: 130 }} value={text} onChange={(e) => setText(e.target.value)} />
        <div className={styles.fieldStack}>
          {Object.entries(hashes).map(([algo, val]) => (
            <div key={algo} className={styles.listCard}>
              <div style={{ minWidth: 0 }}>
                <div className="mk-label">{algo}</div>
                <code style={{ fontFamily: "var(--font-mono)", fontSize: 12, wordBreak: "break-all" }}>{val}</code>
              </div>
              <button type="button" className="mk-btn mk-btn--sm" onClick={() => copy(val)}><Copy size={12} /> Copy</button>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // 4. HMAC Signer
  if (tool.mode === "hmac") {
    const [msg, setMsg] = useState('{"event":"payment.succeeded"}');
    const [secret, setSecret] = useState("whsec_local_secret");
    const [sig, setSig] = useState("");
    const algo = (tool.config?.algo as string) || "SHA-256";
    useEffect(() => {
      (async () => {
        const key = await crypto.subtle.importKey(
          "raw",
          new TextEncoder().encode(secret || " "),
          { name: "HMAC", hash: algo },
          false,
          ["sign"]
        );
        const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(msg));
        setSig(hex(mac));
      })();
    }, [msg, secret, algo]);
    return (
      <div className={styles.pane}>
        <div><label className="mk-label">Secret Key</label><input className="mk-input" value={secret} onChange={(e) => setSecret(e.target.value)} /></div>
        <div><label className="mk-label">Message / Payload</label><textarea className={`${styles.editorArea} ${styles["editorArea--mono"]}`} style={{ minHeight: 140 }} value={msg} onChange={(e) => setMsg(e.target.value)} /></div>
        <div className={styles.listCard}>
          <div style={{ minWidth: 0 }}>
            <div className="mk-label">HMAC-{algo} (Hex)</div>
            <code style={{ fontFamily: "var(--font-mono)", fontSize: 12, wordBreak: "break-all" }}>{sig}</code>
          </div>
          <button type="button" className="mk-btn mk-btn--primary mk-btn--sm" onClick={() => copy(sig)}><Copy size={12} /> Copy</button>
        </div>
      </div>
    );
  }

  // 5. File SHA-256 Verifier
  if (tool.mode === "file-hash") {
    const [fileInfo, setFileInfo] = useState<{ name: string; size: number; sha256: string; sha1: string } | null>(null);
    const [expected, setExpected] = useState("");

    const processFile = async (f: File) => {
      const buf = await f.arrayBuffer();
      const [h256, h1] = await Promise.all([
        crypto.subtle.digest("SHA-256", buf),
        crypto.subtle.digest("SHA-1", buf),
      ]);
      setFileInfo({ name: f.name, size: f.size, sha256: hex(h256), sha1: hex(h1) });
    };

    useEffect(() => {
      const f = consumePendingFile();
      if (f) void processFile(f);
    }, [consumePendingFile]);

    const match = fileInfo && expected.trim() ? fileInfo.sha256.toLowerCase() === expected.trim().toLowerCase() : null;

    return (
      <div className={styles.pane}>
        <label className={styles.dropBox} style={{ maxWidth: "100%", cursor: "pointer", padding: 28 }}>
          <Upload size={22} />
          <div className={styles.dropBoxTitle}>Select or drop a file to verify its SHA-256 checksum</div>
          <input type="file" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void processFile(f); }} />
        </label>
        {fileInfo && (
          <div className={styles.fieldStack}>
            <div className={styles.listCard}>
              <div><strong>{fileInfo.name}</strong> ({formatBytes(fileInfo.size)})</div>
              <button type="button" className="mk-btn mk-btn--sm" onClick={() => copy(fileInfo.sha256)}><Copy size={12} /> Copy SHA-256</button>
            </div>
            <pre className="mk-code-block">{`SHA-256: ${fileInfo.sha256}\nSHA-1:   ${fileInfo.sha1}`}</pre>
            <div>
              <label className="mk-label">Compare against expected SHA-256 hash</label>
              <input className="mk-input" style={{ fontFamily: "var(--font-mono)" }} value={expected} onChange={(e) => setExpected(e.target.value)} placeholder="Paste published checksum..." />
            </div>
            {match !== null && (
              <div style={{ fontWeight: 600, color: match ? "var(--accent-success)" : "var(--accent-danger)" }}>
                {match ? "✓ Exact match — file integrity verified!" : "✕ Mismatch — hashes do not match."}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  // 6. AES-256-GCM Encrypt / Decrypt
  if (tool.mode === "aes") {
    const [tab, setTab] = useState<"encrypt" | "decrypt">((tool.config?.defaultTab as "encrypt" | "decrypt") || "encrypt");
    const [pass, setPass] = useState("my-local-passphrase");
    const [plain, setPlain] = useState("Top secret study notes or backup codes.");
    const [result, setResult] = useState("");

    const deriveKey = async (password: string, salt: Uint8Array) => {
      const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
      return crypto.subtle.deriveKey({ name: "PBKDF2", salt: salt as BufferSource, iterations: 100000, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    };

    const run = async () => {
      try {
        if (tab === "encrypt") {
          const salt = crypto.getRandomValues(new Uint8Array(16));
          const iv = crypto.getRandomValues(new Uint8Array(12));
          const key = await deriveKey(pass, salt);
          const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(plain)));
          const combined = new Uint8Array(salt.length + iv.length + ct.length);
          combined.set(salt, 0); combined.set(iv, 16); combined.set(ct, 28);
          setResult(btoa(String.fromCharCode(...combined)));
        } else {
          const raw = Uint8Array.from(atob(plain.trim()), (c) => c.charCodeAt(0));
          const key = await deriveKey(pass, raw.slice(0, 16));
          const dec = await crypto.subtle.decrypt({ name: "AES-GCM", iv: raw.slice(16, 28) }, key, raw.slice(28));
          setResult(new TextDecoder().decode(dec));
        }
      } catch {
        setResult("Decryption failed — check your passphrase and ciphertext.");
      }
    };

    return (
      <div className={styles.pane}>
        <div className="mk-tabs">
          <button type="button" data-active={tab === "encrypt"} onClick={() => setTab("encrypt")}>Encrypt</button>
          <button type="button" data-active={tab === "decrypt"} onClick={() => setTab("decrypt")}>Decrypt</button>
        </div>
        <div><label className="mk-label">Passphrase</label><input type="password" className="mk-input" value={pass} onChange={(e) => setPass(e.target.value)} /></div>
        <div><label className="mk-label">{tab === "encrypt" ? "Plaintext" : "Base64 Ciphertext"}</label><textarea className={`${styles.editorArea} ${styles["editorArea--mono"]}`} style={{ minHeight: 130 }} value={plain} onChange={(e) => setPlain(e.target.value)} /></div>
        <div className={styles.toolbarGroup}>
          <button type="button" className="mk-btn mk-btn--primary" onClick={run}><Lock size={13} /> {tab === "encrypt" ? "Encrypt with AES-256-GCM" : "Decrypt"}</button>
          {result && <button type="button" className="mk-btn" onClick={() => copy(result)}><Copy size={13} /> Copy Output</button>}
        </div>
        {result && <pre className="mk-code-block">{result}</pre>}
      </div>
    );
  }

  // 7. RSA / ECDSA Keypair Generator
  if (tool.mode === "keypair") {
    const [pub, setPub] = useState("");
    const [priv, setPriv] = useState("");
    const algo = (tool.config?.algo as string) || "RSA";
    const toPem = (buf: ArrayBuffer, label: string) => {
      const b64 = btoa(String.fromCharCode(...new Uint8Array(buf))).match(/.{1,64}/g)?.join("\n") || "";
      return `-----BEGIN ${label}-----\n${b64}\n-----END ${label}-----`;
    };
    const generate = async () => {
      const kp =
        algo === "ECDSA"
          ? await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])
          : await crypto.subtle.generateKey({ name: "RSA-OAEP", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["encrypt", "decrypt"]);
      setPub(toPem(await crypto.subtle.exportKey("spki", kp.publicKey), "PUBLIC KEY"));
      setPriv(toPem(await crypto.subtle.exportKey("pkcs8", kp.privateKey), "PRIVATE KEY"));
      notify(`Generated ${algo} keypair locally`);
    };
    return (
      <div className={styles.pane}>
        <button type="button" className="mk-btn mk-btn--primary" style={{ alignSelf: "flex-start" }} onClick={generate}>
          <KeyRound size={14} /> Generate {algo} Keypair Locally
        </button>
        {pub && (
          <div className={styles.fieldRow}>
            <div><div className="mk-label">Public Key (SPKI PEM)</div><pre className="mk-code-block">{pub}</pre></div>
            <div><div className="mk-label">Private Key (PKCS#8 PEM)</div><pre className="mk-code-block">{priv}</pre></div>
          </div>
        )}
      </div>
    );
  }

  // 8. PII Redactor, Ciphers, Basic Auth, CSP Builder
  const [text, setText] = useState(
    tool.mode === "pii-redact"
      ? "Contact jane.doe@example.com or 555-123-4567 from 192.168.1.42 using sk_live_abcd1234567890efgh."
      : "Hello Mellokit"
  );
  const [shift, setShift] = useState(3);
  const [keyStr, setKeyStr] = useState("MELLO");

  let output = "";
  if (tool.mode === "pii-redact") {
    output = text
      .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, "[EMAIL_REDACTED]")
      .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, "[IP_REDACTED]")
      .replace(/\b\d{3}[-.\s]?\d{3}[-.\s]?\d{4}\b/g, "[PHONE_REDACTED]")
      .replace(/\b(?:sk|pk)_(?:live|test)_[A-Za-z0-9]{10,}\b/g, "[API_KEY_REDACTED]");
  } else if (tool.mode === "basic-auth") {
    output = `Authorization: Basic ${btoa(`${text}:${keyStr}`)}`;
  } else if (tool.mode === "csp") {
    output = `Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none';`;
  } else {
    const c = (tool.config?.cipher as string) || "caesar";
    if (c === "base32") output = base32Encode(text);
    else if (c === "hex") output = hex(new TextEncoder().encode(text));
    else if (c === "atbash") {
      output = text.replace(/[a-zA-Z]/g, (ch) => {
        const base = ch <= "Z" ? 65 : 97;
        return String.fromCharCode(base + (25 - (ch.charCodeAt(0) - base)));
      });
    } else if (c === "vigenere") {
      const k = keyStr.toUpperCase().replace(/[^A-Z]/g, "") || "A";
      let ki = 0;
      output = text.replace(/[a-zA-Z]/g, (ch) => {
        const base = ch <= "Z" ? 65 : 97;
        const s = k.charCodeAt(ki++ % k.length) - 65;
        return String.fromCharCode(((ch.charCodeAt(0) - base + s) % 26) + base);
      });
    } else {
      output = text.replace(/[a-zA-Z]/g, (ch) => {
        const base = ch <= "Z" ? 65 : 97;
        return String.fromCharCode(((ch.charCodeAt(0) - base + shift + 26) % 26) + base);
      });
    }
  }

  return (
    <div className={styles.pane}>
      {tool.mode === "basic-auth" ? (
        <div className={styles.fieldRow}>
          <div><label className="mk-label">Username</label><input className="mk-input" value={text} onChange={(e) => setText(e.target.value)} /></div>
          <div><label className="mk-label">Password</label><input type="password" className="mk-input" value={keyStr} onChange={(e) => setKeyStr(e.target.value)} /></div>
        </div>
      ) : tool.mode !== "csp" ? (
        <>
          <textarea className={`${styles.editorArea} ${styles["editorArea--mono"]}`} style={{ minHeight: 140 }} value={text} onChange={(e) => setText(e.target.value)} />
          {tool.config?.cipher === "caesar" && (
            <div><label className="mk-label">Shift: {shift}</label><input type="range" className="mk-range" min={1} max={25} value={shift} onChange={(e) => setShift(Number(e.target.value))} /></div>
          )}
          {tool.config?.cipher === "vigenere" && (
            <div><label className="mk-label">Keyword</label><input className="mk-input" value={keyStr} onChange={(e) => setKeyStr(e.target.value)} /></div>
          )}
        </>
      ) : null}
      <div className={styles.panelCard}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span className="mk-section-title"><ShieldCheck size={12} style={{ display: "inline", marginRight: 5 }} />Output</span>
          <button type="button" className="mk-btn mk-btn--primary mk-btn--sm" onClick={() => copy(output)}><Copy size={12} /> Copy</button>
        </div>
        <pre className="mk-code-block">{output}</pre>
      </div>
    </div>
  );
}
