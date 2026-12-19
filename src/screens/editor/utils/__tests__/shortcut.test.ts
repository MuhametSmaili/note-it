import { matchesShortcut, typewriterModeShortcut } from "../shortcut";

const keyT = (init: KeyboardEventInit) => new KeyboardEvent("keydown", { code: "KeyT", ...init });

it("matches Ctrl+Alt+T", () => {
  expect(matchesShortcut(keyT({ ctrlKey: true, altKey: true }), typewriterModeShortcut)).toBe(true);
});

it("ignores AltGr+T, which Windows reports as Ctrl+Alt", () => {
  expect(matchesShortcut(keyT({ ctrlKey: true, altKey: true, modifierAltGraph: true }), typewriterModeShortcut)).toBe(
    false,
  );
});
