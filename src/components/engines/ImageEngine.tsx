"use client";

import React, { useEffect, useRef, useState } from "react";
import JSZip from "jszip";
import { Copy, Download, Upload } from "lucide-react";
import type { ToolDefinition } from "@/types/tool";
import { useMellokit } from "@/context/MellokitContext";
import { downloadBlob, formatBytes } from "@/lib/storage";
import styles from "./EngineWorkspace.module.scss";

function loadImage(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (e) => {
      URL.revokeObjectURL(url);
      reject(e);
    };
    img.src = url;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Canvas export failed"))),
      mime,
      quality
    );
  });
}

export function ImageEngine({ tool }: { tool: ToolDefinition }) {
  const { notify, addTrayFile, consumePendingFile, setStatusText } = useMellokit();
  const [files, setFiles] = useState<File[]>([]);
  const [imgEl, setImgEl] = useState<HTMLImageElement | null>(null);
  const [dragging, setDragging] = useState(false);

  // Controls
  const [format, setFormat] = useState<string>((tool.config?.targetFormat as string) || (tool.config?.format as string) || "image/webp");
  const [quality, setQuality] = useState<number>(Number(tool.config?.quality ?? 0.85));
  const [width, setWidth] = useState<number>(Number(tool.config?.width ?? 0));
  const [height, setHeight] = useState<number>(Number(tool.config?.height ?? 0));
  const [lockRatio, setLockRatio] = useState(true);
  const [brightness, setBrightness] = useState(Number(tool.config?.brightness ?? 100));
  const [contrast, setContrast] = useState(Number(tool.config?.contrast ?? 100));
  const [saturate, setSaturate] = useState(Number(tool.config?.saturate ?? 100));
  const [grayscale, setGrayscale] = useState(Number(tool.config?.grayscale ?? 0));
  const [sepia, setSepia] = useState(Number(tool.config?.sepia ?? 0));
  const [invert, setInvert] = useState(Number(tool.config?.invert ?? 0));
  const [blur, setBlur] = useState(Number(tool.config?.blur ?? 0));
  const [hue, setHue] = useState(Number(tool.config?.hue ?? 0));
  const [rotate, setRotate] = useState(0);
  const [flipH, setFlipH] = useState(Boolean(tool.config?.flipH));
  const [flipV, setFlipV] = useState(Boolean(tool.config?.flipV));
  const [watermark, setWatermark] = useState("MELLOKIT");
  const [memeTop, setMemeTop] = useState("WHEN YOUR FILES");
  const [memeBottom, setMemeBottom] = useState("NEVER LEAVE THE BROWSER");
  const [padding, setPadding] = useState(tool.mode === "screenshot-studio" ? 48 : Number(tool.config?.borderWidth ?? 24));
  const [radius, setRadius] = useState(tool.mode === "rounded" || tool.mode === "screenshot-studio" ? 20 : 0);
  const [bgColor, setBgColor] = useState((tool.config?.bg as string) || "#18181b");
  const [pixelSize, setPixelSize] = useState(12);
  const [outSize, setOutSize] = useState<number | null>(null);
  const [palette, setPalette] = useState<string[]>([]);
  const [b64Text, setB64Text] = useState("");
  const [splitRows, setSplitRows] = useState(Number(tool.config?.rows ?? 3));
  const [splitCols, setSplitCols] = useState(Number(tool.config?.cols ?? 3));
  const [cropAspect, setCropAspect] = useState<"free" | "1:1" | "16:9" | "4:3" | "9:16">("1:1");
  const [joinDir, setJoinDir] = useState<"horizontal" | "vertical">("horizontal");
  const [allImgs, setAllImgs] = useState<HTMLImageElement[]>([]);
  const [redactBoxes, setRedactBoxes] = useState<{ x: number; y: number; w: number; h: number }[]>([]);
  const [redactDrag, setRedactDrag] = useState<{ sx: number; sy: number; cx: number; cy: number } | null>(null);
  const [studioBgIdx, setStudioBgIdx] = useState(0);
  const [showWindowFrame, setShowWindowFrame] = useState(true);

  const STUDIO_GRADIENTS: [string, string, string, string][] = [
    ["Indigo", "#1e3a8a", "#4f46e5", "#ec4899"],
    ["Ocean", "#0f766e", "#0284c7", "#38bdf8"],
    ["Sunset", "#ea580c", "#e11d48", "#9333ea"],
    ["Mint", "#047857", "#10b981", "#6ee7b7"],
    ["Midnight", "#09090b", "#1e1b4b", "#312e81"],
    ["Warm Paper", "#fef3c7", "#fde68a", "#fca5a5"],
  ];

  const loadSampleImage = async () => {
    const c = document.createElement("canvas");
    c.width = 1200;
    c.height = 760;
    const ctx = c.getContext("2d")!;
    const bg = ctx.createLinearGradient(0, 0, 1200, 760);
    bg.addColorStop(0, "#fbf9f5");
    bg.addColorStop(1, "#eef2ff");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 1200, 760);
    // Warm editorial sample dashboard card
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "#e2dacb";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(70, 70, 1060, 620, 24);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#4f46e5";
    ctx.font = "700 44px sans-serif";
    ctx.fillText("Mellokit Local Image Studio", 120, 165);
    ctx.fillStyle = "#57534e";
    ctx.font = "400 24px sans-serif";
    ctx.fillText("Try filters, crop, compress, redact, or frame screenshots — 100% in your browser.", 120, 212);
    const colors = ["#4f46e5", "#ec4899", "#059669", "#f97316"];
    colors.forEach((col, i) => {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.roundRect(120 + i * 245, 270, 220, 180, 18);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.font = "700 32px sans-serif";
      ctx.fillText(`${94 - i * 8}%`, 150 + i * 245, 365);
      ctx.font = "500 18px sans-serif";
      ctx.fillText(["Speed", "Privacy", "Clarity", "Local"][i], 150 + i * 245, 405);
    });
    ctx.fillStyle = "#f5f1e8";
    ctx.beginPath();
    ctx.roundRect(120, 490, 955, 140, 16);
    ctx.fill();
    ctx.fillStyle = "#1c1917";
    ctx.font = "600 22px monospace";
    ctx.fillText("export const privacy = { uploads: 0, localOnly: true };", 156, 568);
    const blob = await canvasToBlob(c, "image/png", 1);
    const f = new File([blob], "mellokit-sample.png", { type: "image/png" });
    await loadFiles([f]);
  };

  const canvasRef = useRef<HTMLCanvasElement>(null);

  const loadFiles = async (list: FileList | File[]) => {
    const arr = Array.from(list).filter((f) => f.type.startsWith("image/") || /\.(png|jpe?g|webp|svg|gif|bmp)$/i.test(f.name));
    if (!arr.length) {
      notify("Please select an image file");
      return;
    }
    setFiles(arr);
    const loadedImgs = await Promise.all(arr.map((f) => loadImage(f)));
    setAllImgs(loadedImgs);
    const img = loadedImgs[0];
    setImgEl(img);
    setRedactBoxes([]);
    if (!tool.config?.width) setWidth(img.naturalWidth);
    if (!tool.config?.height) setHeight(img.naturalHeight);
    setStatusText(`Loaded ${arr[0].name} (${img.naturalWidth}×${img.naturalHeight})${arr.length > 1 ? ` + ${arr.length - 1} more` : ""}`);

    if (tool.mode === "to-base64") {
      const reader = new FileReader();
      reader.onload = () => setB64Text(String(reader.result || ""));
      reader.readAsDataURL(arr[0]);
    }
    if (tool.mode === "palette") {
      const c = document.createElement("canvas");
      c.width = 48; c.height = 48;
      const ctx = c.getContext("2d")!;
      ctx.drawImage(img, 0, 0, 48, 48);
      const data = ctx.getImageData(0, 0, 48, 48).data;
      const buckets = new Map<string, number>();
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] < 128) continue;
        const r = Math.round(data[i] / 24) * 24;
        const g = Math.round(data[i + 1] / 24) * 24;
        const b = Math.round(data[i + 2] / 24) * 24;
        const hex = `#${[r, g, b].map((v) => Math.min(255, v).toString(16).padStart(2, "0")).join("")}`;
        buckets.set(hex, (buckets.get(hex) || 0) + 1);
      }
      setPalette([...buckets.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map((e) => e[0]));
    }
  };

  useEffect(() => {
    const f = consumePendingFile();
    if (f) void loadFiles([f]);
  }, [consumePendingFile]);

  // Render preview onto canvas
  useEffect(() => {
    if (!imgEl || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d")!;

    // Dedicated Join / Stitch multi-image renderer
    if (tool.mode === "join" && allImgs.length > 1) {
      if (joinDir === "horizontal") {
        const maxH = Math.max(...allImgs.map((im) => im.naturalHeight));
        const totalW = allImgs.reduce((sum, im) => sum + Math.round((im.naturalWidth * maxH) / im.naturalHeight), 0);
        canvas.width = totalW;
        canvas.height = maxH;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        let x = 0;
        for (const im of allImgs) {
          const w = Math.round((im.naturalWidth * maxH) / im.naturalHeight);
          ctx.drawImage(im, x, 0, w, maxH);
          x += w;
        }
      } else {
        const maxW = Math.max(...allImgs.map((im) => im.naturalWidth));
        const totalH = allImgs.reduce((sum, im) => sum + Math.round((im.naturalHeight * maxW) / im.naturalWidth), 0);
        canvas.width = maxW;
        canvas.height = totalH;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        let y = 0;
        for (const im of allImgs) {
          const h = Math.round((im.naturalHeight * maxW) / im.naturalWidth);
          ctx.drawImage(im, 0, y, maxW, h);
          y += h;
        }
      }
      void canvasToBlob(canvas, format, quality).then((b) => setOutSize(b.size)).catch(() => {});
      return;
    }

    // Dedicated Aspect-Ratio Center Crop renderer
    if (tool.mode === "crop" && cropAspect !== "free") {
      const [rw, rh] = cropAspect.split(":").map(Number);
      const targetRatio = rw / rh;
      const srcRatio = imgEl.naturalWidth / imgEl.naturalHeight;
      let sw = imgEl.naturalWidth;
      let sh = imgEl.naturalHeight;
      if (srcRatio > targetRatio) sw = Math.round(sh * targetRatio);
      else sh = Math.round(sw / targetRatio);
      const sx = Math.round((imgEl.naturalWidth - sw) / 2);
      const sy = Math.round((imgEl.naturalHeight - sh) / 2);
      canvas.width = sw;
      canvas.height = sh;
      ctx.clearRect(0, 0, sw, sh);
      ctx.drawImage(imgEl, sx, sy, sw, sh, 0, 0, sw, sh);
      void canvasToBlob(canvas, format, quality).then((b) => setOutSize(b.size)).catch(() => {});
      return;
    }

    const targetW = Math.max(1, width || imgEl.naturalWidth);
    const targetH = Math.max(1, height || imgEl.naturalHeight);

    const isRotated = rotate % 180 !== 0;
    const pad = tool.mode === "screenshot-studio" || tool.mode === "border" ? padding : 0;
    canvas.width = (isRotated ? targetH : targetW) + pad * 2;
    canvas.height = (isRotated ? targetW : targetH) + pad * 2;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (tool.mode === "screenshot-studio") {
      const [, c1, c2, c3] = STUDIO_GRADIENTS[studioBgIdx] || STUDIO_GRADIENTS[0];
      const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
      grad.addColorStop(0, c1);
      grad.addColorStop(0.5, c2);
      grad.addColorStop(1, c3);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      // Soft window drop shadow behind screenshot
      ctx.save();
      ctx.shadowColor = "rgba(15, 23, 42, 0.35)";
      ctx.shadowBlur = Math.max(16, pad * 0.7);
      ctx.shadowOffsetY = Math.max(8, pad * 0.25);
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.roundRect(pad, pad, canvas.width - pad * 2, canvas.height - pad * 2, Math.min(radius, 48));
      ctx.fill();
      ctx.restore();
    } else if (tool.mode === "border" || format === "image/jpeg") {
      ctx.fillStyle = bgColor || "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    ctx.save();
    if (tool.mode === "circle-crop") {
      const d = Math.min(canvas.width, canvas.height);
      canvas.width = d; canvas.height = d;
      ctx.beginPath();
      ctx.arc(d / 2, d / 2, d / 2, 0, Math.PI * 2);
      ctx.clip();
    } else if (radius > 0) {
      const x = pad, y = pad, w = canvas.width - pad * 2, h = canvas.height - pad * 2;
      const r = Math.min(radius, w / 2, h / 2);
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, r);
      ctx.clip();
    }

    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((rotate * Math.PI) / 180);
    ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
    ctx.filter = `brightness(${brightness}%) contrast(${contrast}%) saturate(${saturate}%) grayscale(${grayscale}%) sepia(${sepia}%) invert(${invert}%) blur(${blur}px) hue-rotate(${hue}deg)`;

    if (tool.mode === "pixelate") {
      ctx.imageSmoothingEnabled = false;
      const small = document.createElement("canvas");
      small.width = Math.max(1, Math.round(targetW / pixelSize));
      small.height = Math.max(1, Math.round(targetH / pixelSize));
      small.getContext("2d")!.drawImage(imgEl, 0, 0, small.width, small.height);
      ctx.drawImage(small, -targetW / 2, -targetH / 2, targetW, targetH);
    } else {
      if (tool.mode === "pixel-upscale") ctx.imageSmoothingEnabled = false;
      ctx.drawImage(imgEl, -targetW / 2, -targetH / 2, targetW, targetH);
    }
    ctx.restore();

    if (tool.mode === "watermark" && watermark) {
      ctx.save();
      ctx.font = `700 ${Math.max(20, Math.round(canvas.width * 0.055))}px sans-serif`;
      ctx.fillStyle = "rgba(255,255,255,0.55)";
      ctx.textAlign = "center";
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate(-Math.PI / 6);
      ctx.fillText(watermark, 0, 0);
      ctx.restore();
    }

    if (tool.mode === "meme") {
      ctx.save();
      const fs = Math.max(22, Math.round(canvas.width * 0.07));
      ctx.font = `900 ${fs}px Impact, sans-serif`;
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = "#000000";
      ctx.lineWidth = Math.max(3, fs * 0.12);
      ctx.textAlign = "center";
      ctx.strokeText(memeTop.toUpperCase(), canvas.width / 2, fs + 14);
      ctx.fillText(memeTop.toUpperCase(), canvas.width / 2, fs + 14);
      ctx.strokeText(memeBottom.toUpperCase(), canvas.width / 2, canvas.height - 20);
      ctx.fillText(memeBottom.toUpperCase(), canvas.width / 2, canvas.height - 20);
      ctx.restore();
    }

    if (tool.mode === "screenshot-studio" && showWindowFrame) {
      const barH = Math.max(28, Math.round(canvas.height * 0.042));
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(pad, pad, canvas.width - pad * 2, canvas.height - pad * 2, Math.min(radius, 48));
      ctx.clip();
      ctx.fillStyle = "rgba(255,255,255,0.92)";
      ctx.fillRect(pad, pad, canvas.width - pad * 2, barH);
      const dotY = pad + barH / 2;
      const dotR = Math.max(4.5, barH * 0.19);
      ["#ef4444", "#f59e0b", "#10b981"].forEach((col, i) => {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(pad + 18 + i * (dotR * 3.1), dotY, dotR, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.restore();
    }

    if (tool.mode === "redact") {
      ctx.fillStyle = "#0a0a0a";
      for (const box of redactBoxes) {
        ctx.fillRect(box.x * canvas.width, box.y * canvas.height, box.w * canvas.width, box.h * canvas.height);
      }
      if (redactDrag) {
        const rx = Math.min(redactDrag.sx, redactDrag.cx) * canvas.width;
        const ry = Math.min(redactDrag.sy, redactDrag.cy) * canvas.height;
        const rw = Math.abs(redactDrag.cx - redactDrag.sx) * canvas.width;
        const rh = Math.abs(redactDrag.cy - redactDrag.sy) * canvas.height;
        ctx.fillStyle = "rgba(10, 10, 10, 0.85)";
        ctx.fillRect(rx, ry, rw, rh);
        ctx.strokeStyle = "#ef4444";
        ctx.lineWidth = 2;
        ctx.strokeRect(rx, ry, rw, rh);
      }
    }

    void canvasToBlob(canvas, format, quality).then((b) => setOutSize(b.size)).catch(() => {});
  }, [imgEl, allImgs, joinDir, cropAspect, redactBoxes, redactDrag, studioBgIdx, showWindowFrame, width, height, brightness, contrast, saturate, grayscale, sepia, invert, blur, hue, rotate, flipH, flipV, format, quality, padding, radius, bgColor, watermark, memeTop, memeBottom, pixelSize, tool.mode]);

  // Base64 -> Image mode (no file drop needed)
  if (tool.mode === "from-base64") {
    return (
      <div className={styles.pane}>
        <label className="mk-label">Paste Base64 or data:image/... URI</label>
        <textarea className={`${styles.editorArea} ${styles["editorArea--mono"]}`} style={{ minHeight: 120 }} value={b64Text} onChange={(e) => setB64Text(e.target.value)} placeholder="data:image/png;base64,iVBORw0KGgo..." />
        {b64Text.trim() && (
          <div className={styles.previewStage}>
            <img src={b64Text.startsWith("data:") ? b64Text : `data:image/png;base64,${b64Text}`} alt="Decoded preview" />
          </div>
        )}
      </div>
    );
  }

  const exportSingle = async () => {
    if (!canvasRef.current) return;
    const ext = format.split("/")[1] === "jpeg" ? "jpg" : format.split("/")[1] || "png";
    const blob = await canvasToBlob(canvasRef.current, format, quality);
    const name = `${(files[0]?.name || "mellokit").replace(/\.[^.]+$/, "")}-${tool.slug}.${ext}`;
    await addTrayFile(blob, name, tool.slug);
    downloadBlob(blob, name);
    notify(`Saved ${name} (${formatBytes(blob.size)})`);
  };

  const exportSpecialZip = async () => {
    if (!imgEl) return;
    const zip = new JSZip();
    if (tool.mode === "favicon-pack") {
      for (const sz of [16, 32, 48, 180, 192, 512]) {
        const c = document.createElement("canvas");
        c.width = sz; c.height = sz;
        c.getContext("2d")!.drawImage(imgEl, 0, 0, sz, sz);
        zip.file(`icon-${sz}x${sz}.png`, await canvasToBlob(c, "image/png", 1));
      }
    } else if (tool.mode === "split") {
      const tileW = Math.floor(imgEl.naturalWidth / splitCols);
      const tileH = Math.floor(imgEl.naturalHeight / splitRows);
      for (let r = 0; r < splitRows; r++) {
        for (let c = 0; c < splitCols; c++) {
          const cv = document.createElement("canvas");
          cv.width = tileW; cv.height = tileH;
          cv.getContext("2d")!.drawImage(imgEl, c * tileW, r * tileH, tileW, tileH, 0, 0, tileW, tileH);
          zip.file(`tile-r${r + 1}-c${c + 1}.png`, await canvasToBlob(cv, "image/png", 1));
        }
      }
    } else {
      // Batch compress/resize/convert
      const ext = format.split("/")[1] === "jpeg" ? "jpg" : format.split("/")[1] || "webp";
      for (const f of files) {
        const im = await loadImage(f);
        const cv = document.createElement("canvas");
        cv.width = width || im.naturalWidth;
        cv.height = height || im.naturalHeight;
        cv.getContext("2d")!.drawImage(im, 0, 0, cv.width, cv.height);
        zip.file(`${f.name.replace(/\.[^.]+$/, "")}.${ext}`, await canvasToBlob(cv, format, quality));
      }
    }
    const zipBlob = await zip.generateAsync({ type: "blob" });
    await addTrayFile(zipBlob, `${tool.slug}.zip`, tool.slug);
    downloadBlob(zipBlob, `${tool.slug}.zip`);
    notify("Downloaded ZIP archive locally");
  };

  if (!imgEl) {
    return (
      <div className={styles.dropCenter}>
        <div
          className={styles.dropBox}
          data-dragging={dragging}
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => { e.preventDefault(); setDragging(false); void loadFiles(e.dataTransfer.files); }}
        >
          <Upload size={28} style={{ color: "var(--accent-brand)" }} />
          <div className={styles.dropBoxTitle}>Drop {tool.mode === "batch" || tool.mode === "join" ? "images" : "an image"} here</div>
          <div className={styles.dropBoxSub}>PNG, JPG, WebP, SVG, or GIF. Processed 100% locally via HTML5 Canvas.</div>
          <div className={styles.toolbarGroup}>
            <label className="mk-btn mk-btn--primary mk-btn--lg" style={{ cursor: "pointer" }}>
              <Upload size={14} /> Choose Image{tool.mode === "batch" ? "s" : ""}
              <input type="file" accept="image/*" multiple={tool.mode === "batch" || tool.mode === "join"} className="sr-only" onChange={(e) => e.target.files && void loadFiles(e.target.files)} />
            </label>
            <button type="button" className="mk-btn mk-btn--lg" onClick={() => void loadSampleImage()}>
              Try Sample Image
            </button>
          </div>
        </div>
      </div>
    );
  }

  const getCanvasNormPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  return (
    <div className={styles.splitLayout}>
      <div className={styles.pane}>
        {tool.mode === "redact" && (
          <div className="mk-pill" style={{ alignSelf: "flex-start" }}>
            Click and drag directly over sensitive areas on the image to draw permanent black redaction boxes.
          </div>
        )}
        <div className={styles.previewStage}>
          <canvas
            ref={canvasRef}
            style={{ cursor: tool.mode === "redact" ? "crosshair" : "default" }}
            onPointerDown={(e) => {
              if (tool.mode !== "redact") return;
              const p = getCanvasNormPos(e);
              setRedactDrag({ sx: p.x, sy: p.y, cx: p.x, cy: p.y });
            }}
            onPointerMove={(e) => {
              if (tool.mode !== "redact" || !redactDrag) return;
              const p = getCanvasNormPos(e);
              setRedactDrag((d) => (d ? { ...d, cx: p.x, cy: p.y } : null));
            }}
            onPointerUp={() => {
              if (tool.mode !== "redact" || !redactDrag) return;
              const w = Math.abs(redactDrag.cx - redactDrag.sx);
              const h = Math.abs(redactDrag.cy - redactDrag.sy);
              if (w > 0.008 && h > 0.008) {
                setRedactBoxes((prev) => [
                  ...prev,
                  {
                    x: Math.min(redactDrag.sx, redactDrag.cx),
                    y: Math.min(redactDrag.sy, redactDrag.cy),
                    w,
                    h,
                  },
                ]);
              }
              setRedactDrag(null);
            }}
          />
        </div>

        {tool.mode === "inspector" && files[0] && (
          <div className={styles.panelCard}>
            <div className="mk-section-title">Image Metadata &amp; Resolution</div>
            <div className="mk-stat-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))" }}>
              <div className="mk-stat-box"><div className="mk-stat-box__label">Dimensions</div><div className="mk-stat-box__value" style={{ fontSize: 15 }}>{imgEl.naturalWidth} × {imgEl.naturalHeight}</div></div>
              <div className="mk-stat-box"><div className="mk-stat-box__label">Megapixels</div><div className="mk-stat-box__value" style={{ fontSize: 15 }}>{((imgEl.naturalWidth * imgEl.naturalHeight) / 1e6).toFixed(2)} MP</div></div>
              <div className="mk-stat-box"><div className="mk-stat-box__label">Aspect Ratio</div><div className="mk-stat-box__value" style={{ fontSize: 15 }}>{(imgEl.naturalWidth / Math.max(1, imgEl.naturalHeight)).toFixed(2)}:1</div></div>
              <div className="mk-stat-box"><div className="mk-stat-box__label">MIME Type</div><div className="mk-stat-box__value" style={{ fontSize: 14 }}>{files[0].type || "image"}</div></div>
            </div>
          </div>
        )}

        {tool.mode === "to-base64" && b64Text && (
          <div className={styles.panelCard}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span className="mk-section-title">Base64 Data URI</span>
              <button type="button" className="mk-btn mk-btn--primary mk-btn--sm" onClick={async () => { await navigator.clipboard.writeText(b64Text); notify("Copied Base64"); }}>
                <Copy size={12} /> Copy
              </button>
            </div>
            <pre className="mk-code-block" style={{ maxHeight: 160 }}>{b64Text.slice(0, 600)}...</pre>
          </div>
        )}

        {tool.mode === "palette" && palette.length > 0 && (
          <div className={styles.swatchGrid}>
            {palette.map((hex) => (
              <button key={hex} type="button" className={styles.swatch} onClick={async () => { await navigator.clipboard.writeText(hex); notify(`Copied ${hex}`); }}>
                <div className={styles.swatch__color} style={{ background: hex }} />
                <div className={styles.swatch__meta}>{hex}</div>
              </button>
            ))}
          </div>
        )}
      </div>

      <aside className={styles.inspector}>
        <div className="mk-stat-grid">
          <div className="mk-stat-box"><div className="mk-stat-box__label">Original</div><div className="mk-stat-box__value" style={{ fontSize: 14 }}>{formatBytes(files[0].size)}</div></div>
          <div className="mk-stat-box"><div className="mk-stat-box__label">Output Est.</div><div className="mk-stat-box__value" style={{ fontSize: 14 }}>{outSize ? formatBytes(outSize) : "—"}</div></div>
        </div>

        <div className={styles.fieldRow}>
          <div>
            <label className="mk-label">Width (px)</label>
            <input type="number" className="mk-input" value={width} onChange={(e) => { const w = Number(e.target.value) || 1; setWidth(w); if (lockRatio && imgEl) setHeight(Math.round((w * imgEl.naturalHeight) / imgEl.naturalWidth)); }} />
          </div>
          <div>
            <label className="mk-label">Height (px)</label>
            <input type="number" className="mk-input" value={height} onChange={(e) => setHeight(Number(e.target.value) || 1)} />
          </div>
        </div>

        <label style={{ display: "inline-flex", gap: 6, fontSize: 12 }}>
          <input type="checkbox" checked={lockRatio} onChange={(e) => setLockRatio(e.target.checked)} /> Lock aspect ratio
        </label>

        <div>
          <label className="mk-label">Output Format</label>
          <select className="mk-select" value={format} onChange={(e) => setFormat(e.target.value)}>
            <option value="image/webp">WebP (Smallest)</option>
            <option value="image/jpeg">JPG / JPEG</option>
            <option value="image/png">PNG (Lossless)</option>
          </select>
        </div>

        <div>
          <label className="mk-label">Quality: {Math.round(quality * 100)}%</label>
          <input type="range" className="mk-range" min={0.1} max={1} step={0.02} value={quality} onChange={(e) => setQuality(Number(e.target.value))} />
        </div>

        {tool.mode === "crop" && (
          <div>
            <label className="mk-label">Crop Aspect Ratio</label>
            <div className={styles.toolbarGroup}>
              {(["1:1", "16:9", "4:3", "9:16", "free"] as const).map((ratio) => (
                <button
                  key={ratio}
                  type="button"
                  className={`mk-btn mk-btn--sm ${cropAspect === ratio ? "mk-btn--primary" : ""}`}
                  onClick={() => setCropAspect(ratio)}
                >
                  {ratio}
                </button>
              ))}
            </div>
          </div>
        )}
        {tool.mode === "join" && (
          <div>
            <label className="mk-label">Stitch Direction ({allImgs.length} images)</label>
            <div className={styles.toolbarGroup}>
              <button type="button" className={`mk-btn mk-btn--sm ${joinDir === "horizontal" ? "mk-btn--primary" : ""}`} onClick={() => setJoinDir("horizontal")}>Side by Side</button>
              <button type="button" className={`mk-btn mk-btn--sm ${joinDir === "vertical" ? "mk-btn--primary" : ""}`} onClick={() => setJoinDir("vertical")}>Stacked Vertical</button>
            </div>
          </div>
        )}
        {tool.mode === "redact" && (
          <div className={styles.toolbarGroup}>
            <button type="button" className="mk-btn mk-btn--sm" onClick={() => setRedactBoxes((b) => b.slice(0, -1))} disabled={!redactBoxes.length}>Undo Box</button>
            <button type="button" className="mk-btn mk-btn--sm" onClick={() => setRedactBoxes([])} disabled={!redactBoxes.length}>Clear All ({redactBoxes.length})</button>
          </div>
        )}
        {tool.mode === "watermark" && (
          <div><label className="mk-label">Watermark Text</label><input className="mk-input" value={watermark} onChange={(e) => setWatermark(e.target.value)} /></div>
        )}
        {tool.mode === "meme" && (
          <>
            <div><label className="mk-label">Top Caption</label><input className="mk-input" value={memeTop} onChange={(e) => setMemeTop(e.target.value)} /></div>
            <div><label className="mk-label">Bottom Caption</label><input className="mk-input" value={memeBottom} onChange={(e) => setMemeBottom(e.target.value)} /></div>
          </>
        )}
        {tool.mode === "pixelate" && (
          <div><label className="mk-label">Block Size: {pixelSize}px</label><input type="range" className="mk-range" min={4} max={40} value={pixelSize} onChange={(e) => setPixelSize(Number(e.target.value))} /></div>
        )}
        {tool.mode === "split" && (
          <div className={styles.fieldRow}>
            <div><label className="mk-label">Rows</label><input type="number" className="mk-input" min={1} max={6} value={splitRows} onChange={(e) => setSplitRows(Number(e.target.value) || 1)} /></div>
            <div><label className="mk-label">Columns</label><input type="number" className="mk-input" min={1} max={6} value={splitCols} onChange={(e) => setSplitCols(Number(e.target.value) || 1)} /></div>
          </div>
        )}
        {(tool.mode === "screenshot-studio" || tool.mode === "border" || tool.mode === "rounded") && (
          <>
            {tool.mode === "screenshot-studio" && (
              <>
                <div>
                  <label className="mk-label">Backdrop Gradient</label>
                  <div className={styles.toolbarGroup}>
                    {STUDIO_GRADIENTS.map(([name, c1, , c3], idx) => (
                      <button
                        key={name}
                        type="button"
                        className={`mk-btn mk-btn--sm ${studioBgIdx === idx ? "mk-btn--primary" : ""}`}
                        onClick={() => setStudioBgIdx(idx)}
                      >
                        <span style={{ width: 10, height: 10, borderRadius: 99, background: `linear-gradient(135deg, ${c1}, ${c3})`, display: "inline-block" }} />
                        {name}
                      </button>
                    ))}
                  </div>
                </div>
                <label style={{ display: "inline-flex", gap: 6, fontSize: 12.5 }}>
                  <input type="checkbox" checked={showWindowFrame} onChange={(e) => setShowWindowFrame(e.target.checked)} /> macOS Window Bar
                </label>
              </>
            )}
            <div><label className="mk-label">Padding / Border: {padding}px</label><input type="range" className="mk-range" min={0} max={120} value={padding} onChange={(e) => setPadding(Number(e.target.value))} /></div>
            <div><label className="mk-label">Corner Radius: {radius}px</label><input type="range" className="mk-range" min={0} max={80} value={radius} onChange={(e) => setRadius(Number(e.target.value))} /></div>
          </>
        )}
        {tool.mode === "editor" && (
          <>
            <div>
              <label className="mk-label">1-Click Presets</label>
              <div className={styles.toolbarGroup}>
                <button type="button" className="mk-btn mk-btn--sm" onClick={() => { setBrightness(100); setContrast(100); setSaturate(100); setGrayscale(0); setSepia(0); setBlur(0); setHue(0); }}>Reset</button>
                <button type="button" className="mk-btn mk-btn--sm" onClick={() => { setBrightness(106); setContrast(114); setSaturate(135); setGrayscale(0); setSepia(0); }}>Vivid</button>
                <button type="button" className="mk-btn mk-btn--sm" onClick={() => { setBrightness(102); setContrast(122); setSaturate(0); setGrayscale(100); setSepia(0); }}>B&amp;W Film</button>
                <button type="button" className="mk-btn mk-btn--sm" onClick={() => { setBrightness(104); setContrast(96); setSaturate(88); setGrayscale(0); setSepia(38); }}>Vintage</button>
              </div>
            </div>
            <div><label className="mk-label">Brightness ({brightness}%)</label><input type="range" className="mk-range" min={30} max={200} value={brightness} onChange={(e) => setBrightness(Number(e.target.value))} /></div>
            <div><label className="mk-label">Contrast ({contrast}%)</label><input type="range" className="mk-range" min={30} max={200} value={contrast} onChange={(e) => setContrast(Number(e.target.value))} /></div>
            <div><label className="mk-label">Saturation ({saturate}%)</label><input type="range" className="mk-range" min={0} max={220} value={saturate} onChange={(e) => setSaturate(Number(e.target.value))} /></div>
            <div><label className="mk-label">Grayscale ({grayscale}%)</label><input type="range" className="mk-range" min={0} max={100} value={grayscale} onChange={(e) => setGrayscale(Number(e.target.value))} /></div>
            <div><label className="mk-label">Sepia ({sepia}%)</label><input type="range" className="mk-range" min={0} max={100} value={sepia} onChange={(e) => setSepia(Number(e.target.value))} /></div>
            <div><label className="mk-label">Blur ({blur}px)</label><input type="range" className="mk-range" min={0} max={14} value={blur} onChange={(e) => setBlur(Number(e.target.value))} /></div>
            <div className={styles.toolbarGroup}>
              <button type="button" className="mk-btn mk-btn--sm" onClick={() => setRotate((r) => (r + 90) % 360)}>Rotate 90°</button>
              <button type="button" className="mk-btn mk-btn--sm" onClick={() => setFlipH((f) => !f)}>Flip H</button>
              <button type="button" className="mk-btn mk-btn--sm" onClick={() => setFlipV((f) => !f)}>Flip V</button>
            </div>
          </>
        )}

        <div className={styles.divider} />
        {["favicon-pack", "split", "batch"].includes(tool.mode) ? (
          <button type="button" className="mk-btn mk-btn--primary" onClick={exportSpecialZip}>
            <Download size={14} /> Download ZIP Pack
          </button>
        ) : (
          <button type="button" className="mk-btn mk-btn--primary" onClick={exportSingle}>
            <Download size={14} /> Download Image
          </button>
        )}
        <button type="button" className="mk-btn mk-btn--ghost mk-btn--sm" onClick={() => { setImgEl(null); setFiles([]); }}>
          Choose Different File
        </button>
      </aside>
    </div>
  );
}
