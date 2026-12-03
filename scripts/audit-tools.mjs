import fs from "fs";
import path from "path";

const toolsDir = path.resolve("src/data/tools");
const files = fs
  .readdirSync(toolsDir)
  .filter((f) => f.endsWith(".ts") && f !== "index.ts");

const slugs = new Map();
const counts = {};
let total = 0;

for (const file of files) {
  const src = fs.readFileSync(path.join(toolsDir, file), "utf8");
  const matches = [...src.matchAll(/slug:\s*"([^"]+)"/g)];
  counts[file.replace(".ts", "")] = matches.length;
  total += matches.length;
  for (const m of matches) {
    const slug = m[1];
    if (slugs.has(slug)) {
      console.error(`DUPLICATE SLUG: "${slug}" in ${file} and ${slugs.get(slug)}`);
      process.exit(1);
    }
    slugs.set(slug, file);
  }
}

console.log("Category counts:", counts);
console.log("Total unique tools:", total);

if (total < 548) {
  console.error(`Expected at least 548 tools, got ${total}`);
  process.exit(1);
}

console.log(`PASS: ${total} unique tools verified!`);
