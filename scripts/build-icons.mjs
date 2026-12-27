#!/usr/bin/env node
// dist/icons.svg: the app's sprite (src/icons/app.svg) plus cdoc's own
// symbols (src/icons/cdoc.svg). cdoc.js has the same two built in.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const symbols = (f) => [...readFileSync(join(root, "src", "icons", f), "utf8").matchAll(/<symbol[\s\S]*?<\/symbol>/g)].map((m) => m[0]);
const app = symbols("app.svg"), own = symbols("cdoc.svg");
const ids = (list) => list.map((s) => s.match(/id="([^"]+)"/)[1]);
const clash = ids(own).filter((id) => ids(app).includes(id));
if (clash.length) { console.error(`build-icons: cdoc.svg repeats icons the app has now: ${clash.join(", ")} (remove them from src/icons/cdoc.svg)`); process.exit(1); }
writeFileSync(join(root, "dist", "icons.svg"), `<svg xmlns="http://www.w3.org/2000/svg">
<!-- cdoc icons: 24×24, stroked with currentColor; the stroke comes from the page's CSS (.cdoc-i). -->
${[...app, ...own].join("\n")}
</svg>
`);
console.log(`dist/icons.svg (${app.length + own.length} icons)`);
