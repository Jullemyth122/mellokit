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
          <svg width="64" height="64" viewBox="0 0 64 64" fill="none">
            <rect x="2" y="2" width="60" height="60" rx="16" fill="#4f46e5" />
            <rect x="18" y="13" width="28" height="28" rx="10" fill="#FFFDF9" stroke="#1E1B4B" strokeWidth="2.4" />
            <circle cx="26.5" cy="25.5" r="2.2" fill="#1E1B4B" />
            <circle cx="37.5" cy="25.5" r="2.2" fill="#1E1B4B" />
            <path d="M29.2 28.2C30.2 30.2 33.8 30.2 34.8 28.2" stroke="#1E1B4B" strokeWidth="2.1" strokeLinecap="round" />
            <rect x="11" y="34" width="42" height="20" rx="6" fill="#FB923C" stroke="#1E1B4B" strokeWidth="2.4" />
            <rect x="27" y="37" width="10" height="7" rx="2.5" fill="#FEF08A" stroke="#1E1B4B" strokeWidth="2" />
          </svg>
          <span style={{ fontSize: 38, fontWeight: 800, color: "#1c1917" }}>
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
