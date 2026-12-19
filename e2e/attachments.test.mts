import type { Page } from "@playwright/test";
import { expect, seedStorage, test } from "./fixtures/extension.mts";
import { richNote } from "../test/fixtures/rich-note";

/** Paste a real PNG file into the editor, as the clipboard of a screenshot gives it. */
const pasteImage = (page: Page) =>
  page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 40;
    canvas.height = 20;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("No canvas context.");
    context.fillStyle = "#c33";
    context.fillRect(0, 0, 40, 20);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("No image.");
    const data = new DataTransfer();
    data.items.add(new File([blob], "shot.png", { type: "image/png" }));
    const editor = document.querySelector('[contenteditable="true"]');
    editor?.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  });

const shownImage = (page: Page) =>
  page.locator('[contenteditable="true"] img').evaluate((image: HTMLImageElement) => ({
    scheme: image.src.split(":")[0],
    loaded: image.complete && image.naturalWidth === 40,
  }));

test("stores a pasted image separately and shows it after reopening", async ({ page, serviceWorker, extensionUrl }) => {
  await seedStorage(serviceWorker);
  await page.goto(`${extensionUrl}/popup.html`);
  await page.locator('[contenteditable="true"]').fill("Receipt");

  await pasteImage(page);

  await expect
    .poll(() => serviceWorker.evaluate(() => noteItTestStorage.attachments()))
    .toEqual([{ id: expect.any(String), type: "image/png", size: expect.any(Number) }]);
  const [attachment] = await serviceWorker.evaluate(() => noteItTestStorage.attachments());
  await expect
    .poll(async () => JSON.stringify(await serviceWorker.evaluate(() => noteItTestStorage.notes())))
    .toContain(`"src":"attachment:${attachment?.id}"`);
  expect(await serviceWorker.evaluate(() => noteItTestStorage.orphans())).toBe(0);
  await page.reload();
  await expect.poll(() => shownImage(page)).toEqual({ scheme: "blob", loaded: true });
});

test("deletes the images of a deleted note", async ({ page, serviceWorker, extensionUrl }) => {
  await seedStorage(serviceWorker);
  await page.goto(`${extensionUrl}/popup.html`);
  await page.locator('[contenteditable="true"]').fill("Receipt");
  await pasteImage(page);
  await expect
    .poll(async () => JSON.stringify(await serviceWorker.evaluate(() => noteItTestStorage.notes())))
    .toContain('"src":"attachment:');

  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("menuitem", { name: "Delete note", exact: true }).click();
  await page.getByRole("button", { name: "Yes", exact: true }).click();

  await expect.poll(() => serviceWorker.evaluate(() => noteItTestStorage.notes())).toEqual([]);
  expect(await serviceWorker.evaluate(() => noteItTestStorage.attachments())).toEqual([]);
  expect(await serviceWorker.evaluate(() => noteItTestStorage.orphans())).toBe(0);
});

test("moves the images of imported notes out of the note and still shows them", async ({
  page,
  serviceWorker,
  extensionUrl,
}) => {
  await seedStorage(serviceWorker, { notes: [richNote], currentNote: richNote });

  await page.goto(`${extensionUrl}/popup.html`);

  await expect(page.locator('[contenteditable="true"]')).toContainText(richNote.title);
  await expect.poll(() => serviceWorker.evaluate(() => noteItTestStorage.attachments())).toHaveLength(1);
  const stored = JSON.stringify(await serviceWorker.evaluate(() => noteItTestStorage.notes()));
  expect(stored).toContain('"src":"attachment:');
  expect(stored).not.toContain("data:image");
  await expect
    .poll(() =>
      page
        .locator('[contenteditable="true"] img')
        .evaluate((image: HTMLImageElement) => image.src.startsWith("blob:") && image.naturalWidth > 0),
    )
    .toBe(true);
});
