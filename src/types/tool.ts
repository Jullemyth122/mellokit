export type CategoryId =
  | "student"
  | "pdf"
  | "images"
  | "developer"
  | "text"
  | "data"
  | "design"
  | "utilities"
  | "security"
  | "business"
  | "social"
  | "files"
  | "media";

export type EngineId =
  | "text"
  | "image"
  | "pdf"
  | "office"
  | "dev"
  | "data"
  | "design"
  | "convert"
  | "calc"
  | "utility"
  | "security"
  | "student"
  | "doc"
  | "files"
  | "media";

export interface ToolFAQ {
  q: string;
  a: string;
}

export interface ToolDefinition {
  slug: string;
  name: string;
  shortDesc: string;
  category: CategoryId;
  engine: EngineId;
  mode: string;
  keywords: string[];
  featured?: boolean;
  popular?: boolean;
  acceptsFiles?: string[];
  config?: Record<string, unknown>;
}

export interface CategoryMeta {
  id: CategoryId;
  index: string;
  name: string;
  shortName: string;
  tagline: string;
  description: string;
  icon: string;
  colorVar: string;
}

export interface TrayFile {
  id: string;
  name: string;
  type: string;
  size: number;
  createdAt: number;
  sourceTool?: string;
  blob: Blob;
}

export interface RecentFileEntry {
  id: string;
  name: string;
  type: string;
  size: number;
  toolSlug: string;
  openedAt: number;
}

export interface UserSettings {
  theme: "light" | "dark" | "system";
  sidebarCollapsed: boolean;
  saveRecentFiles: boolean;
  cacheFileCopies: boolean;
}
