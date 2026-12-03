import type { Metadata } from "next";
import { CATEGORY_MAP } from "@/data/categories";
import { TOTAL_TOOLS } from "@/data/tools";
import type { CategoryMeta, ToolDefinition, ToolFAQ } from "@/types/tool";

export const SITE_NAME = "Mellokit";
export const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL || "https://mellokit.vercel.app";
export const SITE_DESCRIPTION = `${TOTAL_TOOLS} free, fast, private browser tools for students, developers, designers, and everyday files. No sign-up, no upload — everything runs 100% locally on your device.`;

export function buildHomeMetadata(): Metadata {
  return {
    title: `${SITE_NAME} — ${TOTAL_TOOLS} Free Online Tools, 100% Local & Private`,
    description: SITE_DESCRIPTION,
    keywords: [
      "free online tools",
      "browser tools",
      "college student tools",
      "local pdf tools",
      "image compressor no upload",
      "json formatter",
      "gpa calculator",
      "apa citation generator",
      "privacy tools",
    ],
    alternates: { canonical: "/" },
    openGraph: {
      title: `${SITE_NAME} — ${TOTAL_TOOLS} Free Local Browser Tools`,
      description: SITE_DESCRIPTION,
      url: SITE_URL,
      siteName: SITE_NAME,
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title: `${SITE_NAME} — ${TOTAL_TOOLS} Free Local Browser Tools`,
      description: SITE_DESCRIPTION,
    },
  };
}

export function buildCategoryMetadata(
  category: CategoryMeta,
  count: number
): Metadata {
  const title = `${category.name} (${count} Free Local Tools) — ${SITE_NAME}`;
  return {
    title,
    description: category.description,
    alternates: { canonical: `/${category.id}` },
    openGraph: {
      title,
      description: category.description,
      url: `${SITE_URL}/${category.id}`,
      siteName: SITE_NAME,
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title,
      description: category.description,
    },
  };
}

export function buildToolMetadata(tool: ToolDefinition): Metadata {
  const cat = CATEGORY_MAP[tool.category];
  const title = `${tool.name} — Free, No Upload | ${SITE_NAME}`;
  const description = `${tool.shortDesc}. Runs 100% locally in your browser with zero uploads, no sign-up, and instant download. Part of ${SITE_NAME}'s ${cat.name}.`;
  return {
    title,
    description,
    keywords: [tool.name.toLowerCase(), cat.name.toLowerCase(), ...tool.keywords, "free", "no upload", "local browser tool"],
    alternates: { canonical: `/tools/${tool.slug}` },
    openGraph: {
      title,
      description,
      url: `${SITE_URL}/tools/${tool.slug}`,
      siteName: SITE_NAME,
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
    },
  };
}

export function getToolFaqs(tool: ToolDefinition): ToolFAQ[] {
  return [
    {
      q: `Is ${tool.name} free and safe to use?`,
      a: `Yes. ${tool.name} on ${SITE_NAME} is 100% free with no account, watermark, or usage limits. All processing runs locally inside your browser — your files and text are never uploaded to any server.`,
    },
    {
      q: `Does ${tool.name} work offline?`,
      a: `Once loaded in your browser, ${tool.name} executes entirely with client-side JavaScript and Web APIs. A strict Content Security Policy also prevents third-party network exfiltration.`,
    },
    {
      q: `Where are my favorites, history, and outputs saved?`,
      a: `Everything stays strictly on your own device using browser localStorage and IndexedDB. You can clear all local data in one click anytime from Settings.`,
    },
  ];
}

export function buildToolJsonLd(tool: ToolDefinition) {
  const cat = CATEGORY_MAP[tool.category];
  const faqs = getToolFaqs(tool);
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "SoftwareApplication",
        name: `${tool.name} — ${SITE_NAME}`,
        applicationCategory: "UtilitiesApplication",
        operatingSystem: "Any (Web Browser)",
        offers: {
          "@type": "Offer",
          price: "0",
          priceCurrency: "USD",
        },
        description: tool.shortDesc,
        url: `${SITE_URL}/tools/${tool.slug}`,
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: SITE_NAME, item: SITE_URL },
          {
            "@type": "ListItem",
            position: 2,
            name: cat.name,
            item: `${SITE_URL}/${cat.id}`,
          },
          {
            "@type": "ListItem",
            position: 3,
            name: tool.name,
            item: `${SITE_URL}/tools/${tool.slug}`,
          },
        ],
      },
      {
        "@type": "FAQPage",
        mainEntity: faqs.map((f) => ({
          "@type": "Question",
          name: f.q,
          acceptedAnswer: { "@type": "Answer", text: f.a },
        })),
      },
    ],
  };
}
