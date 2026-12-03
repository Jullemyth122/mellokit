"use client";

import React from "react";
import dynamic from "next/dynamic";
import type { ToolDefinition } from "@/types/tool";

const LoadingPane = () => (
  <div className="mk-empty" style={{ minHeight: 320 }}>
    <span style={{ fontSize: 13 }}>Loading local engine...</span>
  </div>
);

const TextEngine = dynamic(() => import("./TextEngine").then((m) => m.TextEngine), { loading: LoadingPane });
const ConvertEngine = dynamic(() => import("./ConvertEngine").then((m) => m.ConvertEngine), { loading: LoadingPane });
const CalcEngine = dynamic(() => import("./CalcEngine").then((m) => m.CalcEngine), { loading: LoadingPane });
const DevEngine = dynamic(() => import("./DevEngine").then((m) => m.DevEngine), { loading: LoadingPane });
const SecurityEngine = dynamic(() => import("./SecurityEngine").then((m) => m.SecurityEngine), { loading: LoadingPane });
const DesignEngine = dynamic(() => import("./DesignEngine").then((m) => m.DesignEngine), { loading: LoadingPane });
const StudentEngine = dynamic(() => import("./StudentEngine").then((m) => m.StudentEngine), { loading: LoadingPane });
const DataEngine = dynamic(() => import("./DataEngine").then((m) => m.DataEngine), { loading: LoadingPane });
const UtilityEngine = dynamic(() => import("./UtilityEngine").then((m) => m.UtilityEngine), { loading: LoadingPane });
const ImageEngine = dynamic(() => import("./ImageEngine").then((m) => m.ImageEngine), { loading: LoadingPane });
const PdfEngine = dynamic(() => import("./PdfEngine").then((m) => m.PdfEngine), { loading: LoadingPane });
const OfficeEngine = dynamic(() => import("./OfficeEngine").then((m) => m.OfficeEngine), { loading: LoadingPane });
const DocEngine = dynamic(() => import("./DocEngine").then((m) => m.DocEngine), { loading: LoadingPane });
const FilesEngine = dynamic(() => import("./FilesEngine").then((m) => m.FilesEngine), { loading: LoadingPane });
const MediaEngine = dynamic(() => import("./MediaEngine").then((m) => m.MediaEngine), { loading: LoadingPane });

export function ToolEngineRouter({ tool }: { tool: ToolDefinition }) {
  switch (tool.engine) {
    case "text":
      return <TextEngine key={tool.slug} tool={tool} />;
    case "convert":
      return <ConvertEngine key={tool.slug} tool={tool} />;
    case "calc":
      return <CalcEngine key={tool.slug} tool={tool} />;
    case "dev":
      return <DevEngine key={tool.slug} tool={tool} />;
    case "security":
      return <SecurityEngine key={tool.slug} tool={tool} />;
    case "design":
      return <DesignEngine key={tool.slug} tool={tool} />;
    case "student":
      return <StudentEngine key={tool.slug} tool={tool} />;
    case "data":
      return <DataEngine key={tool.slug} tool={tool} />;
    case "utility":
      return <UtilityEngine key={tool.slug} tool={tool} />;
    case "image":
      return <ImageEngine key={tool.slug} tool={tool} />;
    case "pdf":
      return <PdfEngine key={tool.slug} tool={tool} />;
    case "office":
      return <OfficeEngine key={tool.slug} tool={tool} />;
    case "doc":
      return <DocEngine key={tool.slug} tool={tool} />;
    case "files":
      return <FilesEngine key={tool.slug} tool={tool} />;
    case "media":
      return <MediaEngine key={tool.slug} tool={tool} />;
    default:
      return <TextEngine key={tool.slug} tool={tool} />;
  }
}
