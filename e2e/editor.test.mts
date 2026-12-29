import { expect, seedStorage, test } from "./fixtures/extension.mts";
import { caretRect, openEditor, shortcuts } from "./fixtures/editor.mts";

test("autosaves formatted editor changes into a new note", async ({ page, serviceWorker, extensionUrl }) => {
  await seedStorage(serviceWorker);
  await page.goto(`${extensionUrl}/popup.html`);
  const editor = page.locator('[contenteditable="true"]');

  await editor.fill("Autosaved note");
  await editor.press("ControlOrMeta+A");
  await page.getByRole("button", { name: "Bold", exact: true }).click();
  await page.getByRole("button", { name: "Underline", exact: true }).click();

  await expect(page.getByRole("button", { name: "Bold", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Underline", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect
    .poll(() => serviceWorker.evaluate(() => noteItTestStorage.notes()))
    .toMatchObject([
      {
        title: "Autosaved note",
        noteContent: {
          type: "doc",
          content: [
            {
              type: "paragraph",
              content: [{ type: "text", text: "Autosaved note", marks: [{ type: "bold" }, { type: "underline" }] }],
            },
          ],
        },
      },
    ]);
});

test("reopens the last edited note in a new view", async ({ page, context, serviceWorker, extensionUrl }) => {
  await seedStorage(serviceWorker);
  await page.goto(`${extensionUrl}/popup.html`);
  await page.locator('[contenteditable="true"]').fill("Continue here");
  await expect.poll(() => serviceWorker.evaluate(() => noteItTestStorage.notes())).toHaveLength(1);

  const other = await context.newPage();
  await other.goto(`${extensionUrl}/popup.html`);

  await expect(other.locator('[contenteditable="true"]')).toHaveText("Continue here");
});

test("keeps the last line in view at the end of a long note", async ({ page, serviceWorker, extensionUrl }) => {
  await seedStorage(serviceWorker);
  await openEditor(page, extensionUrl, 60);

  await page.keyboard.press(shortcuts.noteEnd);

  await expect.poll(async () => (await caretRect(page)).bottom).toBeLessThanOrEqual(600 - 16);
});

test("keeps the line being typed clear of the toolbar when moving up", async ({
  page,
  serviceWorker,
  extensionUrl,
}) => {
  await seedStorage(serviceWorker);
  const editor = await openEditor(page, extensionUrl, 60);
  await page.keyboard.press(shortcuts.noteEnd);
  const note = await editor.boundingBox();

  for (let line = 0; line < 30; line++) await page.keyboard.press("ArrowUp");

  await expect(editor.getByText("Line 30", { exact: true })).toBeInViewport();
  await expect.poll(async () => (await caretRect(page)).top).toBeGreaterThanOrEqual((note?.y ?? 0) + 16);
});
