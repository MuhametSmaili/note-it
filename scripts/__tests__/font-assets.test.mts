import { readFile, readdir } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { expect, it } from "vitest";

const require = createRequire(import.meta.url);
const licenses = {
  "allo-OFL.txt": path.join(path.dirname(require.resolve("allo-font/package.json")), "OFL.txt"),
  "ibm-plex-mono-OFL.txt": require.resolve("@fontsource/ibm-plex-mono/LICENSE"),
  "newsreader-OFL.txt": require.resolve("@fontsource-variable/newsreader/LICENSE"),
};

it.each(["chrome", "firefox"])("packages the editor fonts as WOFF2 with their licenses for %s", async (target) => {
  const root = new URL(`../../build/${target}/`, import.meta.url);
  const fonts = (await readdir(new URL("assets/", root))).filter((file) => /\.(woff2?|ttf|otf)$/.test(file));

  expect(fonts).toHaveLength(15);
  expect(fonts.filter((file) => !file.endsWith(".woff2"))).toEqual([]);
  expect((await readdir(new URL("licenses/", root))).toSorted()).toEqual(Object.keys(licenses));
  for (const [name, source] of Object.entries(licenses)) {
    expect(await readFile(new URL(`licenses/${name}`, root), "utf8")).toBe(await readFile(source, "utf8"));
  }
});
