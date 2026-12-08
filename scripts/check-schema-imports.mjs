// Usage: node scripts/check-schema-imports.mjs
// Fails (exit 1) if any file imports a name from "@/db/schema" that schema.ts does not export.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const walk = (d) =>
  readdirSync(d).flatMap((f) => {
    const p = join(d, f);
    return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(p) ? [p] : [];
  });

const schema = readFileSync("src/db/schema.ts", "utf8");
const exported = new Set([...schema.matchAll(/export\s+(?:const|type|function|class|enum)\s+([A-Za-z0-9_]+)/g)].map((m) => m[1]));

let bad = 0;
const used = new Set();
for (const file of walk("src")) {
  const src = readFileSync(file, "utf8");
  for (const m of src.matchAll(/import\s+(?:type\s+)?\{([^}]+)\}\s+from\s+["'](?:@\/db\/schema|(?:\.{1,2}\/)+(?:db\/)?schema)["']/g)) {
    for (const raw of m[1].split(",")) {
      const name = raw.trim().replace(/^type\s+/, "").split(/\s+as\s+/)[0];
      if (!name) continue;
      used.add(name);
      if (!exported.has(name)) {
        bad++;
        console.error(`MISSING EXPORT "${name}" imported in ${file}`);
      }
    }
  }
}
console.log(`schema exports: ${exported.size}; distinct names imported: ${used.size}; missing: ${bad}`);
process.exit(bad ? 1 : 0);
