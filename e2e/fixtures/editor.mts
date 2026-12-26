import type { Page } from "@playwright/test";

const isMac = process.platform === "darwin";

/**
 * Keyboard shortcuts of the editor. On macOS the caret goes to the start or end of the note with Cmd+Up and
 * Cmd+Down: Chromium does not move it for Cmd+Home and Cmd+End there.
 */
export const shortcuts = {
  focusMode: "ControlOrMeta+Shift+KeyF",
  typewriterMode: "ControlOrMeta+Alt+KeyT",
  noteStart: isMac ? "Meta+ArrowUp" : "Control+Home",
  noteEnd: isMac ? "Meta+ArrowDown" : "Control+End",
};

export async function openEditor(page: Page, extensionUrl: string, lines = 0) {
  await page.setViewportSize({ width: 800, height: 600 });
  await page.goto(`${extensionUrl}/popup.html`);
  const editor = page.locator('[contenteditable="true"]');
  await editor.click();
  if (lines > 0)
    await editor.evaluate((element, count) => {
      element.innerHTML = Array.from({ length: count }, (_, index) => `<p>Line ${index + 1}</p>`).join("");
    }, lines);
  return editor;
}

export const caretRect = (page: Page) =>
  page.evaluate(() => {
    const rect = window.getSelection()?.getRangeAt(0).getBoundingClientRect();
    return { top: rect?.top ?? -Infinity, bottom: rect?.bottom ?? Infinity };
  });
