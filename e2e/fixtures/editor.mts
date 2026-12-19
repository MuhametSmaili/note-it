import type { Page } from "@playwright/test";

export const shortcuts = {
  focusMode: "ControlOrMeta+Shift+KeyF",
  typewriterMode: "ControlOrMeta+Alt+KeyT",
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
