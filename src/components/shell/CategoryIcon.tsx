"use client";

import React from "react";
import {
  Briefcase,
  Code2,
  Database,
  FileText,
  FolderArchive,
  GraduationCap,
  Image as ImageIcon,
  Music,
  Palette,
  Share2,
  ShieldCheck,
  Sliders,
  Type,
  Wrench,
} from "lucide-react";
import type { CategoryId } from "@/types/tool";

const ICONS: Record<CategoryId, React.ComponentType<{ size?: number; strokeWidth?: number }>> = {
  student: GraduationCap,
  pdf: FileText,
  images: ImageIcon,
  developer: Code2,
  text: Type,
  data: Database,
  design: Palette,
  utilities: Sliders,
  security: ShieldCheck,
  business: Briefcase,
  social: Share2,
  files: FolderArchive,
  media: Music,
};

export function CategoryIcon({
  category,
  size = 15,
}: {
  category: CategoryId;
  size?: number;
}) {
  const Icon = ICONS[category] || Wrench;
  return <Icon size={size} strokeWidth={1.85} />;
}
