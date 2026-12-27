#!/usr/bin/env node
// A static server for the demo and the tests, laid out like Capricode Docs:
//   /ui/<version>/…  → dist/   (exact version from package.json)
//   /demo/…          → demo/
//   /                → redirect to /demo/
// Usage: node scripts/serve.mjs [port]   (default 4174)
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const { version } = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
const port = Number(process.argv[2] || process.env.PORT || 4174);
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".json": "application/json", ".map": "application/json", ".ts": "text/plain; charset=utf-8", ".txt": "text/plain; charset=utf-8" };

function resolve(url) {
  const path = decodeURIComponent(url.split("?")[0]);
  const ui = `/ui/${version}/`;
  if (path.startsWith(ui)) return join(root, "dist", path.slice(ui.length));
  if (path.startsWith("/demo/")) return join(root, "demo", path.slice(6) || "index.html");
  return null;
}

createServer(async (req, res) => {
  if (req.url === "/" || req.url === "/demo") { res.writeHead(302, { Location: "/demo/" }); res.end(); return; }
  let file = resolve(req.url || "/");
  if (!file || !normalize(file).startsWith(root) || normalize(file).includes(`${sep}..${sep}`)) { res.writeHead(404); res.end("not found"); return; }
  try {
    if ((await stat(file)).isDirectory()) file = join(file, "index.html");
    const body = await readFile(file);
    res.writeHead(200, { "Content-Type": TYPES[extname(file)] || "application/octet-stream", "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" });
    res.end(body);
  } catch { res.writeHead(404); res.end("not found"); }
}).listen(port, () => console.log(`cdoc demo: http://localhost:${port}/demo/  (dist at /ui/${version}/)`));
