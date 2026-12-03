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
      return <TextEngine tool={tool} />;
    case "convert":
      return <ConvertEngine tool={tool} />;
    case "calc":
      return <CalcEngine tool={tool} />;
    case "dev":
      return <DevEngine tool={tool} />;
    case "security":
      return <SecurityEngine tool={tool} />;
    case "design":
      return <DesignEngine tool={tool} />;
    case "student":
      return <StudentEngine tool={tool} />;
    case "data":
      return <DataEngine tool={tool} />;
    case "utility":
      return <UtilityEngine tool={tool} />;
    case "image":
      return <ImageEngine tool={tool} />;
    case "pdf":
      return <PdfEngine tool={tool} />;
    case "office":
      return <OfficeEngine tool={tool} />;
    case "doc":
      return <DocEngine tool={tool} />;
    case "files":
      return <FilesEngine tool={tool} />;
    case "media":
      return <MediaEngine tool={tool} />;
    default:
      return <TextEngine tool={tool} />;
  }
}
