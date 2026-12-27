#!/usr/bin/env node
// Generates, from meta/components.json and meta/classes.json (the one source
// of the package's documentation metadata):
//   dist/custom-elements.json        the Custom Elements Manifest (schema 2.1.0)
//   dist/vscode.html-custom-data.json VS Code HTML custom data (tags, attributes, cdoc- classes)
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => JSON.parse(readFileSync(join(root, f), "utf8"));
const { version } = read("package.json");
const components = read("meta/components.json");
const classes = read("meta/classes.json");
const docs = `https://github.com/capricode/docs-ui/blob/v${version}/README.md`;
mkdirSync(join(root, "dist"), { recursive: true });

const manifest = {
  schemaVersion: "2.1.0",
  readme: "README.md",
  modules: [{
    kind: "javascript-module",
    path: "cdoc.js",
    declarations: Object.entries(components).map(([tag, c]) => ({
      kind: "class",
      name: c.class,
      tagName: tag,
      customElement: true,
      summary: c.summary,
      description: c.description,
      superclass: { name: "HTMLElement" },
      attributes: c.attributes.map((a) => ({
        name: a.name,
        type: { text: a.type },
        ...(a.default ? { default: a.default } : {}),
        ...(a.description ? { description: a.description } : {}),
        fieldName: (c.properties.find((p) => (p.attribute || p.name) === a.name) || {}).name,
      })),
      members: [
        ...c.properties.map((p) => ({ kind: "field", name: p.name, type: { text: p.type }, ...(p.readonly ? { readonly: true } : {}), ...(p.description ? { description: p.description } : {}), ...(p.attribute || c.attributes.some((a) => a.name === p.name) ? { attribute: p.attribute || p.name } : {}) })),
        ...c.methods.map((m) => ({ kind: "method", name: m.name, ...(m.description ? { description: m.description } : {}) })),
      ],
      events: c.events.map((e) => ({ name: e.name, type: { text: e.type }, description: e.description })),
    })),
    exports: Object.entries(components).flatMap(([tag, c]) => [
      { kind: "js", name: c.class, declaration: { name: c.class, module: "cdoc.js" } },
      { kind: "custom-element-definition", name: tag, declaration: { name: c.class, module: "cdoc.js" } },
    ]),
  }],
};
writeFileSync(join(root, "dist", "custom-elements.json"), JSON.stringify(manifest, null, 2) + "\n");

const md = (s) => ({ kind: "markdown", value: s });
const data = {
  version: 1.1,
  tags: Object.entries(components).map(([tag, c]) => ({
    name: tag,
    description: md(`${c.summary}\n\n${c.description}\n\nEvents: ${c.events.map((e) => `\`${e.name}\``).join(", ")}.`),
    attributes: c.attributes.map((a) => ({
      name: a.name,
      description: md(`${a.description || ""}${a.default ? ` Default: \`${a.default}\`.` : ""}`.trim() || a.name),
      ...(a.type === "boolean" ? { valueSet: "v" } : {}),
    })),
    references: [{ name: "cdoc README", url: `${docs}#${tag}` }],
  })),
  globalAttributes: [{
    name: "class",
    description: md("cdoc classes: see the README."),
    values: Object.entries(classes).map(([name, description]) => ({ name, description: md(description) })),
  }],
  valueSets: [{ name: "v", values: [] }],
};
writeFileSync(join(root, "dist", "vscode.html-custom-data.json"), JSON.stringify(data, null, 2) + "\n");
console.log(`dist/custom-elements.json, dist/vscode.html-custom-data.json (${Object.keys(components).length} elements, ${Object.keys(classes).length} classes)`);
