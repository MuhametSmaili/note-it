import type { Page } from "@playwright/test";
import { expect, seedStorage, test } from "./fixtures/extension.mts";

const openEditor = async (page: Page, extensionUrl: string) => {
  await page.goto(`${extensionUrl}/popup.html`);
  const editor = page.locator('[contenteditable="true"]');
  await editor.click();
  return editor;
};

test("turns the line into a heading with the keyboard", async ({ page, serviceWorker, extensionUrl }) => {
  await seedStorage(serviceWorker);
  const editor = await openEditor(page, extensionUrl);

  await page.keyboard.type("/h2");
  await expect(page.getByRole("menuitem")).toHaveText([/^Heading 2/]);
  await page.keyboard.press("Enter");
  await page.keyboard.type("Plan");

  await expect(page.getByRole("menu", { name: "Commands" })).toHaveCount(0);
  await expect(editor.locator("h2")).toHaveText("Plan");
  await expect(editor).not.toContainText("/");
  await expect(editor).toBeFocused();
});

test("filters the list and moves through it with the arrow keys", async ({ page, serviceWorker, extensionUrl }) => {
  await seedStorage(serviceWorker);
  const editor = await openEditor(page, extensionUrl);

  await page.keyboard.type("/list");
  await expect(page.getByRole("menuitem")).toHaveText([/^Bullet list/, /^Numbered list/]);
  await expect(page.getByRole("menuitem", { name: "Bullet list" })).toHaveAttribute("aria-current", "true");
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("menuitem", { name: "Numbered list" })).toHaveAttribute("aria-current", "true");
  await page.keyboard.press("Enter");
  await page.keyboard.type("First");

  await expect(editor.locator("ol li")).toHaveText("First");
  await expect(editor.locator("ol")).toHaveCSS("list-style-type", "decimal");
});

test("stops at the first and last command while an arrow key is held", async ({
  page,
  serviceWorker,
  extensionUrl,
}) => {
  await seedStorage(serviceWorker);
  const editor = await openEditor(page, extensionUrl);
  const menu = page.getByRole("menu", { name: "Commands" });
  const holdArrow = (key: string) =>
    editor.evaluate((element, name) => {
      element.dispatchEvent(new KeyboardEvent("keydown", { key: name, repeat: true, bubbles: true, cancelable: true }));
    }, key);

  await page.keyboard.type("/head");
  await expect(menu).toBeVisible();
  await holdArrow("ArrowUp");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Top");
  await page.keyboard.press("Enter");
  await page.keyboard.type("/head");
  await expect(menu).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await holdArrow("ArrowDown");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Bottom");

  await expect(editor.locator("h1")).toHaveText("Top");
  await expect(editor.locator("h3")).toHaveText("Bottom");
});

test("wraps around on a fresh arrow key press", async ({ page, serviceWorker, extensionUrl }) => {
  await seedStorage(serviceWorker);
  const editor = await openEditor(page, extensionUrl);

  await page.keyboard.type("/head");
  await expect(page.getByRole("menu", { name: "Commands" })).toBeVisible();
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Wrapped");

  await expect(editor.locator("h3")).toHaveText("Wrapped");
});

test("shows a search hint until something is typed after the slash", async ({ page, serviceWorker, extensionUrl }) => {
  await seedStorage(serviceWorker);
  const editor = await openEditor(page, extensionUrl);
  const hint = editor.locator(".suggestion.is-empty");

  await page.keyboard.type("/");
  await expect(hint).toHaveAttribute("data-decoration-content", "Type to search");
  await page.keyboard.type("h");

  await expect(hint).toHaveCount(0);
  await expect(editor).toHaveText("/h");
});

test("applies a command chosen with the mouse", async ({ page, serviceWorker, extensionUrl }) => {
  await seedStorage(serviceWorker);
  const editor = await openEditor(page, extensionUrl);

  await page.keyboard.type("/");
  await page.getByRole("menuitem", { name: "Blockquote" }).click();
  await page.keyboard.type("Quoted");

  await expect(editor.locator("blockquote")).toHaveText("Quoted");
  await expect(editor).toBeFocused();
});

test("keeps typing in the note after a click between the menu's rows", async ({
  page,
  serviceWorker,
  extensionUrl,
}) => {
  await seedStorage(serviceWorker);
  const editor = await openEditor(page, extensionUrl);

  await page.keyboard.type("/");
  await page.getByRole("menu", { name: "Commands" }).locator("hr").first().click();
  await page.keyboard.type("h2");

  await expect(editor).toBeFocused();
  await expect(page.getByRole("menuitem")).toHaveText([/^Heading 2/]);
});

