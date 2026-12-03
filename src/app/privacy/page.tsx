import React from "react";
import type { Metadata } from "next";
import { ShieldCheck } from "lucide-react";
import { SITE_NAME } from "@/lib/seo";
import styles from "@/components/pages/Pages.module.scss";

export const metadata: Metadata = {
  title: `Privacy & Local-First Safety — ${SITE_NAME}`,
  description:
    "How Mellokit guarantees zero file uploads, no sign-ups, strict CSP isolation, and 100% client-side execution.",
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  const guarantees = [
    {
      title: "Zero Server Uploads",
      body: "Every PDF merge, image compression, CSV parse, audio trim, and AES-256 encryption executes strictly in your browser using client-side JavaScript, HTML5 Canvas, Web Crypto, and Web Audio APIs. There are no file upload API endpoints in Mellokit.",
    },
    {
      title: "Strict Content Security Policy (CSP)",
      body: "Mellokit ships with a strict connect-src 'self' blob: data: Content-Security-Policy header so browser security actively blocks third-party data exfiltration.",
    },
    {
      title: "No Accounts, No Tracking Cookies",
      body: "You never have to sign up, enter an email address, or verify an account. All 548 tools are free and available immediately.",
    },
    {
      title: "You Control Local Storage",
      body: "Favorites, recent tools, preferences, and optional File Tray outputs (capped at 25 MB) live strictly in your browser's localStorage and IndexedDB. You can wipe them anytime in Settings.",
    },
  ];

  return (
    <div className={styles.page}>
      <section className={styles.hero}>
        <div className={styles.heroBadgeRow}>
          <span className="mk-pill mk-pill--local">
            <ShieldCheck size={12} />
            Verifiable Local-Only Architecture
          </span>
        </div>
        <h1 className={styles.catTitle}>Privacy &amp; Safety</h1>
        <p className={styles.heroSub}>
          Open your browser&apos;s Network tab in DevTools while processing any PDF, photo, password, or spreadsheet on Mellokit — you will see zero file uploads leaving your device.
        </p>
      </section>

      <div className={styles.faqGrid}>
        {guarantees.map((g) => (
          <div key={g.title} className={styles.faqCard}>
            <h3>{g.title}</h3>
            <p>{g.body}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
