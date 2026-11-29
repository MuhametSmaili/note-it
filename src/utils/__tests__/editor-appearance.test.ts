import { editorAppearance, editorDefaults } from "../editor-appearance";

test("uses the defaults when nothing is stored", () => {
  expect(editorAppearance({})).toEqual(editorDefaults);
});

test("keeps stored values that are allowed", () => {
  const stored = {
    editorFont: "mono",
    editorFontSize: 20,
    lineSpacing: 1,
    paragraphSpacing: 16,
    coloredHeadings: false,
    editorWidth: "full",
  } as const;

  expect(editorAppearance(stored)).toEqual(stored);
});

test("replaces unknown or out-of-range values with their defaults", () => {
  expect(
    editorAppearance({
      editorFont: "comic",
      editorFontSize: 40,
      lineSpacing: "2",
      paragraphSpacing: -1,
      coloredHeadings: "yes",
      editorWidth: "narrow",
    }),
  ).toEqual(editorDefaults);
});