test("closes on a click in the note and keeps what was typed", async ({ page, serviceWorker, extensionUrl }) => {
  await seedStorage(serviceWorker);
  const editor = await openEditor(page, extensionUrl);
  const menu = page.getByRole("menu", { name: "Commands" });

  await page.keyboard.type("Plan\n/head");
  await expect(menu).toBeVisible();
  const box = await editor.boundingBox();
  await page.mouse.click((box?.x ?? 0) + 20, (box?.y ?? 0) + (box?.height ?? 0) - 10);
  await expect(menu).toHaveCount(0);
  await expect(editor).toContainText("/head");
});

test("closes on Escape and keeps what was typed", async ({ page, serviceWorker, extensionUrl }) => {
  await seedStorage(serviceWorker);
  const editor = await openEditor(page, extensionUrl);
  const menu = page.getByRole("menu", { name: "Commands" });

  await page.keyboard.type("/bo");
  await expect(menu).toBeVisible();
  await page.keyboard.press("Escape");
  await page.keyboard.type("ld");

  await expect(menu).toHaveCount(0);
  await expect(editor).toHaveText("/bold");
  await expect(editor).toBeFocused();
});

test("replaces the selected text", async ({ page, serviceWorker, extensionUrl }) => {
  await seedStorage(serviceWorker);
  const editor = await openEditor(page, extensionUrl);
  await page.keyboard.type("Old words");

  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.type("/h1");
  await page.keyboard.press("Enter");
  await page.keyboard.type("New title");

  await expect(editor.locator("h1")).toHaveText("New title");
  await expect(editor).not.toContainText("Old words");
});

test("turns on bold for the text typed next", async ({ page, serviceWorker, extensionUrl }) => {
  await seedStorage(serviceWorker);
  const editor = await openEditor(page, extensionUrl);

  await page.keyboard.type("Plain /bold");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Strong");

  await expect(editor.locator("strong")).toHaveText("Strong");
  await expect(editor).toHaveText("Plain Strong");
});

test("stays closed inside words, inline code and code blocks", async ({ page, serviceWorker, extensionUrl }) => {
  await seedStorage(serviceWorker);
  const editor = await openEditor(page, extensionUrl);
  const menu = page.getByRole("menu", { name: "Commands" });

  await page.keyboard.type("and/or");
  await expect(menu).toHaveCount(0);

  await page.keyboard.press("Enter");
  await page.keyboard.type("/code");
  await page.keyboard.press("Enter");
  await page.keyboard.type("x = 1 / 2");

  await expect(menu).toHaveCount(0);
  await expect(editor.locator("pre code")).toHaveText("x = 1 / 2");

  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Delete");
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Backspace");
  await page.keyboard.type("Run `src lib` now");
  const between = await editor.locator("code").evaluate((code) => {
    const range = document.createRange();
    range.setStart(code.firstChild ?? code, 4);
    const { left, top, height } = range.getBoundingClientRect();
    return { x: left, y: top + height / 2 };
  });
  await page.mouse.click(between.x, between.y);
  await page.keyboard.type("/");
  await expect(editor.locator("code")).toHaveText("src /lib");
  await expect(menu).toHaveCount(0);
});

test("never scrolls the page, wherever the menu opens", async ({ page, serviceWorker, extensionUrl }) => {
  await seedStorage(serviceWorker);
  await page.setViewportSize({ width: 1000, height: 750 });
  await openEditor(page, extensionUrl);
  const menu = page.getByRole("menu", { name: "Commands" });
  const pageScroll = () => page.evaluate(() => document.scrollingElement?.scrollTop);

  for (let line = 0; line < 24; line++) {
    await page.keyboard.type("/");
    await expect(menu).toBeVisible();
    expect(await pageScroll()).toBe(0);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Enter");
  }
});

