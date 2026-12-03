import React from "react";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { CATEGORIES, CATEGORY_MAP } from "@/data/categories";
import { TOOLS_BY_CATEGORY } from "@/data/tools";
import type { CategoryId } from "@/types/tool";
import { buildCategoryMetadata } from "@/lib/seo";
import { CategoryDirectoryClient } from "@/components/pages/CategoryDirectoryClient";

export function generateStaticParams() {
  return CATEGORIES.map((c) => ({ category: c.id }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ category: string }>;
}): Promise<Metadata> {
  const { category } = await params;
  const meta = CATEGORY_MAP[category as CategoryId];
  if (!meta) return {};
  return buildCategoryMetadata(meta, TOOLS_BY_CATEGORY[meta.id].length);
}

export default async function CategoryPage({
  params,
}: {
  params: Promise<{ category: string }>;
}) {
  const { category } = await params;
  const meta = CATEGORY_MAP[category as CategoryId];
  if (!meta) notFound();

  const tools = TOOLS_BY_CATEGORY[meta.id];
  return <CategoryDirectoryClient category={meta} tools={tools} />;
}
