import { readFile, readdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { expect, it } from "vitest";

const require = createRequire(import.meta.url);
const licenses = {
  "figtree-OFL.txt": "@fontsource-variable/figtree/LICENSE",
  "ibm-plex-mono-OFL.txt": "@fontsource/ibm-plex-mono/LICENSE",
  "newsreader-OFL.txt": "@fontsource-variable/newsreader/LICENSE",
};

it.each(["chrome", "firefox"])("packages the editor fonts as WOFF2 with their licenses for %s", async (target) => {
  const root = new URL(`../../build/${target}/`, import.meta.url);
  const fonts = (await readdir(new URL("assets/", root))).filter((file) => /\.(woff2?|ttf|otf)$/.test(file));

  expect(fonts).toHaveLength(16);
  expect(fonts.filter((file) => !file.endsWith(".woff2"))).toEqual([]);
  expect((await readdir(new URL("licenses/", root))).toSorted()).toEqual(Object.keys(licenses));
  for (const [name, source] of Object.entries(licenses)) {
    expect(await readFile(new URL(`licenses/${name}`, root), "utf8")).toBe(
      await readFile(require.resolve(source), "utf8"),
    );
  }
});
