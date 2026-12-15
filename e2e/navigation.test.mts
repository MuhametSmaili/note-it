import type { Page } from "@playwright/test";
import { expect, seedStorage, test } from "./fixtures/extension.mts";

const focusedLabel = (page: Page) => page.evaluate(() => document.activeElement?.getAttribute("aria-label"));

test.beforeEach(async ({ serviceWorker }) => {
  await seedStorage(serviceWorker);
});

test("reaches the main navigation first, then the open screen", async ({ page, extensionUrl }) => {
  await page.goto(`${extensionUrl}/popup.html`);
  await page.locator('[contenteditable="true"]').waitFor();
  const order: Array<string | null | undefined> = [];

  for (let step = 0; step < 5; step++) {
    await page.keyboard.press("Tab");
    order.push(await focusedLabel(page));
  }

  expect(order).toEqual(["Write", "Collections", "OCR", "Settings", "Undo"]);
});

test("opens each screen from the keyboard and marks it as the current page", async ({ page, extensionUrl }) => {
  const navigation = page.getByRole("navigation", { name: "Main" });
  await page.goto(`${extensionUrl}/popup.html`);
  await page.locator('[contenteditable="true"]').waitFor();
  await expect(navigation.getByRole("button", { name: "Write" })).toHaveAttribute("aria-current", "page");

  await navigation.getByRole("button", { name: "Collections" }).press("Enter");
  await expect(page.getByRole("button", { name: "New note" })).toBeVisible();
  await navigation.getByRole("button", { name: "Settings" }).press("Space");

  await expect(page.getByRole("radio", { name: "Midnight" })).toBeVisible();
  await expect(navigation.getByRole("button", { name: "Settings" })).toHaveAttribute("aria-current", "page");
  await expect(navigation.locator("[aria-current]")).toHaveCount(1);
  await expect(navigation.getByRole("button", { name: "Settings" })).toBeFocused();
});

test("moves the active background to the open tab", async ({ page, extensionUrl }) => {
  const navigation = page.getByRole("navigation", { name: "Main" });
  const offset = async (tab: string) => {
    const [pill, button] = await Promise.all([
      navigation.locator(".tab-pill").boundingBox(),
      navigation.getByRole("button", { name: tab }).boundingBox(),
    ]);
    return pill && button && [pill.y - button.y, pill.height - button.height];
  };
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(`${extensionUrl}/popup.html`);
  await page.locator('[contenteditable="true"]').waitFor();
  const offsets = [];

  for (const tab of ["Write", "Collections", "OCR", "Settings"]) {
    await navigation.getByRole("button", { name: tab }).click();
    offsets.push(await offset(tab));
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  offsets.push(await offset("Settings"));

  expect(offsets).toEqual(Array.from({ length: 5 }, () => [0, 0]));
});

test("draws the active tab's icon in the accent color and the others in light", async ({ page, extensionUrl }) => {
  const navigation = page.getByRole("navigation", { name: "Main" });
  const accent = (tab: string) => navigation.getByRole("button", { name: tab }).locator(".icon-accent").first();
  await page.goto(`${extensionUrl}/popup.html`);
  await page.locator('[contenteditable="true"]').waitFor();

  await navigation.getByRole("button", { name: "Collections" }).click();

  await expect(accent("Collections")).toHaveCSS("color", "rgb(33, 158, 188)");
  await expect(accent("Write")).toHaveCSS("color", "rgb(246, 248, 249)");
});
