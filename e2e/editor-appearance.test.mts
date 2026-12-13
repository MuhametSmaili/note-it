import { expect, seedStorage, test } from "./fixtures/extension.mts";

const note = "<h1>Heading</h1><p>First paragraph</p><p>Second paragraph</p>";

test.beforeEach(async ({ serviceWorker }) => {
  await seedStorage(serviceWorker, {
    currentNote: { id: undefined, title: "Appearance", isFavorite: false, noteContent: note },
  });
});

test("applies the editor settings chosen in Settings and keeps them after reload", async ({ page, extensionUrl }) => {
  await page.setViewportSize({ width: 1280, height: 700 });
  await page.goto(`${extensionUrl}/popup.html`);
  const editor = page.locator('[contenteditable="true"]');
  await editor.waitFor();
  await page.getByRole("button", { name: "Settings", exact: true }).click();

  await page.getByText("Serif", { exact: true }).click();
  await page.getByRole("button", { name: "Increase text size" }).click();
  await page.getByRole("button", { name: "Increase text size" }).click();
  await page.getByRole("slider", { name: "Line spacing" }).fill("2");
  await page.getByRole("slider", { name: "Paragraph spacing" }).fill("10");
  await page.getByRole("checkbox", { name: "Colored accents" }).uncheck();
  await page.getByText("Comfortable", { exact: true }).click();
  await page.reload();
  await editor.waitFor();

  await expect(editor).toHaveCSS("font-family", /Newsreader Variable/);
  await expect(editor).toHaveCSS("font-size", "18px");
  await expect(editor).toHaveCSS("line-height", "36px");
  await expect(editor.locator("p").last()).toHaveCSS("margin-top", "10px");
  await expect(editor.locator("h1")).toHaveCSS("color", "rgb(1, 17, 24)");
  await expect(editor.locator("p").first()).toHaveJSProperty("clientWidth", 612);
});

test("uses the full width and Figtree by default", async ({ page, extensionUrl }) => {
  await page.setViewportSize({ width: 1280, height: 700 });
  await page.goto(`${extensionUrl}/popup.html`);
  const editor = page.locator('[contenteditable="true"]');

  await expect(editor).toHaveCSS("padding-left", "0px");
  await expect(editor.locator("h1")).toHaveCSS("color", "rgb(3, 60, 89)");
  await expect(editor).toHaveCSS("font-family", /Figtree Variable/);
  await expect(page.locator("body")).toHaveCSS("font-family", /Figtree Variable/);
});

test("shows the note width in the Settings sample", async ({ page, extensionUrl }) => {
  await page.setViewportSize({ width: 1280, height: 700 });
  await page.goto(`${extensionUrl}/popup.html`);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const sample = page.locator(".editor-preview");
  const fullWidth = await sample.evaluate((element) => element.clientWidth);

  await page.getByText("Comfortable", { exact: true }).click();

  await expect(sample).toHaveJSProperty("clientWidth", 544);
  expect(fullWidth).toBeGreaterThan(544);
});

test("resets the editor settings to their defaults", async ({ page, serviceWorker, extensionUrl }) => {
  await serviceWorker.evaluate(() =>
    chrome.storage.local.set({
      settings: { theme: "white", windowType: "window", editorFont: "mono", editorFontSize: 12, lineSpacing: 1 },
    }),
  );
  await page.goto(`${extensionUrl}/popup.html`);
  await page.getByRole("button", { name: "Settings", exact: true }).click();

  await page.getByRole("button", { name: "Reset to defaults" }).click();

  await expect(page.getByRole("radio", { name: "Sans", exact: true })).toBeChecked();
  await expect(page.getByText("16 px")).toBeVisible();
  await expect(page.getByRole("button", { name: "Reset to defaults" })).toBeHidden();
  await expect(page.getByRole("radio", { name: "White", exact: true })).toBeChecked();
});

test("falls back to the defaults for stored values it doesn't accept", async ({
  page,
  serviceWorker,
  extensionUrl,
}) => {
  await serviceWorker.evaluate(() =>
    chrome.storage.local.set({
      settings: { theme: "white", windowType: "window", editorFont: "comic", editorFontSize: 99, lineSpacing: "2" },
    }),
  );

  await page.goto(`${extensionUrl}/popup.html`);
  const editor = page.locator('[contenteditable="true"]');

  await expect(editor).toHaveCSS("font-family", /Figtree Variable/);
  await expect(editor).toHaveCSS("font-size", "16px");
  await expect(editor).toHaveCSS("line-height", "24px");
});

test("colors list bullets with the headings until Colored accents is turned off", async ({
  page,
  serviceWorker,
  extensionUrl,
}) => {
  await seedStorage(serviceWorker, {
    currentNote: { id: undefined, title: "Accents", isFavorite: false, noteContent: "<ul><li>Bullet</li></ul>" },
  });
  await page.goto(`${extensionUrl}/popup.html`);
  const bullet = page.locator('[contenteditable="true"] li');
  const bulletColor = () => bullet.evaluate((item) => getComputedStyle(item, "::marker").color);

  await expect.poll(bulletColor).toBe("rgb(3, 60, 89)");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("checkbox", { name: "Colored accents" }).uncheck();
  await page.getByRole("button", { name: "Write", exact: true }).click();

  await expect.poll(bulletColor).toBe("rgb(1, 17, 24)");
});
