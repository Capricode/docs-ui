#!/usr/bin/env node
// Copies types/cdoc.d.ts to dist/ with the version filled in, and the font
// licence next to the fonts (public/ is copied by Vite already).
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const dts = readFileSync(join(root, "types", "cdoc.d.ts"), "utf8").replaceAll("__VERSION__", version);
writeFileSync(join(root, "dist", "cdoc.d.ts"), dts);
console.log("dist/cdoc.d.ts");
