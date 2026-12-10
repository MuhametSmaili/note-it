import { lastLayoutStep, toolbarLayout } from "../toolbar-layout";

it("starts with every tool on the toolbar", () => {
  expect(toolbarLayout(0)).toEqual({ screenshotInMenu: false, hidden: [] });
});

it("moves the screenshot into the More menu first", () => {
  expect(toolbarLayout(1)).toEqual({ screenshotInMenu: true, hidden: [] });
});

it("then moves formatting tools, least used first", () => {
  expect(toolbarLayout(2).hidden).toEqual(["clear"]);
  expect(toolbarLayout(4).hidden).toEqual(["clear", "codeBlock", "blockquote"]);
});

it("always keeps bold and italic on the toolbar", () => {
  const { hidden } = toolbarLayout(lastLayoutStep);

  expect(hidden).toHaveLength(7);
  expect(hidden).not.toContain("bold");
  expect(hidden).not.toContain("italic");
});