test("shows the list's top edge again when the first command is selected", async ({
  page,
  serviceWorker,
  extensionUrl,
}) => {
  await seedStorage(serviceWorker);
  await openEditor(page, extensionUrl);

  await page.keyboard.type("/");
  const list = page.getByRole("menuitem").first().locator("..");
  for (let step = 0; step < 11; step += 1) await page.keyboard.press("ArrowDown");
  await expect.poll(() => list.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  for (let step = 0; step < 11; step += 1) await page.keyboard.press("ArrowUp");

  await expect(page.getByRole("menuitem", { name: "Text" })).toHaveAttribute("aria-current", "true");
  await expect.poll(() => list.evaluate((element) => element.scrollTop)).toBe(0);
});

test("flips above the line at full height when there is no room below", async ({
  page,
  serviceWorker,
  extensionUrl,
}) => {
  await seedStorage(serviceWorker);
  await page.setViewportSize({ width: 1000, height: 750 });
  await openEditor(page, extensionUrl);
  const menu = page.getByRole("menu", { name: "Commands" });
  await page.keyboard.type("/");
  const fullHeight = (await menu.boundingBox())?.height;
  await page.keyboard.press("Escape");

  for (let line = 0; line < 16; line++) {
    await page.keyboard.press("Enter");
    await page.keyboard.type("/");
    await expect(menu).toBeVisible();
    const box = await menu.boundingBox();
    expect(box?.height).toBeCloseTo(fullHeight ?? 0, 0);
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(750);
    await page.keyboard.press("Escape");
  }
});

test("shortens the list only when neither side has room", async ({ page, serviceWorker, extensionUrl }) => {
  await seedStorage(serviceWorker);
  await page.setViewportSize({ width: 800, height: 420 });
  await openEditor(page, extensionUrl);
  const menu = page.getByRole("menu", { name: "Commands" });

  for (let line = 0; line < 8; line++) {
    await page.keyboard.type("/");
    await expect(menu).toBeVisible();
    const box = await menu.boundingBox();
    expect(box?.y).toBeGreaterThanOrEqual(0);
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(420);
    expect(box?.height).toBeGreaterThan(150);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Enter");
  }
});

test("fades an edge only while more commands are hidden past it", async ({ page, serviceWorker, extensionUrl }) => {
  await seedStorage(serviceWorker);
  await openEditor(page, extensionUrl);
  await page.keyboard.type("/");
  const list = page.getByRole("menuitem").first().locator("..");
  const fadedEdges = () =>
    list.evaluate((element) => {
      const mask = getComputedStyle(element).maskImage;
      return {
        top: mask.includes("to top, rgb(0, 0, 0) calc(100% - 24px)"),
        bottom: mask.includes("linear-gradient(rgb(0, 0, 0) calc(100% - 24px)"),
      };
    });

  await expect.poll(fadedEdges).toEqual({ top: false, bottom: true });
  await page.keyboard.press("ArrowUp");
  await expect(page.getByRole("menuitem", { name: "Underline" })).toHaveAttribute("aria-current", "true");
  await expect.poll(fadedEdges).toEqual({ top: true, bottom: false });
  for (let step = 0; step < 9; step += 1) await page.keyboard.press("ArrowUp");
  await expect(page.getByRole("menuitem", { name: "Heading 2" })).toHaveAttribute("aria-current", "true");
  await expect.poll(fadedEdges).toEqual({ top: true, bottom: true });
  await page.keyboard.type("head");
  await expect.poll(fadedEdges).toEqual({ top: false, bottom: false });
});

test("each shortcut hint in the menu really makes that block", async ({ page, serviceWorker, extensionUrl }) => {
  await seedStorage(serviceWorker);
  const editor = await openEditor(page, extensionUrl);
  const blocks = new Map([
    ["Heading 1", "h1"],
    ["Heading 2", "h2"],
    ["Heading 3", "h3"],
    ["Bullet list", "ul"],
    ["Numbered list", "ol"],
    ["Blockquote", "blockquote"],
    ["Code block", "pre"],
    ["Divider", "hr"],
  ]);

  await page.keyboard.type("/");
  const hints = await page
    .getByRole("menuitem")
    .evaluateAll((rows) => rows.map((row) => [row.children[1]?.textContent ?? "", row.children[2]?.textContent ?? ""]));
  await page.keyboard.press("Escape");
  await page.keyboard.press("Backspace");

  for (const [label = "", hint = ""] of hints) {
    const block = blocks.get(label);
    if (!block) continue;
    await page.keyboard.type(`${hint} `);
    await expect(editor.locator(block)).toHaveCount(1);
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.press("Delete");
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.press("Backspace");
  }
});

test("updates the fade when the window gets shorter", async ({ page, serviceWorker, extensionUrl }) => {
  await seedStorage(serviceWorker);
  await page.setViewportSize({ width: 1000, height: 750 });
  await openEditor(page, extensionUrl);
  await page.keyboard.type("/head");
  const list = page.getByRole("menuitem").first().locator("..");
  const bottomFaded = () =>
    list.evaluate((element) => getComputedStyle(element).maskImage.includes("rgb(0, 0, 0) calc(100% - 24px)"));
  await expect.poll(bottomFaded).toBe(false);

  await page.setViewportSize({ width: 1000, height: 140 });

  await expect.poll(bottomFaded).toBe(true);
});
