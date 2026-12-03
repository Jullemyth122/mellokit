import type { CategoryId, ToolDefinition } from "@/types/tool";
import { STUDENT_TOOLS } from "./student";
import { PDF_TOOLS } from "./pdf";
import { IMAGE_TOOLS } from "./images";
import { TEXT_TOOLS } from "./text";
import { DEVELOPER_TOOLS } from "./developer";
import { DATA_TOOLS } from "./data";
import { DESIGN_TOOLS } from "./design";
import { UTILITY_TOOLS } from "./utilities";
import { SECURITY_TOOLS } from "./security";
import { BUSINESS_TOOLS } from "./business";
import { SOCIAL_TOOLS } from "./social";
import { FILE_TOOLS } from "./files";
import { MEDIA_TOOLS } from "./media";

export const ALL_TOOLS: ToolDefinition[] = [
  ...STUDENT_TOOLS,
  ...PDF_TOOLS,
  ...IMAGE_TOOLS,
  ...TEXT_TOOLS,
  ...DEVELOPER_TOOLS,
  ...DATA_TOOLS,
  ...DESIGN_TOOLS,
  ...UTILITY_TOOLS,
  ...SECURITY_TOOLS,
  ...BUSINESS_TOOLS,
  ...SOCIAL_TOOLS,
  ...FILE_TOOLS,
  ...MEDIA_TOOLS,
];

export const TOTAL_TOOLS = ALL_TOOLS.length;

export const TOOL_BY_SLUG: Record<string, ToolDefinition> = Object.fromEntries(
  ALL_TOOLS.map((tool) => [tool.slug, tool])
);

export const TOOLS_BY_CATEGORY: Record<CategoryId, ToolDefinition[]> = {
  student: STUDENT_TOOLS,
  pdf: PDF_TOOLS,
  images: IMAGE_TOOLS,
  text: TEXT_TOOLS,
  developer: DEVELOPER_TOOLS,
  data: DATA_TOOLS,
  design: DESIGN_TOOLS,
  utilities: UTILITY_TOOLS,
  security: SECURITY_TOOLS,
  business: BUSINESS_TOOLS,
  social: SOCIAL_TOOLS,
  files: FILE_TOOLS,
  media: MEDIA_TOOLS,
};

export function getToolBySlug(slug: string): ToolDefinition | undefined {
  return TOOL_BY_SLUG[slug];
}

export function getRelatedTools(tool: ToolDefinition, limit = 6): ToolDefinition[] {
  const sameCategory = TOOLS_BY_CATEGORY[tool.category].filter(
    (t) => t.slug !== tool.slug
  );
  const scored = sameCategory.map((candidate) => {
    const overlap = candidate.keywords.filter((k) =>
      tool.keywords.includes(k)
    ).length;
    const sameEngine = candidate.engine === tool.engine ? 1 : 0;
    const boost = candidate.featured ? 1.5 : candidate.popular ? 0.75 : 0;
    return { candidate, score: overlap * 2 + sameEngine + boost };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((s) => s.candidate);
}

export function searchTools(query: string, limit = 24): ToolDefinition[] {
  const q = query.trim().toLowerCase();
  if (!q) {
    return ALL_TOOLS.filter((t) => t.featured || t.popular).slice(0, limit);
  }
  const tokens = q.split(/\s+/).filter(Boolean);
  const scored: { tool: ToolDefinition; score: number }[] = [];

  for (const tool of ALL_TOOLS) {
    const name = tool.name.toLowerCase();
    const slug = tool.slug.toLowerCase();
    const desc = tool.shortDesc.toLowerCase();
    const cat = tool.category.toLowerCase();
    const kws = tool.keywords.join(" ").toLowerCase();
    const haystack = `${name} ${slug} ${desc} ${cat} ${kws}`;

    let score = 0;
    let matchedAll = true;
    for (const token of tokens) {
      if (name === token) score += 60;
      else if (name.startsWith(token)) score += 35;
      else if (name.includes(token)) score += 22;
      else if (slug.includes(token)) score += 18;
      else if (kws.includes(token)) score += 15;
      else if (cat.includes(token)) score += 10;
      else if (desc.includes(token)) score += 8;
      else matchedAll = false;
    }

    if (matchedAll && score > 0) {
      if (tool.featured) score += 6;
      if (tool.popular) score += 3;
      scored.push({ tool, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((s) => s.tool);
}

export function suggestToolsForFile(file: {
  name: string;
  type: string;
}): ToolDefinition[] {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  const mime = (file.type || "").toLowerCase();

  let slugs: string[] = [];

  if (mime === "application/pdf" || ext === "pdf") {
    slugs = [
      "pdf-editor",
      "pdf-studio",
      "pdf-annotate",
      "compress-pdf",
      "merge-pdf",
      "pdf-to-png",
      "pdf-to-text",
      "pdf-2up-handout",
      "sign-pdf-stamp",
    ];
  } else if (ext === "docx") {
    slugs = ["docx-editor", "docx-to-pdf", "docx-to-markdown", "docx-to-html", "file-inspector"];
  } else if (ext === "pptx") {
    slugs = ["pptx-to-pdf", "file-inspector", "zip-extractor"];
  } else if (mime.startsWith("image/") || ["png", "jpg", "jpeg", "webp", "svg", "gif", "bmp"].includes(ext)) {
    slugs = [
      "image-compressor",
      "photo-editor",
      "screenshot-studio",
      "image-resizer",
      "image-converter",
      "strip-exif-metadata",
      "image-color-palette",
      "images-to-pdf",
      "favicon-pack-generator",
    ];
  } else if (ext === "csv" || ext === "tsv" || mime.includes("csv")) {
    slugs = [
      "csv-studio",
      "csv-to-json",
      "csv-quick-chart",
      "csv-profiler",
      "csv-deduplicator",
      "csv-to-sql",
      "csv-to-markdown",
    ];
  } else if (ext === "json" || mime.includes("json")) {
    slugs = [
      "json-studio",
      "json-to-typescript",
      "json-to-csv",
      "json-to-yaml",
      "json-to-zod",
      "json-flatten",
    ];
  } else if (ext === "zip" || mime.includes("zip")) {
    slugs = ["zip-extractor", "file-inspector", "file-checksum-verifier"];
  } else if (mime.startsWith("audio/") || ["mp3", "wav", "ogg", "m4a", "flac"].includes(ext)) {
    slugs = [
      "audio-waveform-visualizer",
      "audio-trimmer",
      "audio-volume-booster",
      "audio-fade-editor",
      "audio-mono-converter",
      "file-inspector",
    ];
  } else if (mime.startsWith("video/") || ["mp4", "webm", "mov"].includes(ext)) {
    slugs = [
      "video-frame-extractor",
      "video-contact-sheet",
      "video-metadata-inspector",
      "file-inspector",
    ];
  } else if (ext === "md" || ext === "txt" || mime.startsWith("text/")) {
    slugs = [
      "word-counter",
      "markdown-editor",
      "text-cleaner",
      "text-to-pdf",
      "line-ending-converter",
      "file-checksum-verifier",
    ];
  } else {
    slugs = [
      "file-inspector",
      "file-checksum-verifier",
      "zip-creator",
      "file-to-base64",
      "hex-dump-viewer",
    ];
  }

  return slugs
    .map((s) => TOOL_BY_SLUG[s])
    .filter((t): t is ToolDefinition => Boolean(t));
}
