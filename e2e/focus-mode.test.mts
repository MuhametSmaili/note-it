import { expect, seedStorage, test } from "./fixtures/extension.mts";
import { caretRect, openEditor, shortcuts } from "./fixtures/editor.mts";

const exitButton = "Exit focus · Esc";

test("hides the sidebar and toolbar from the More menu", async ({ page, serviceWorker, extensionUrl }) => {
  await seedStorage(serviceWorker);
  const editor = await openEditor(page, extensionUrl);
  const more = page.getByRole("button", { name: "More", exact: true });

  await more.click();
  await page.getByRole("menuitem", { name: "Focus mode", exact: true }).click();

  await expect(page.getByRole("navigation", { name: "Main" })).toHaveCount(0);
  await expect(more).toHaveCount(0);
  await expect(editor).toBeFocused();
});

test("comes back with Esc and keeps what was typed", async ({ page, serviceWorker, extensionUrl }) => {
  await seedStorage(serviceWorker);
  const editor = await openEditor(page, extensionUrl);
  await page.keyboard.press(shortcuts.focusMode);
  await page.keyboard.type("Quiet note");

  await page.keyboard.press("Escape");

  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  await expect(page.getByRole("button", { name: "More", exact: true })).toBeVisible();
  await expect(editor).toHaveText("Quiet note");
  await expect(editor).toBeFocused();
});

test("turns off with the same shortcut", async ({ page, serviceWorker, extensionUrl }) => {
  await seedStorage(serviceWorker);
  await openEditor(page, extensionUrl);
  await page.keyboard.press(shortcuts.focusMode);

  await page.keyboard.press(shortcuts.focusMode);

  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
});

test("leaves with the exit button", async ({ page, serviceWorker, extensionUrl }) => {
  await seedStorage(serviceWorker);
  const editor = await openEditor(page, extensionUrl);
  const exit = page.getByRole("button", { name: exitButton, exact: true });
  await page.keyboard.press(shortcuts.focusMode);
  await page.mouse.move(200, 200);

  await exit.click();

  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  await expect(exit).toHaveCount(0);
  await expect(editor).toBeFocused();
});

test("hides the exit button while typing and shows it again when the mouse moves", async ({
  page,
  serviceWorker,
  extensionUrl,
}) => {
  await seedStorage(serviceWorker);
  await openEditor(page, extensionUrl);
  const exit = page.getByRole("button", { name: exitButton, exact: true });
  await page.keyboard.press(shortcuts.focusMode);
  await expect(exit).toHaveCSS("opacity", "1");
  await page.keyboard.type("Writing");
  await expect(exit).toHaveCSS("opacity", "0");

  await page.mouse.move(300, 300);

  await expect(exit).not.toHaveCSS("opacity", "0");
});

test("ignores the shortcut while the delete confirmation is open", async ({ page, serviceWorker, extensionUrl }) => {
  await seedStorage(serviceWorker);
  await openEditor(page, extensionUrl);
  await page.keyboard.type("Keep me");
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("menuitem", { name: "Delete note", exact: true }).click();

  await page.keyboard.press(shortcuts.focusMode);

  await expect(page.getByRole("button", { name: "Yes", exact: true })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
});

test("Esc closes an open slash menu and stays in focus mode", async ({ page, serviceWorker, extensionUrl }) => {
  await seedStorage(serviceWorker);
  await openEditor(page, extensionUrl);
  const commands = page.getByRole("menu", { name: "Commands" });
  await page.keyboard.press(shortcuts.focusMode);
  await page.keyboard.type("/");
  await expect(commands).toBeVisible();

  await page.keyboard.press("Escape");

  await expect(commands).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Main" })).toHaveCount(0);
});

test("keeps the line being typed above the exit button", async ({ page, serviceWorker, extensionUrl }) => {
  await seedStorage(serviceWorker);
  await openEditor(page, extensionUrl, 40);
  await page.keyboard.press("ControlOrMeta+End");

  await page.keyboard.press(shortcuts.focusMode);

  await expect.poll(async () => (await caretRect(page)).bottom).toBeLessThanOrEqual(600 - 40);
});
