import fs from "fs";
import path from "path";

const root = process.cwd();
const toolsDir = path.join(root, "src/data/tools");
const enginesDir = path.join(root, "src/components/engines");

const ENGINE_FILE_MAP = {
  text: "TextEngine.tsx",
  image: "ImageEngine.tsx",
  pdf: "PdfEngine.tsx",
  office: "OfficeEngine.tsx",
  dev: "DevEngine.tsx",
  data: "DataEngine.tsx",
  design: "DesignEngine.tsx",
  convert: "ConvertEngine.tsx",
  calc: "CalcEngine.tsx",
  utility: "UtilityEngine.tsx",
  security: "SecurityEngine.tsx",
  student: "StudentEngine.tsx",
  doc: "DocEngine.tsx",
  files: "FilesEngine.tsx",
  media: "MediaEngine.tsx",
};

const engineSources = Object.fromEntries(
  Object.entries(ENGINE_FILE_MAP).map(([id, file]) => [
    id,
    fs.readFileSync(path.join(enginesDir, file), "utf8"),
  ])
);

const missingModes = [];
const byEngine = {};

for (const file of fs.readdirSync(toolsDir).filter((f) => f.endsWith(".ts") && f !== "index.ts")) {
  const src = fs.readFileSync(path.join(toolsDir, file), "utf8");
  const blocks = src.split(/\{\s*\r?\n\s*slug:/).slice(1);
  for (const b of blocks) {
    const slug = b.match(/^\s*"([^"]+)"/)?.[1];
    const engine = b.match(/engine:\s*"([^"]+)"/)?.[1];
    const mode = b.match(/mode:\s*"([^"]+)"/)?.[1];
    if (!slug || !engine || !mode) continue;
    if (!byEngine[engine]) byEngine[engine] = new Set();
    byEngine[engine].add(mode);

    const engSrc = engineSources[engine] || "";
    const hasLiteral = engSrc.includes(`"${mode}"`) || engSrc.includes(`'${mode}'`) || engSrc.includes(`${mode}:`);
    if (!hasLiteral) {
      missingModes.push({ slug, engine, mode });
    }
  }
}

console.log("=== ENGINE MODE COVERAGE ===");
for (const [eng, modes] of Object.entries(byEngine).sort()) {
  console.log(`  ${eng}: ${modes.size} modes`);
}

if (missingModes.length > 0) {
  console.log("\nMODES NOT EXPLICITLY REFERENCED IN ENGINE:");
  for (const m of missingModes) {
    console.log(`  - ${m.slug} (${m.engine} -> "${m.mode}")`);
  }
} else {
  console.log("\nPASS: Every single tool mode is explicitly handled in its engine!");
}
