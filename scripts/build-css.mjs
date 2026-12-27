#!/usr/bin/env node
// Builds dist/cdoc.css from src/css/index.css: inlines the @imports (a
// `layer(name)` import becomes an @layer block) and puts the version on top.
// No other processing: the output is the source, readable, comments kept.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const dir = join(root, "src", "css");

function inline(file) {
  const css = readFileSync(join(dir, file), "utf8");
  return css.replace(/^@import\s+"([^"]+)"(?:\s+layer\(([\w.-]+)\))?\s*;\s*$/gm, (_, f, layer) => {
    const body = inline(f).trim();
    return layer ? `/* ${f} */\n@layer ${layer} {\n${body}\n}\n` : `/* ${f} */\n${body}\n`;
  });
}

const out = `/*! cdoc ${version} | MIT licence | https://github.com/capricode/docs-ui */\n` + inline("index.css");
mkdirSync(join(root, "dist"), { recursive: true });
writeFileSync(join(root, "dist", "cdoc.css"), out);
console.log(`dist/cdoc.css ${(out.length / 1024).toFixed(1)} kB`);
