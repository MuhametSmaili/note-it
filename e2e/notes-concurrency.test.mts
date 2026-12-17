import type { Worker } from "@playwright/test";
import { richNote } from "../test/fixtures/rich-note";
import { expect, seedStorage, test } from "./fixtures/extension.mts";

const storedNotes = (worker: Worker) => worker.evaluate(() => noteItTestStorage.notes());

test("shows the latest text when returning to the editor from another screen", async ({
  page,
  context,
  serviceWorker,
  extensionUrl,
}) => {
  await seedStorage(serviceWorker);
  await page.goto(`${extensionUrl}/popup.html`);
  const other = await context.newPage();
  await other.goto(`${extensionUrl}/popup.html`);
  await page.locator('[contenteditable="true"]').waitFor();
  await other.locator('[contenteditable="true"]').waitFor();
  await other.getByRole("button", { name: "OCR", exact: true }).click();
  await expect(other.locator('[contenteditable="true"]')).toHaveCount(0);
  await page.locator('[contenteditable="true"]').fill("Changed in the first view");
  await expect
    .poll(() => storedNotes(serviceWorker))
    .toMatchObject([{ noteContent: { content: [{ content: [{ text: "Changed in the first view" }] }] } }]);

  await other.getByRole("button", { name: "Write", exact: true }).click();

  await expect(other.locator('[contenteditable="true"]')).toHaveText("Changed in the first view");
  await other.locator('[contenteditable="true"]').fill("Edited after returning");
  await expect
    .poll(() => storedNotes(serviceWorker))
    .toMatchObject([{ noteContent: { content: [{ content: [{ text: "Edited after returning" }] }] } }]);
  await expect(other.getByRole("alert")).toHaveCount(0);
});

test("refreshes Collections after external storage reset", async ({ page, serviceWorker, extensionUrl }) => {
  await seedStorage(serviceWorker);
  await page.goto(`${extensionUrl}/popup.html`);
  await page.locator('[contenteditable="true"]').fill("Before reset");
  await expect.poll(() => storedNotes(serviceWorker)).toHaveLength(1);
  await page.getByRole("button", { name: "Collections", exact: true }).click();
  await expect(page.getByRole("button", { name: "select-note", exact: true })).toHaveCount(1);

  await serviceWorker.evaluate(async () => {
    await chrome.storage.local.clear();
    await noteItTestStorage.reset();
  });

  await expect(page.getByRole("button", { name: "select-note", exact: true })).toHaveCount(0);
});

test("merges a favorite change from another view with an editor change", async ({
  page,
  context,
  serviceWorker,
  extensionUrl,
}) => {
  await seedStorage(serviceWorker, { notes: [richNote], currentNote: richNote });
  await page.goto(`${extensionUrl}/popup.html`);
  await page.locator('[contenteditable="true"]').waitFor();
  const other = await context.newPage();
  await other.goto(`${extensionUrl}/popup.html`);
  await other.getByRole("button", { name: "Collections", exact: true }).click();
  await other.getByRole("button", { name: "make-note-favorite", exact: true }).click();
  await expect.poll(() => storedNotes(serviceWorker)).toMatchObject([{ isFavorite: false }]);

  await page.locator('[contenteditable="true"]').fill("Changed content");

  await expect
    .poll(() => storedNotes(serviceWorker))
    .toMatchObject([{ id: "42", title: "Changed content", isFavorite: false }]);
  await expect(other.locator('[role="textbox"][contenteditable="false"]')).toHaveText("Changed content");
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("reports an unsupported schema without replacing it with legacy or empty data", async ({
  page,
  serviceWorker,
  extensionUrl,
}) => {
  const future = { schemaVersion: 99, content: "Keep this intact" };
  await seedStorage(serviceWorker, { "noteIt.notes": future });

  await page.goto(`${extensionUrl}/popup.html`);

  await expect(page.getByRole("alert")).toContainText("version is not supported");
  await expect(page.locator('[contenteditable="true"]')).toHaveCount(0);
  expect(await serviceWorker.evaluate(() => chrome.storage.local.get("noteIt.notes"))).toEqual({
    "noteIt.notes": future,
  });
});
