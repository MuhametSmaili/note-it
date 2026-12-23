import { richNote } from "../test/fixtures/rich-note";
import { expect, seedStorage, test } from "./fixtures/extension.mts";

test("moves tools into the More menu in a narrow window and back when it widens", async ({
  page,
  serviceWorker,
  extensionUrl,
}) => {
  await seedStorage(serviceWorker);
  await page.setViewportSize({ width: 420, height: 700 });
  await page.goto(`${extensionUrl}/popup.html`);
  const editor = page.locator('[contenteditable="true"]');
  await editor.fill("Narrow toolbar");

  await expect(page.getByRole("button", { name: "Clear formatting", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Bold", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Italic", exact: true })).toBeVisible();
  const more = await page.getByRole("button", { name: "More", exact: true }).boundingBox();
  expect((more?.x ?? Infinity) + (more?.width ?? 0)).toBeLessThanOrEqual(420);

  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("menuitemcheckbox", { name: "Blockquote", exact: true }).click();

  await expect(editor.locator("blockquote")).toHaveText("Narrow toolbar");
  await page.setViewportSize({ width: 1000, height: 700 });
  await expect(page.getByRole("button", { name: "Clear formatting", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Blockquote", exact: true })).toHaveAttribute("aria-pressed", "true");
});

test("deletes the open note from the More menu", async ({ page, serviceWorker, extensionUrl }) => {
  await seedStorage(serviceWorker, { notes: [richNote], currentNote: richNote });
  await page.goto(`${extensionUrl}/popup.html`);
  const editor = page.locator('[contenteditable="true"]');
  await expect(editor).toContainText(richNote.title);

  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("menuitem", { name: "Delete note", exact: true }).click();
  await page.getByRole("button", { name: "Yes", exact: true }).click();

  await expect(editor).toHaveText("");
  await expect(editor).toBeFocused();
  await expect.poll(() => serviceWorker.evaluate(() => noteItTestStorage.notes())).toEqual([]);
  await page.getByRole("button", { name: "Collections", exact: true }).click();
  await expect(page.getByRole("button", { name: "select-note", exact: true })).toHaveCount(0);
});

test("deletes a new note with the keyboard", async ({ page, serviceWorker, extensionUrl }) => {
  await seedStorage(serviceWorker);
  await page.goto(`${extensionUrl}/popup.html`);
  const editor = page.locator('[contenteditable="true"]');
  await editor.fill("Throwaway note");
  await expect.poll(() => serviceWorker.evaluate(() => noteItTestStorage.notes())).toHaveLength(1);
  const more = page.getByRole("button", { name: "More", exact: true });

  await more.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "No", exact: true })).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");

  await expect(editor).toHaveText("");
  await expect.poll(() => serviceWorker.evaluate(() => noteItTestStorage.notes())).toEqual([]);
  await page.getByRole("button", { name: "More", exact: true }).click();
  await expect(page.getByRole("menuitem", { name: "Delete note", exact: true })).toBeDisabled();
});

test("keeps Tab inside the delete dialog", async ({ page, serviceWorker, extensionUrl }) => {
  const no = page.getByRole("button", { name: "No", exact: true });
  const yes = page.getByRole("button", { name: "Yes", exact: true });
  await seedStorage(serviceWorker);
  await page.goto(`${extensionUrl}/popup.html`);
  await page.locator('[contenteditable="true"]').fill("Throwaway draft");
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("menuitem", { name: "Delete note", exact: true }).click();
  await expect(no).toBeFocused();

  await page.keyboard.press("Tab");
  await expect(yes).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(no).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(yes).toBeFocused();
});

test("closes the More menu on a click outside it or on More again", async ({ page, serviceWorker, extensionUrl }) => {
  await seedStorage(serviceWorker);
  await page.goto(`${extensionUrl}/popup.html`);
  const more = page.getByRole("button", { name: "More", exact: true });
  const menu = page.getByRole("menu", { name: "More", exact: true });

  await more.click();
  await expect(menu).toBeVisible();
  await page.locator('[contenteditable="true"]').click();
  await expect(menu).toBeHidden();

  await more.click();
  await expect(menu).toBeVisible();
  await more.click();
  await expect(menu).toBeHidden();
  await expect(more).toBeFocused();
});
