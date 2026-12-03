import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const PORT = 3199;
const BASE = `http://127.0.0.1:${PORT}`;
const CHROME = process.env.CHROME_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const SHOT_DIR = process.env.SHOT_DIR || path.join(os.tmpdir(), "mellokit-e2e-shots");

fs.mkdirSync(SHOT_DIR, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForUrl(url, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {}
    await sleep(300);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.listeners = new Map();
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener("open", resolve);
      this.ws.addEventListener("error", reject);
    });
    this.ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else if (msg.method && this.listeners.has(msg.method)) {
        for (const fn of this.listeners.get(msg.method)) fn(msg.params);
      }
    });
  }
  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, []);
    this.listeners.get(method).push(fn);
  }
  async send(method, params = {}) {
    await this.ready;
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  close() {
    this.ws.close();
  }
}

async function main() {
  // 1. Start Next.js production server
  const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], {
    cwd: process.cwd(),
    stdio: "pipe",
  });
  let serverErr = "";
  server.stderr.on("data", (d) => (serverErr += String(d)));

  const userDataDir = path.join(process.cwd(), ".tmp-chrome-e2e");
  fs.rmSync(userDataDir, { recursive: true, force: true });

  const chrome = spawn(
    CHROME,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-sandbox",
      "--remote-debugging-port=9229",
      `--user-data-dir=${userDataDir}`,
      "about:blank",
    ],
    { stdio: "ignore" }
  );

  try {
    await waitForUrl(BASE, 25000);
    await waitForUrl("http://127.0.0.1:9229/json/list", 15000);

    const targets = await (await fetch("http://127.0.0.1:9229/json/list")).json();
    const pageTarget = targets.find((t) => t.type === "page") || targets[0];
    const cdp = new CdpClient(pageTarget.webSocketDebuggerUrl);

    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Log.enable");
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: 1440,
      height: 920,
      deviceScaleFactor: 1,
      mobile: false,
    });

    const errors = [];
    let currentRoute = "";

    cdp.on("Runtime.exceptionThrown", (p) => {
      errors.push(`[EXCEPTION ${currentRoute}] ${p.exceptionDetails?.text || ""} ${p.exceptionDetails?.exception?.description || ""}`);
    });
    cdp.on("Runtime.consoleAPICalled", (p) => {
      if (p.type === "error") {
        const txt = (p.args || []).map((a) => a.value ?? a.description ?? "").join(" ");
        errors.push(`[CONSOLE.ERROR ${currentRoute}] ${txt}`);
      }
    });

    const evalJs = async (expr) => {
      const res = await cdp.send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
      return res.result?.value;
    };

    const goto = async (route, waitMs = 900) => {
      currentRoute = route;
      await cdp.send("Page.navigate", { url: `${BASE}${route}` });
      await sleep(waitMs);
    };

    const routes = [
      "/",
      "/tools/pdf-editor",
      "/tools/docx-editor",
      "/tools/gpa-calculator",
      "/tools/apa-citation-generator",
      "/tools/image-compressor",
      "/tools/image-cropper",
      "/tools/image-redact",
      "/tools/json-studio",
      "/tools/csv-profiler",
      "/tools/csv-pivot-table",
      "/tools/css-text-shadow",
      "/tools/svg-blob-generator",
      "/tools/type-scale-generator",
      "/tools/invoice-generator",
      "/tools/password-generator",
      "/tools/qr-code-generator",
      "/tools/zip-creator",
      "/tools/audio-waveform-visualizer",
      "/tools/length-converter",
      "/tools/word-counter",
    ];

    const summary = [];

    for (const r of routes) {
      await goto(r, 850);
      const info = await evalJs(`(() => ({
        title: document.title,
        h1: document.querySelector("h1")?.textContent?.trim() || "",
        overflow: document.documentElement.scrollWidth > window.innerWidth + 2,
        skipLink: !!document.querySelector(".mk-skip-link"),
        textLen: document.body.innerText.trim().length
      }))()`);
      summary.push({ route: r, ...info });
    }

    // Interactive Test 1: PDF Editor — click "Try Interactive Sample" & screenshot!
    await goto("/tools/pdf-editor", 1000);
    const clickedSample = await evalJs(`(() => {
      const btn = [...document.querySelectorAll("button")].find(b => b.textContent && b.textContent.includes("Try Interactive Sample"));
      if (btn) { btn.click(); return true; }
      return false;
    })()`);
    await sleep(2200);
    const pdfState = await evalJs(`(() => ({
      clickedSample: ${JSON.stringify(clickedSample)},
      hasCanvas: !!document.querySelector("canvas"),
      toolbarButtons: document.querySelectorAll('[role="toolbar"] button').length,
      thumbButtons: document.querySelectorAll('[aria-label^="Page "]').length
    }))()`);
    const pdfShot = await cdp.send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(path.join(SHOT_DIR, "v4-pdf-editor-loaded.png"), Buffer.from(pdfShot.data, "base64"));

    // Interactive Test 2: DOCX Editor — verify ruler, outline, ribbon, templates & screenshot!
    await goto("/tools/docx-editor", 1100);
    const docxState = await evalJs(`(() => ({
      toolbarButtons: document.querySelectorAll('[role="toolbar"] button').length,
      outlineItems: document.querySelectorAll('[aria-label="Headings outline"] button').length,
      hasPaper: !!document.querySelector('[aria-label="Word document page canvas"]'),
      wordText: document.body.innerText.includes("Words") && document.body.innerText.includes("US Letter")
    }))()`);
    const docxShot = await cdp.send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(path.join(SHOT_DIR, "v4-docx-editor.png"), Buffer.from(docxShot.data, "base64"));

    // Interactive Test 3: Client-side navigation between two tools sharing StudentEngine (tests key={tool.slug} fix!)
    await goto("/tools/gpa-calculator", 900);
    const navClicked = await evalJs(`(() => {
      const link = [...document.querySelectorAll("a")].find(a => a.getAttribute("href") === "/tools/apa-citation-generator");
      if (link) { link.click(); return true; }
      return false;
    })()`);
    await sleep(1000);
    const afterClientNav = await evalJs(`({ path: location.pathname, h1: document.querySelector("h1")?.textContent?.trim() || "" })`);

    // Interactive Test 4: Mobile viewport overflow check (390x844) on Home, PDF Editor, DOCX Editor
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });
    const mobileChecks = [];
    for (const r of ["/", "/tools/pdf-editor", "/tools/docx-editor"]) {
      await goto(r, 900);
      const ov = await evalJs(`({ scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth })`);
      mobileChecks.push({ route: r, ...ov, ok: ov.scrollW <= ov.innerW + 2 });
    }

    console.log("=== E2E VERIFICATION REPORT ===");
    console.log(`Checked ${summary.length} routes across all 15 engines.`);
    const overflowDesktop = summary.filter((s) => s.overflow);
    console.log(`Desktop overflow routes: ${overflowDesktop.length}`, overflowDesktop.map((s) => s.route));
    console.log(`PDF Editor interactive check:`, pdfState);
    console.log(`DOCX Editor interactive check:`, docxState);
    console.log(`Client-side same-engine nav check:`, { navClicked, ...afterClientNav });
    console.log(`Mobile (390px) checks:`, mobileChecks);
    console.log(`Total console/runtime errors: ${errors.length}`);
    if (errors.length) {
      console.error(errors.join("\n"));
      process.exitCode = 1;
    }

    cdp.close();
  } finally {
    chrome.kill();
    server.kill();
    await sleep(400);
    fs.rmSync(userDataDir, { recursive: true, force: true });
    if (serverErr.trim()) console.error("Server stderr:", serverErr.slice(0, 400));
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
