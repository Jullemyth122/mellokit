import type { CategoryMeta, CategoryId } from "@/types/tool";

export const CATEGORIES: CategoryMeta[] = [
  {
    id: "student",
    index: "01",
    name: "Student & Academic",
    shortName: "Student",
    tagline: "GPA, citations, LaTeX math, flashcards, lecture notes, and study timers.",
    description:
      "Free browser-based college student utilities: APA/MLA/IEEE citations, GPA & final grade calculators, LaTeX math renderer, Pomodoro noise timer, and ATS resume builder — all stored locally.",
    icon: "GraduationCap",
    colorVar: "student",
  },
  {
    id: "pdf",
    index: "02",
    name: "PDF Tools",
    shortName: "PDF",
    tagline: "Merge, split, rotate, watermark, handout-format, and organize PDFs locally.",
    description:
      "Private client-side PDF toolkit powered by pdf-lib in your browser. Merge, split, compress, number pages, build lecture handouts, and convert images to PDF without uploading.",
    icon: "FileText",
    colorVar: "pdf",
  },
  {
    id: "images",
    index: "03",
    name: "Image Tools",
    shortName: "Images",
    tagline: "Compress, resize, convert, crop, filter, and batch-process images locally.",
    description:
      "Zero-upload image studio for PNG, JPG, WebP, SVG, and favicons. Compress, resize for every social platform, strip EXIF metadata, extract palettes, and batch export ZIPs.",
    icon: "Image",
    colorVar: "images",
  },
  {
    id: "developer",
    index: "04",
    name: "Developer Tools",
    shortName: "Developer",
    tagline: "Format JSON/YAML/SQL, test regex, inspect JWTs, and generate IDs.",
    description:
      "Fast local developer utilities: JSON Studio, TypeScript/Zod schema generators, regex debugger, cron parser, base converters, CIDR subnet calculators, and SEO tag builders.",
    icon: "Code2",
    colorVar: "developer",
  },
  {
    id: "text",
    index: "05",
    name: "Text & Writing",
    shortName: "Text",
    tagline: "Count, clean, diff, extract, transform cases, and preview Markdown.",
    description:
      "Instant writing and text transformation tools: word & reading-time counters, line deduplicators, case converters, regex find/replace, Markdown preview, and text diffing.",
    icon: "Type",
    colorVar: "text",
  },
  {
    id: "data",
    index: "06",
    name: "Data & CSV",
    shortName: "Data",
    tagline: "Explore, clean, transform, chart, and profile CSV & tabular datasets.",
    description:
      "Client-side CSV and statistics toolkit: filter tables, deduplicate rows, convert CSV to JSON/SQL/Markdown, build quick SVG charts, and calculate summary stats locally.",
    icon: "Database",
    colorVar: "data",
  },
  {
    id: "design",
    index: "07",
    name: "Design & CSS",
    shortName: "Design",
    tagline: "Pick colors, check WCAG contrast, build gradients, shadows, and layouts.",
    description:
      "Precision design utilities: color converters (HEX/RGB/HSL/OKLCH), WCAG contrast checker, shade scales, CSS gradient/shadow/grid generators, and SVG optimizers.",
    icon: "Palette",
    colorVar: "design",
  },
  {
    id: "utilities",
    index: "08",
    name: "Utilities & Math",
    shortName: "Utilities",
    tagline: "Unit converters, QR codes, math solvers, date calculators, and timers.",
    description:
      "Everyday calculators and converters: length/mass/temp/storage units, percentage & geometry solvers, Wi-Fi/vCard QR codes, barcodes, date math, and random pickers.",
    icon: "Sliders",
    colorVar: "utilities",
  },
  {
    id: "security",
    index: "09",
    name: "Security & Crypto",
    shortName: "Security",
    tagline: "Generate passwords, verify SHA-256 hashes, encrypt text, and build CSPs.",
    description:
      "Browser-native Web Crypto utilities: secure password & passphrase generators, SHA-256/512 & file checksums, AES-GCM encryption, RSA/ECDSA keypairs, and SRI hashes.",
    icon: "ShieldCheck",
    colorVar: "security",
  },
  {
    id: "business",
    index: "10",
    name: "Business & Finance",
    shortName: "Business",
    tagline: "Build printable invoices, receipts, quotes, and financial projections.",
    description:
      "No-login business tools: 3-pane invoice, receipt, and quote PDF builders plus compound interest, loan, margin, break-even, freelance rate, and SaaS calculators.",
    icon: "Briefcase",
    colorVar: "business",
  },
  {
    id: "social",
    index: "11",
    name: "Social & SEO",
    shortName: "Social",
    tagline: "Format posts, split threads, build UTM links, and preview SERP cards.",
    description:
      "Creator and SEO utilities: multi-platform character counters, X thread splitters, UTM builders, OpenGraph & Google SERP previews, and readability analyzers.",
    icon: "Share2",
    colorVar: "social",
  },
  {
    id: "files",
    index: "12",
    name: "Files & Archives",
    shortName: "Files",
    tagline: "Inspect magic bytes, create/extract ZIPs, batch rename, and merge files.",
    description:
      "Private file management in your browser: inspect MIME & magic bytes, build or unpack ZIP archives, batch rename files, convert CRLF/LF, and compare files locally.",
    icon: "FolderArchive",
    colorVar: "files",
  },
  {
    id: "media",
    index: "13",
    name: "Audio & Video",
    shortName: "Media",
    tagline: "Visualize waveforms, trim audio to WAV, extract video frames, and record.",
    description:
      "Local Web Audio & Canvas media tools: waveform inspector, audio trimmer, gain/fade/speed editor, tone generator, metronome, voice recorder, and video frame extractor.",
    icon: "Music",
    colorVar: "media",
  },
];

export const CATEGORY_MAP: Record<CategoryId, CategoryMeta> = Object.fromEntries(
  CATEGORIES.map((c) => [c.id, c])
) as Record<CategoryId, CategoryMeta>;
