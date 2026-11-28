import { editorDefaults } from "@utils/editor-appearance";
import { editorStyle } from "../use-editor-appearance.hook";

test("caps the note width only in a window", () => {
  const comfortable = { ...editorDefaults, editorWidth: "comfortable" } as const;

  expect(editorStyle(comfortable, false)["--editor-max-width"]).toBe("34em");
  expect(editorStyle(comfortable, true)["--editor-max-width"]).toBe("100%");
});

test("uses the chosen font family", () => {
  expect(editorStyle({ ...editorDefaults, editorFont: "serif" }, false)["--editor-font"]).toBe("var(--font-serif)");
});
