import type { Page } from "@playwright/test";
import { expect, seedStorage, test } from "./fixtures/extension.mts";
import { openEditor, shortcuts } from "./fixtures/editor.mts";

const distanceFromMiddle = (page: Page) =>
  page.evaluate(() => {
    const caret = window.getSelection()?.getRangeAt(0).getBoundingClientRect();
    const note = document.querySelector(".note-editor .ProseMirror")?.getBoundingClientRect();
    if (!caret || !note) return Infinity;
    return Math.abs((caret.top + caret.bottom) / 2 - (note.top + note.bottom) / 2);
  });

const moveToLine = async (page: Page, line: number) => {
  await page.keyboard.press("ControlOrMeta+Home");
  for (let step = 1; step < line; step++) await page.keyboard.press("ArrowDown");
};

const bottomPadding = (page: Page) =>
  page.locator(".note-editor .ProseMirror").evaluate((element) => getComputedStyle(element).paddingBottom);

test("turns on from the More menu and puts the line in the middle", async ({ page, serviceWorker, extensionUrl }) => {
  await seedStorage(serviceWorker);
  const editor = await openEditor(page, extensionUrl, 60);
  await moveToLine(page, 21);
  const more = page.getByRole("button", { name: "More", exact: true });
  const item = page.getByRole("menuitemcheckbox", { name: "Typewriter mode", exact: true });

  await more.click();
  await item.click();

  await expect(editor).toBeFocused();
  await expect.poll(() => distanceFromMiddle(page)).toBeLessThanOrEqual(1);
  await more.click();
  await expect(item).toHaveAttribute("aria-checked", "true");
});

test("keeps the line moved to with the keys in the middle", async ({ page, serviceWorker, extensionUrl }) => {
  await seedStorage(serviceWorker);
  await openEditor(page, extensionUrl, 60);
  await page.keyboard.press(shortcuts.typewriterMode);

  await moveToLine(page, 21);

  await expect.poll(() => distanceFromMiddle(page)).toBeLessThanOrEqual(1);
});

test("brings the last line up to the middle while typing", async ({ page, serviceWorker, extensionUrl }) => {
  await seedStorage(serviceWorker);
  await openEditor(page, extensionUrl, 60);
  await page.keyboard.press(shortcuts.typewriterMode);
  await page.keyboard.press("ControlOrMeta+End");

  await page.keyboard.type(" and more");

  await expect.poll(() => distanceFromMiddle(page)).toBeLessThanOrEqual(1);
});

test("leaves the view alone on a click", async ({ page, serviceWorker, extensionUrl }) => {
  await seedStorage(serviceWorker);
  const editor = await openEditor(page, extensionUrl, 60);
  await page.keyboard.press(shortcuts.typewriterMode);
  await moveToLine(page, 31);
  await expect.poll(() => distanceFromMiddle(page)).toBeLessThanOrEqual(1);
  const scrolled = await editor.evaluate((element) => element.scrollTop);

  await editor.getByText("Line 25", { exact: true }).click();

  expect(await editor.evaluate((element) => element.scrollTop)).toBe(scrolled);
});

test("stays on after reopening", async ({ page, serviceWorker, extensionUrl }) => {
  await seedStorage(serviceWorker);
  await openEditor(page, extensionUrl);
  await page.keyboard.press(shortcuts.typewriterMode);
  await expect.poll(() => bottomPadding(page)).toBe("300px");

  await page.reload();

  await expect.poll(() => bottomPadding(page)).toBe("300px");
});

test("turns off with the same shortcut and keeps the line in view", async ({ page, serviceWorker, extensionUrl }) => {
  await seedStorage(serviceWorker);
  await openEditor(page, extensionUrl, 60);
  await page.keyboard.press(shortcuts.typewriterMode);
  await page.keyboard.press("ControlOrMeta+End");
  await expect.poll(() => distanceFromMiddle(page)).toBeLessThanOrEqual(1);

  await page.keyboard.press(shortcuts.typewriterMode);

  await expect.poll(() => bottomPadding(page)).toBe("16px");
  await expect(page.getByText("Line 60", { exact: true })).toBeInViewport();
});

test("keeps the line in the middle when focus mode starts and ends", async ({ page, serviceWorker, extensionUrl }) => {
  await seedStorage(serviceWorker);
  await openEditor(page, extensionUrl, 60);
  await page.keyboard.press(shortcuts.typewriterMode);
  await moveToLine(page, 21);
  await expect.poll(() => distanceFromMiddle(page)).toBeLessThanOrEqual(1);

  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("menuitem", { name: "Focus mode", exact: true }).click();

  await expect(page.getByRole("navigation", { name: "Main" })).toHaveCount(0);
  await expect.poll(() => distanceFromMiddle(page)).toBeLessThanOrEqual(1);

  await page.mouse.move(200, 200);
  await page.getByRole("button", { name: "Exit focus · Esc", exact: true }).click();

  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  await expect.poll(() => distanceFromMiddle(page)).toBeLessThanOrEqual(1);
});

test("ignores the shortcut while the delete confirmation is open", async ({ page, serviceWorker, extensionUrl }) => {
  await seedStorage(serviceWorker);
  await openEditor(page, extensionUrl);
  await page.keyboard.type("Keep me");
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("menuitem", { name: "Delete note", exact: true }).click();

  await page.keyboard.press(shortcuts.typewriterMode);

  await expect(page.getByRole("button", { name: "Yes", exact: true })).toBeVisible();
  await expect(page.locator(".note-editor")).not.toHaveAttribute("data-typewriter");
});
