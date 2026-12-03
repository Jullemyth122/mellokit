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
          background: "linear-gradient(135deg, #fbf9f5 0%, #eef2ff 55%, #fef9c3 100%)",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 72,
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <div
            style={{
              width: 52,
              height: 52,
              borderRadius: 15,
              background: "linear-gradient(135deg, #4f46e5, #7c3aed, #f59e0b)",
              color: "#ffffff",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 30,
              fontWeight: 800,
            }}
          >
            M
          </div>
          <span style={{ fontSize: 36, fontWeight: 800, color: "#1c1917" }}>
            Mellokit
          </span>
          <span
            style={{
              marginLeft: 12,
              fontSize: 20,
              fontWeight: 700,
              padding: "8px 18px",
              borderRadius: 999,
              background: "#ecfdf5",
              color: "#059669",
              border: "2px solid #a7f3d0",
            }}
          >
            {TOTAL_TOOLS} Free Local Tools
          </span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div
            style={{
              fontSize: 64,
              fontWeight: 800,
              lineHeight: 1.08,
              letterSpacing: "-0.03em",
              color: "#1c1917",
            }}
          >
            Your all-in-one study desk, right in your browser.
          </div>
          <div style={{ fontSize: 26, color: "#57534e" }}>
            GPA &amp; Citations · PDFs · Images · Flashcards · JSON/CSV · Resume Builder
          </div>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            fontSize: 22,
            fontWeight: 600,
            color: "#4f46e5",
            borderTop: "2px solid #e2dacb",
            paddingTop: 24,
          }}
        >
          <span>100% Free · No Sign-Up · Stored Locally</span>
          <span>mellokit.vercel.app</span>
        </div>
      </div>
    ),
    { ...size }
  );
}
