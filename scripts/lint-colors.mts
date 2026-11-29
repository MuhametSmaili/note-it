import { globSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parse, walk } from "@eslint/css-tree";
import { findRawColor } from "./color-values.mts";

const paletteFile = path.resolve("src/styles/tailwind.css");

export function lintColors(filename: string, css: string) {
  const diagnostics: string[] = [];
  const ast = parse(css, { filename, positions: true, parseCustomProperty: true });
  const hasPalette = path.resolve(filename) === paletteFile;
  walk(ast, (node) => {
    if (node.type !== "Declaration" || (hasPalette && node.property.startsWith("--palette-"))) return;
    const color = findRawColor(node.value, node.property);
    if (color?.loc) {
      const { line, column } = color.loc.start;
      diagnostics.push(`${filename}:${line}:${column}: Use a color token from src/styles/tailwind.css.`);
    }
  });
  return diagnostics;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const suppliedFiles = process.argv.slice(2);
  const files = suppliedFiles.length ? suppliedFiles : globSync("src/**/*.css");
  const diagnostics = files.flatMap((file) => lintColors(file, readFileSync(file, "utf8")));
  if (diagnostics.length > 0) {
    console.error(diagnostics.join("\n"));
    process.exitCode = 1;
  }
}
