import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";

// Stage only browser JavaScript. Never rewrite Next's hashed assets in place.
const chunks = ".next/static/chunks/app";
const stage = ".next/bla";
if (!existsSync(".next/BUILD_ID") || !existsSync(chunks)) {
  throw new Error("Run npm run build before staging the production app route files.");
}
const files = readdirSync(chunks, { recursive: true, withFileTypes: true }) 
  .filter(entry => entry.isFile() && entry.name.endsWith(".js"));
if (!files.length) throw new Error("No browser JavaScript found.");
rmSync(stage, { recursive: true, force: true });
for (const file of files) {
  const source = join(file.parentPath, file.name);
  const target = join(stage, "dist", source.slice(chunks.length));
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(source, target);
}
console.log(`Staged ${files.length} app route files in ${stage}/dist for BLA testing.`);
