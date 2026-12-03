import React from "react";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { ALL_TOOLS, getRelatedTools, getToolBySlug } from "@/data/tools";
import { buildToolJsonLd, buildToolMetadata, getToolFaqs } from "@/lib/seo";
import { ToolPageClient } from "@/components/pages/ToolPageClient";

export function generateStaticParams() {
  return ALL_TOOLS.map((t) => ({ slug: t.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const tool = getToolBySlug(slug);
  if (!tool) return {};
  return buildToolMetadata(tool);
}

export default async function ToolPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const tool = getToolBySlug(slug);
  if (!tool) notFound();

  const related = getRelatedTools(tool, 6);
  const faqs = getToolFaqs(tool);
  const jsonLd = buildToolJsonLd(tool);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <ToolPageClient tool={tool} related={related} faqs={faqs} />
    </>
  );
}
