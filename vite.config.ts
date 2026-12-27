import { defineConfig } from "vite";
import { readFileSync } from "node:fs";

const { version } = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));

// Library build: dist/cdoc.js (the custom elements) and dist/lm.js (the
// optional bridges to the page runtime), plain ES modules without imports of
// their own, so a page links them by URL. public/ (fonts, icons) is copied
// as is; cdoc.css is built by scripts/build-css.mjs.
export default defineConfig({
  define: { __CDOC_VERSION__: JSON.stringify(version) },
  build: {
    target: "es2022",
    outDir: "dist",
    emptyOutDir: true,
    sourcemap: true,
    minify: true,
    lib: {
      entry: { cdoc: "src/cdoc.ts", lm: "src/lm.ts" },
      formats: ["es"],
      fileName: (_format, name) => `${name}.js`,
    },
    rollupOptions: { output: { chunkFileNames: "[name].js", minify: true } as object },
  },
});
