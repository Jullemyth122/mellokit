import { ImageResponse } from "next/og";
import { TOTAL_TOOLS } from "@/data/tools";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          background: "#ffffff",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 72,
          fontFamily: "sans-serif",
          border: "1px solid #e4e4e7",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <div
            style={{
              width: 48,
              height: 48,
              borderRadius: 12,
              background: "#0a0a0a",
              color: "#ffffff",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 28,
              fontWeight: 700,
            }}
          >
            M
          </div>
          <span style={{ fontSize: 32, fontWeight: 700, color: "#0a0a0a" }}>
            Mellokit
          </span>
          <span
            style={{
              marginLeft: 12,
              fontSize: 20,
              padding: "6px 16px",
              borderRadius: 999,
              background: "#f0fdf4",
              color: "#15803d",
              border: "1px solid #bbf7d0",
            }}
          >
            {TOTAL_TOOLS} Free Local Tools
          </span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div
            style={{
              fontSize: 64,
              fontWeight: 700,
              lineHeight: 1.08,
              letterSpacing: "-0.03em",
              color: "#0a0a0a",
            }}
          >
            Every everyday tool, right in your browser.
          </div>
          <div style={{ fontSize: 26, color: "#52525b" }}>
            PDFs · Images · Student GPA &amp; Citations · JSON/CSV · Design · Crypto
          </div>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            fontSize: 22,
            color: "#71717a",
            borderTop: "1px solid #e4e4e7",
            paddingTop: 24,
          }}
        >
          <span>No sign-up · No upload · Stored locally</span>
          <span>mellokit.com</span>
        </div>
      </div>
    ),
    { ...size }
  );
}
