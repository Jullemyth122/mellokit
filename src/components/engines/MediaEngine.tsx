"use client";

import React, { useEffect, useRef, useState } from "react";
import { Camera, Download, Mic, Pause, Play, Square, Upload, Volume2 } from "lucide-react";
import type { ToolDefinition } from "@/types/tool";
import { useMellokit } from "@/context/MellokitContext";
import { downloadBlob } from "@/lib/storage";
import styles from "./EngineWorkspace.module.scss";

function encodeWav(buffer: AudioBuffer): Blob {
  const numCh = buffer.numberOfChannels;
  const len = buffer.length * numCh * 2;
  const out = new ArrayBuffer(44 + len);
  const view = new DataView(out);
  const writeStr = (off: number, s: string) => { for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + len, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numCh, true);
  view.setUint32(24, buffer.sampleRate, true);
  view.setUint32(28, buffer.sampleRate * numCh * 2, true);
  view.setUint16(32, numCh * 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, len, true);
  let offset = 44;
  for (let i = 0; i < buffer.length; i++) {
    for (let ch = 0; ch < numCh; ch++) {
      const sample = Math.max(-1, Math.min(1, buffer.getChannelData(ch)[i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }
  return new Blob([out], { type: "audio/wav" });
}

export function MediaEngine({ tool }: { tool: ToolDefinition }) {
  const { notify, addTrayFile, consumePendingFile } = useMellokit();

  // 1. Tone Generator
  if (tool.mode === "tone") {
    const [freq, setFreq] = useState(440);
    const [wave, setWave] = useState<OscillatorType>("sine");
    const [playing, setPlaying] = useState(false);
    const ctxRef = useRef<AudioContext | null>(null);
    const oscRef = useRef<OscillatorNode | null>(null);

    const toggle = () => {
      if (playing) {
        oscRef.current?.stop();
        void ctxRef.current?.close();
        setPlaying(false);
      } else {
        const ctx = new AudioContext();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = wave;
        osc.frequency.value = freq;
        gain.gain.value = 0.2;
        osc.connect(gain).connect(ctx.destination);
        osc.start();
        ctxRef.current = ctx;
        oscRef.current = osc;
        setPlaying(true);
      }
    };
    useEffect(() => {
      if (oscRef.current) { oscRef.current.frequency.value = freq; oscRef.current.type = wave; }
    }, [freq, wave]);
    useEffect(() => () => { oscRef.current?.stop(); void ctxRef.current?.close(); }, []);

    return (
      <div className={styles.pane}>
        <div className={styles.resultHero}>
          <div className={styles.resultBig}>{freq} Hz</div>
          <div className={styles.resultSub}>Waveform: {wave}</div>
        </div>
        <input type="range" className="mk-range" min={60} max={2000} value={freq} onChange={(e) => setFreq(Number(e.target.value))} />
        <div className={styles.toolbarGroup}>
          {(["sine", "square", "triangle", "sawtooth"] as OscillatorType[]).map((w) => (
            <button key={w} type="button" className="mk-btn mk-btn--sm" onClick={() => setWave(w)}>{w}</button>
          ))}
          <button type="button" className="mk-btn mk-btn--primary" onClick={toggle}>
            {playing ? <Pause size={14} /> : <Play size={14} />} {playing ? "Stop Tone" : "Play Tone"}
          </button>
        </div>
      </div>
    );
  }

  // 2. Metronome & Tap BPM
  if (tool.mode === "metronome") {
    const [bpm, setBpm] = useState(120);
    const [on, setOn] = useState(false);
    const tapsRef = useRef<number[]>([]);

    useEffect(() => {
      if (!on) return;
      const ctx = new AudioContext();
      const id = setInterval(() => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.frequency.value = 880;
        g.gain.setValueAtTime(0.25, ctx.currentTime);
        g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.05);
        osc.connect(g).connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.05);
      }, (60 / bpm) * 1000);
      return () => { clearInterval(id); void ctx.close(); };
    }, [on, bpm]);

    const handleTap = () => {
      const now = Date.now();
      tapsRef.current = [...tapsRef.current.filter((t) => now - t < 3000), now];
      if (tapsRef.current.length >= 2) {
        const diffs = tapsRef.current.slice(1).map((t, i) => t - tapsRef.current[i]);
        const avg = diffs.reduce((a, b) => a + b, 0) / diffs.length;
        setBpm(Math.max(40, Math.min(240, Math.round(60000 / avg))));
      }
    };

    return (
      <div className={styles.pane} style={{ alignItems: "center", textAlign: "center", padding: 36 }}>
        <div style={{ fontSize: 64, fontWeight: 700, fontFamily: "var(--font-mono)" }}>{bpm} BPM</div>
        <input type="range" className="mk-range" style={{ maxWidth: 340 }} min={40} max={240} value={bpm} onChange={(e) => setBpm(Number(e.target.value))} />
        <div className={styles.toolbarGroup}>
          <button type="button" className="mk-btn mk-btn--primary mk-btn--lg" onClick={() => setOn((v) => !v)}>{on ? "Stop" : "Start Metronome"}</button>
          <button type="button" className="mk-btn mk-btn--lg" onClick={handleTap}>Tap Tempo</button>
        </div>
      </div>
    );
  }

  // 3. Ambient Noise Generator (Brown / Pink / White)
  if (tool.mode === "noise") {
    const [kind, setKind] = useState<"brown" | "pink" | "white">("brown");
    const [on, setOn] = useState(false);
    const ctxRef = useRef<AudioContext | null>(null);
    const toggle = () => {
      if (on) { void ctxRef.current?.close(); ctxRef.current = null; setOn(false); return; }
      const ctx = new AudioContext();
      const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const data = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < data.length; i++) {
        const w = Math.random() * 2 - 1;
        if (kind === "white") data[i] = w * 0.25;
        else if (kind === "pink") { last = 0.9 * last + w * 0.1; data[i] = last * 0.8; }
        else { last = (last + 0.02 * w) / 1.02; data[i] = last * 2.2; }
      }
      const src = ctx.createBufferSource();
      src.buffer = buf; src.loop = true;
      src.connect(ctx.destination);
      src.start();
      ctxRef.current = ctx;
      setOn(true);
    };
    useEffect(() => () => { void ctxRef.current?.close(); }, []);
    return (
      <div className={styles.pane} style={{ alignItems: "center", padding: 36 }}>
        <div className="mk-tabs">
          {(["brown", "pink", "white"] as const).map((k) => (
            <button key={k} type="button" data-active={kind === k} onClick={() => { if (on) toggle(); setKind(k); }}>{k.toUpperCase()} NOISE</button>
          ))}
        </div>
        <button type="button" className="mk-btn mk-btn--primary mk-btn--lg" onClick={toggle}>
          <Volume2 size={15} /> {on ? "Stop Focus Noise" : `Play ${kind} noise`}
        </button>
      </div>
    );
  }

  // 4. Local Voice Recorder
  if (tool.mode === "recorder") {
    const [recording, setRecording] = useState(false);
    const [audioUrl, setAudioUrl] = useState("");
    const recRef = useRef<MediaRecorder | null>(null);
    const chunksRef = useRef<Blob[]>([]);

    const startRec = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const mr = new MediaRecorder(stream);
        chunksRef.current = [];
        mr.ondataavailable = (e) => chunksRef.current.push(e.data);
        mr.onstop = () => {
          const blob = new Blob(chunksRef.current, { type: "audio/webm" });
          setAudioUrl(URL.createObjectURL(blob));
          void addTrayFile(blob, "mellokit-recording.webm", tool.slug);
          stream.getTracks().forEach((t) => t.stop());
        };
        mr.start();
        recRef.current = mr;
        setRecording(true);
      } catch {
        notify("Microphone permission denied or unavailable");
      }
    };
    return (
      <div className={styles.pane} style={{ alignItems: "center", padding: 36 }}>
        <button type="button" className="mk-btn mk-btn--primary mk-btn--lg" onClick={() => (recording ? (recRef.current?.stop(), setRecording(false)) : void startRec())}>
          {recording ? <Square size={15} /> : <Mic size={15} />} {recording ? "Stop Recording" : "Start Local Recording"}
        </button>
        {audioUrl && <audio controls src={audioUrl} style={{ width: "100%", maxWidth: 420 }} />}
      </div>
    );
  }

  // 5. Video Frame Extractor
  if (tool.mode === "video-frames") {
    const [videoUrl, setVideoUrl] = useState("");
    const [meta, setMeta] = useState<{ w: number; h: number; dur: number } | null>(null);
    const videoRef = useRef<HTMLVideoElement>(null);

    const loadVideo = (f: File) => {
      setVideoUrl(URL.createObjectURL(f));
    };
    useEffect(() => {
      const f = consumePendingFile();
      if (f && f.type.startsWith("video/")) loadVideo(f);
    }, [consumePendingFile]);

    const captureFrame = () => {
      const v = videoRef.current;
      if (!v) return;
      const c = document.createElement("canvas");
      c.width = v.videoWidth; c.height = v.videoHeight;
      c.getContext("2d")!.drawImage(v, 0, 0);
      c.toBlob(async (b) => {
        if (!b) return;
        const name = `frame-${v.currentTime.toFixed(2)}s.png`;
        await addTrayFile(b, name, tool.slug);
        downloadBlob(b, name);
        notify(`Captured ${name}`);
      }, "image/png");
    };

    if (!videoUrl) {
      return (
        <div className={styles.dropCenter}>
          <label className={styles.dropBox} style={{ cursor: "pointer" }}>
            <Upload size={26} />
            <div className={styles.dropBoxTitle}>Drop a local MP4 / WebM video</div>
            <div className={styles.dropBoxSub}>Scrub to any timestamp and save crisp full-resolution PNG frames locally.</div>
            <span className="mk-btn mk-btn--primary">Select Video</span>
            <input type="file" accept="video/*" className="sr-only" onChange={(e) => e.target.files?.[0] && loadVideo(e.target.files[0])} />
          </label>
        </div>
      );
    }

    return (
      <div className={styles.pane}>
        <video
          ref={videoRef}
          controls
          src={videoUrl}
          style={{ width: "100%", maxHeight: 420, borderRadius: 10, background: "#000" }}
          onLoadedMetadata={(e) => {
            const v = e.currentTarget;
            setMeta({ w: v.videoWidth, h: v.videoHeight, dur: v.duration });
          }}
        />
        <div className={styles.toolbarGroup}>
          <button type="button" className="mk-btn mk-btn--primary" onClick={captureFrame}><Camera size={14} /> Capture Current Frame (PNG)</button>
          {meta && <span className="mk-pill">{meta.w}×{meta.h} · {meta.dur.toFixed(1)}s</span>}
        </div>
      </div>
    );
  }

  // 6. Audio Joiner (Merge multiple audio files into 1 WAV)
  if (tool.mode === "audio-joiner") {
    const [clips, setClips] = useState<File[]>([]);
    const joinAndExport = async () => {
      if (!clips.length) return;
      const ctx = new AudioContext();
      const decoded = await Promise.all(clips.map(async (f) => ctx.decodeAudioData(await f.arrayBuffer())));
      const sr = decoded[0].sampleRate;
      const totalLen = decoded.reduce((s, b) => s + b.length, 0);
      const out = ctx.createBuffer(1, totalLen, sr);
      const ch = out.getChannelData(0);
      let offset = 0;
      for (const b of decoded) {
        ch.set(b.getChannelData(0), offset);
        offset += b.length;
      }
      void ctx.close();
      const wav = encodeWav(out);
      await addTrayFile(wav, "mellokit-joined-audio.wav", tool.slug);
      downloadBlob(wav, "mellokit-joined-audio.wav");
      notify(`Merged ${clips.length} audio clips locally`);
    };
    return (
      <div className={styles.pane}>
        <label className={styles.dropBox} style={{ maxWidth: "100%", cursor: "pointer", padding: 28 }}>
          <Upload size={24} style={{ color: "var(--accent-brand)" }} />
          <div className={styles.dropBoxTitle}>Select 2+ audio clips (MP3 / WAV / M4A) to join</div>
          <input type="file" accept="audio/*" multiple className="sr-only" onChange={(e) => e.target.files && setClips((p) => [...p, ...Array.from(e.target.files!)])} />
        </label>
        {clips.length > 0 && (
          <>
            <div className={styles.fieldStack}>
              {clips.map((c, i) => (
                <div key={i} className={styles.listCard}>
                  <span>{i + 1}. <strong>{c.name}</strong></span>
                  <button type="button" className="mk-btn mk-btn--ghost mk-btn--sm" onClick={() => setClips((p) => p.filter((_, idx) => idx !== i))}>Remove</button>
                </div>
              ))}
            </div>
            <button type="button" className="mk-btn mk-btn--primary" style={{ alignSelf: "flex-start" }} onClick={joinAndExport}>
              <Download size={14} /> Join &amp; Export WAV
            </button>
          </>
        )}
      </div>
    );
  }

  // 7. Audio Studio (Waveform, Trim, Gain, Fade, Reverse, Mono → WAV Export)
  const [audioBuf, setAudioBuf] = useState<AudioBuffer | null>(null);
  const [audioName, setAudioName] = useState("");
  const [startPct, setStartPct] = useState(0);
  const [endPct, setEndPct] = useState(100);
  const [gainVal, setGainVal] = useState(1);
  const [reverse, setReverse] = useState(tool.config?.focus === "reverse");
  const [mono, setMono] = useState(tool.config?.focus === "mono");
  const [isPlayingBuf, setIsPlayingBuf] = useState(false);
  const waveRef = useRef<HTMLCanvasElement>(null);
  const playCtxRef = useRef<AudioContext | null>(null);

  const loadAudio = async (f: File) => {
    const ctx = new AudioContext();
    const decoded = await ctx.decodeAudioData(await f.arrayBuffer());
    void ctx.close();
    setAudioBuf(decoded);
    setAudioName(f.name);
  };

  const loadSampleAudio = () => {
    const sampleRate = 44100;
    const duration = 2.6;
    const length = Math.floor(sampleRate * duration);
    const ctx = new AudioContext();
    const buf = ctx.createBuffer(2, length, sampleRate);
    const notes = [261.63, 329.63, 392.0, 493.88, 523.25];
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        const t = i / sampleRate;
        const nIdx = Math.min(notes.length - 1, Math.floor(t / 0.5));
        const localT = t - nIdx * 0.5;
        const env = Math.exp(-localT * 3.8) * Math.min(1, localT * 40);
        const freq = notes[nIdx] * (ch === 1 ? 1.002 : 1);
        data[i] = (Math.sin(2 * Math.PI * freq * t) * 0.5 + Math.sin(2 * Math.PI * (freq * 2) * t) * 0.18) * env;
      }
    }
    void ctx.close();
    setAudioBuf(buf);
    setAudioName("mellokit-sample-chord.wav");
    notify("Generated 2.6s sample audio clip locally");
  };

  const togglePlayPreview = () => {
    if (isPlayingBuf) {
      void playCtxRef.current?.close();
      playCtxRef.current = null;
      setIsPlayingBuf(false);
      return;
    }
    if (!audioBuf) return;
    const ctx = new AudioContext();
    const src = ctx.createBufferSource();
    src.buffer = audioBuf;
    const gain = ctx.createGain();
    gain.gain.value = gainVal;
    src.connect(gain).connect(ctx.destination);
    const startSec = (startPct / 100) * audioBuf.duration;
    const durSec = Math.max(0.1, ((endPct - startPct) / 100) * audioBuf.duration);
    src.onended = () => { setIsPlayingBuf(false); void ctx.close(); playCtxRef.current = null; };
    src.start(0, startSec, durSec);
    playCtxRef.current = ctx;
    setIsPlayingBuf(true);
  };

  useEffect(() => {
    const f = consumePendingFile();
    if (f && f.type.startsWith("audio/")) void loadAudio(f);
  }, [consumePendingFile]);

  useEffect(() => {
    if (!audioBuf || !waveRef.current) return;
    const c = waveRef.current;
    const ctx = c.getContext("2d")!;
    const data = audioBuf.getChannelData(0);
    ctx.clearRect(0, 0, c.width, c.height);
    // Shaded active trim region
    const sx = (startPct / 100) * c.width;
    const ex = (endPct / 100) * c.width;
    ctx.fillStyle = "rgba(79, 70, 229, 0.08)";
    ctx.fillRect(sx, 0, Math.max(0, ex - sx), c.height);
    const step = Math.max(1, Math.floor(data.length / c.width));
    for (let x = 0; x < c.width; x++) {
      let max = 0;
      for (let j = 0; j < step; j++) max = Math.max(max, Math.abs(data[x * step + j] || 0));
      const h = Math.max(2, max * c.height * 0.88);
      ctx.fillStyle = x >= sx && x <= ex ? "#4f46e5" : "#cbd5e1";
      ctx.fillRect(x, (c.height - h) / 2, 1.5, h);
    }
  }, [audioBuf, startPct, endPct]);

  const exportWav = async () => {
    if (!audioBuf) return;
    const sIdx = Math.floor((startPct / 100) * audioBuf.length);
    const eIdx = Math.max(sIdx + 100, Math.floor((endPct / 100) * audioBuf.length));
    const len = eIdx - sIdx;
    const outCh = mono ? 1 : audioBuf.numberOfChannels;
    const ctx = new OfflineAudioContext(outCh, len, audioBuf.sampleRate);
    const outBuf = ctx.createBuffer(outCh, len, audioBuf.sampleRate);
    for (let ch = 0; ch < outCh; ch++) {
      const dest = outBuf.getChannelData(ch);
      const src = audioBuf.getChannelData(Math.min(ch, audioBuf.numberOfChannels - 1));
      for (let i = 0; i < len; i++) {
        const srcIdx = reverse ? eIdx - 1 - i : sIdx + i;
        dest[i] = Math.max(-1, Math.min(1, (src[srcIdx] || 0) * gainVal));
      }
    }
    const wav = encodeWav(outBuf);
    const name = `${audioName.replace(/\.[^.]+$/, "")}-${tool.slug}.wav`;
    await addTrayFile(wav, name, tool.slug);
    downloadBlob(wav, name);
    notify(`Exported ${name}`);
  };

  if (!audioBuf) {
    return (
      <div className={styles.dropCenter}>
        <div className={styles.dropBox}>
          <Upload size={28} style={{ color: "var(--accent-brand)" }} />
          <div className={styles.dropBoxTitle}>Drop an audio file (MP3 / WAV / OGG / M4A)</div>
          <div className={styles.dropBoxSub}>Decoded and processed locally with Web Audio API — exports clean WAV.</div>
          <div className={styles.toolbarGroup}>
            <label className="mk-btn mk-btn--primary mk-btn--lg" style={{ cursor: "pointer" }}>
              <Upload size={14} /> Select Audio File
              <input type="file" accept="audio/*" className="sr-only" onChange={(e) => e.target.files?.[0] && void loadAudio(e.target.files[0])} />
            </label>
            <button type="button" className="mk-btn mk-btn--lg" onClick={loadSampleAudio}>
              Try Sample Audio
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.splitLayout}>
      <div className={styles.pane}>
        <div className={styles.panelCard}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
            <div className="mk-section-title">{audioName} · {audioBuf.duration.toFixed(2)}s · {audioBuf.sampleRate} Hz · {audioBuf.numberOfChannels}ch</div>
            <div className={styles.toolbarGroup}>
              <button type="button" className="mk-btn mk-btn--primary mk-btn--sm" onClick={togglePlayPreview}>
                {isPlayingBuf ? <Pause size={13} /> : <Play size={13} />} {isPlayingBuf ? "Stop" : "Play Selection"}
              </button>
              <button type="button" className="mk-btn mk-btn--sm" onClick={() => setAudioBuf(null)}>Change Audio</button>
            </div>
          </div>
          <canvas ref={waveRef} width={760} height={180} style={{ width: "100%", height: 180, borderRadius: 8, background: "var(--bg-subtle)" }} />
        </div>
      </div>
      <aside className={styles.inspector}>
        <div><label className="mk-label">Start Trim: {startPct}%</label><input type="range" className="mk-range" min={0} max={95} value={startPct} onChange={(e) => setStartPct(Number(e.target.value))} /></div>
        <div><label className="mk-label">End Trim: {endPct}%</label><input type="range" className="mk-range" min={5} max={100} value={endPct} onChange={(e) => setEndPct(Number(e.target.value))} /></div>
        <div><label className="mk-label">Volume Gain: {Math.round(gainVal * 100)}%</label><input type="range" className="mk-range" min={0.1} max={3} step={0.1} value={gainVal} onChange={(e) => setGainVal(Number(e.target.value))} /></div>
        <label style={{ display: "inline-flex", gap: 6, fontSize: 12.5 }}><input type="checkbox" checked={reverse} onChange={(e) => setReverse(e.target.checked)} /> Reverse Audio</label>
        <label style={{ display: "inline-flex", gap: 6, fontSize: 12.5 }}><input type="checkbox" checked={mono} onChange={(e) => setMono(e.target.checked)} /> Convert to Mono</label>
        <button type="button" className="mk-btn mk-btn--primary" onClick={exportWav}><Download size={14} /> Export Processed WAV</button>
      </aside>
    </div>
  );
}
