import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { MenuBar } from "../menu-bar";
import { lastLayoutStep, toolbarLayout } from "../toolbar-layout";

const toolbar = vi.hoisted(() => ({
  step: 0,
  download: vi.fn<() => void>(),
  downloadMarkdown: vi.fn<() => void>(),
  screenshot: vi.fn<() => void>(),
}));

vi.mock("../toolbar-layout", async (importOriginal) => ({
  ...(await importOriginal()),
  useToolbarLayout: () => ({ rowRef: { current: null }, layout: toolbarLayout(toolbar.step) }),
}));
vi.mock("../menu-item/use-download-note.hook", () => ({
  useDownloadNote: () => ({ isDownloading: false, download: toolbar.download }),
}));
vi.mock("../menu-item/use-download-markdown.hook", () => ({
  useDownloadMarkdown: () => ({ isDownloading: false, download: toolbar.downloadMarkdown }),
}));
vi.mock("../menu-item/screenshot-area", () => ({
  ScreenshotArea: () => (
    <button type="button" onClick={toolbar.screenshot}>
      Take screenshot
    </button>
  ),
  takeScreenshot: toolbar.screenshot,
}));

let editor: Editor;

const renderMenuBar = ({ onDelete = vi.fn<() => void>(), canDelete = true } = {}) =>
  render(
    <MenuBar
      editor={editor}
      onDelete={onDelete}
      onEnterFocusMode={vi.fn<() => void>()}
      typewriterMode={{ on: false, toggle: vi.fn<() => void>() }}
      canDelete={canDelete}
      readImage={vi.fn<() => Promise<Blob | undefined>>()}
    />,
  );

const pressKey = (key: string) => fireEvent.keyDown(document.activeElement ?? document.body, { key });

const openMore = () => {
  fireEvent.click(screen.getByRole("button", { name: "More" }));
  return screen.getByRole("menu", { name: "More" });
};

beforeEach(() => {
  toolbar.step = 0;
  editor = new Editor({ extensions: [StarterKit], content: "<p>Formatted note</p>" });
  editor.commands.setTextSelection({ from: 1, to: 15 });
});

afterEach(() => {
  editor.destroy();
});

it.each([
  { button: "Bold", tag: "strong" },
  { button: "Italic", tag: "em" },
  { button: "Underline", tag: "u" },
])("applies $button to the selection", ({ button, tag }) => {
  renderMenuBar();

  fireEvent.click(screen.getByRole("button", { name: button }));

  expect(editor.getHTML()).toBe(`<p><${tag}>Formatted note</${tag}></p>`);
  expect(screen.getByRole("button", { name: button })).toHaveAttribute("aria-pressed", "true");
});

it.each([
  { button: "Bullet list", html: "<ul><li><p>Formatted note</p></li></ul>" },
  { button: "Numbered list", html: "<ol><li><p>Formatted note</p></li></ol>" },
  { button: "Blockquote", html: "<blockquote><p>Formatted note</p></blockquote>" },
  { button: "Code block", html: "<pre><code>Formatted note</code></pre>" },
])("turns the paragraph into a $button", ({ button, html }) => {
  renderMenuBar();

  fireEvent.click(screen.getByRole("button", { name: button }));

  expect(editor.getHTML()).toContain(html);
  expect(screen.getByRole("button", { name: button })).toHaveAttribute("aria-pressed", "true");
});

it.each([
  { block: "styled paragraph", html: "<p><strong><em>Styled</em></strong></p>" },
  { block: "heading", html: "<h2><strong>Styled</strong></h2>" },
  { block: "bullet list", html: "<ul><li><p><em>Styled</em></p></li></ul>" },
  { block: "numbered list", html: "<ol><li><p>Styled</p></li></ol>" },
  { block: "quote", html: "<blockquote><p><u>Styled</u></p></blockquote>" },
  { block: "code block", html: "<pre><code>Styled</code></pre>" },
])("turns a $block back into a plain paragraph", ({ html }) => {
  editor.commands.setContent(`${html}<p>End</p>`);
  editor.commands.selectAll();
  renderMenuBar();

  fireEvent.click(screen.getByRole("button", { name: "Clear formatting" }));

  expect(editor.getHTML()).toBe("<p>Styled</p><p>End</p>");
});

it("clears only the blocks in the selection", () => {
  editor.commands.setContent("<h1>Title</h1><blockquote><p>Quoted</p></blockquote><p>End</p>");
  editor.commands.setTextSelection(10);
  renderMenuBar();

  fireEvent.click(screen.getByRole("button", { name: "Clear formatting" }));

  expect(editor.getHTML()).toBe("<h1>Title</h1><p>Quoted</p><p>End</p>");
});

it("names every toolbar button in a tooltip", () => {
  renderMenuBar();

  for (const name of [
    "Undo",
    "Redo",
    "Bold",
    "Italic",
    "Underline",
    "Bullet list",
    "Numbered list",
    "Blockquote",
    "Code block",
  ]) {
    expect(screen.getByRole("button", { name })).toHaveAttribute("title", name);
  }
  expect(screen.getByRole("button", { name: /^Text style/ })).toHaveAttribute("title", "Text style");
});

it("updates selected marks when only the editor selection changes", () => {
  editor.commands.setContent("<p><strong>Bold</strong></p><p>Plain</p>");
  editor.commands.setTextSelection(2);
  renderMenuBar();

  act(() => {
    editor.commands.setTextSelection(8);
  });

  expect(screen.getByRole("button", { name: "Bold" })).toHaveAttribute("aria-pressed", "false");
});

it("sets a heading from the text style menu and marks it as chosen", () => {
  renderMenuBar();

  fireEvent.click(screen.getByRole("button", { name: "Text style: Text" }));
  fireEvent.click(screen.getByRole("menuitemradio", { name: "Heading 2" }));
  fireEvent.click(screen.getByRole("button", { name: "Text style: Heading 2" }));

  expect(editor.getHTML()).toContain("<h2>Formatted note</h2>");
  expect(screen.getByRole("menuitemradio", { name: "Heading 2" })).toHaveAttribute("aria-checked", "true");
  expect(screen.getByRole("menuitemradio", { name: "Text" })).toHaveAttribute("aria-checked", "false");
});

it("chooses a text style with the keyboard and returns to plain text", () => {
  editor.commands.setHeading({ level: 3 });
  renderMenuBar();
  const trigger = screen.getByRole("button", { name: "Text style: Heading 3" });

  fireEvent.keyDown(trigger, { key: "ArrowDown" });
  const chosen = document.activeElement;
  pressKey("Home");
  fireEvent.click(document.activeElement ?? document.body);

  expect(chosen).toHaveAccessibleName("Heading 3");
  expect(editor.isActive("heading")).toBe(false);
  expect(screen.queryByRole("menu")).not.toBeInTheDocument();
});

it("undoes the last formatting change", () => {
  editor.commands.toggleBold();
  renderMenuBar();

  fireEvent.click(screen.getByRole("button", { name: "Undo" }));

  expect(editor.getHTML()).toBe("<p>Formatted note</p>");
});

it("restores an undone formatting change", () => {
  editor.commands.toggleBold();
  editor.commands.undo();
  renderMenuBar();

  fireEvent.click(screen.getByRole("button", { name: "Redo" }));

  expect(editor.getHTML()).toBe("<p><strong>Formatted note</strong></p>");
});

it.each([
  { content: "<p><strong><em><u>Styled text</u></em></strong></p>", pressed: "true" },
  { content: "<p>Plain text</p>", pressed: "false" },
])("reflects selected marks as pressed=$pressed", ({ content, pressed }) => {
  editor.commands.setContent(content);
  editor.commands.selectAll();

  renderMenuBar();

  for (const name of ["Bold", "Italic", "Underline"]) {
    expect(screen.getByRole("button", { name })).toHaveAttribute("aria-pressed", pressed);
  }
});

it("keeps the writing modes, download and delete in the More menu", () => {
  renderMenuBar();

  const menu = openMore();
  const items = within(menu).getAllByRole("menuitem");
  const typewriter = within(menu).getByRole("menuitemcheckbox", { name: "Typewriter mode" });

  expect(items).toHaveLength(4);
  expect(items[0]).toHaveAccessibleName("Focus mode");
  expect(items[0]).toHaveTextContent("Ctrl+Shift+F");
  expect(items[1]).toHaveAccessibleName("Download note as PDF");
  expect(items[2]).toHaveAccessibleName("Download note as Markdown");
  expect(items[3]).toHaveAccessibleName("Delete note");
  expect(typewriter).toHaveTextContent("Ctrl+Alt+T");
  expect(screen.getByRole("button", { name: "Take screenshot" })).toBeVisible();
});

it("downloads the note as Markdown from the More menu", () => {
  renderMenuBar();

  const menu = openMore();
  fireEvent.click(within(menu).getByRole("menuitem", { name: "Download note as Markdown" }));

  expect(toolbar.downloadMarkdown).toHaveBeenCalledOnce();
});

it("moves tools into the More menu and keeps their state", () => {
  toolbar.step = lastLayoutStep;
  editor.commands.toggleBulletList();
  renderMenuBar();

  const menu = openMore();

  expect(screen.queryByRole("button", { name: "Bullet list" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Take screenshot" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Bold" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Italic" })).toBeVisible();
  expect(within(menu).getByRole("menuitemcheckbox", { name: "Bullet list" })).toHaveAttribute("aria-checked", "true");
  expect(within(menu).getByRole("menuitemcheckbox", { name: "Underline" })).toHaveAttribute("aria-checked", "false");
  expect(within(menu).getByRole("menuitem", { name: "Take screenshot" })).toBeVisible();
  expect(document.activeElement).toHaveAccessibleName("Undo");
});

it("moves through the More menu with the keyboard and closes on Escape", () => {
  renderMenuBar();
  const trigger = screen.getByRole("button", { name: "More" });

  fireEvent.click(trigger);
  const first = document.activeElement;
  pressKey("ArrowDown");
  const second = document.activeElement;
  pressKey("ArrowDown");
  const third = document.activeElement;
  pressKey("ArrowDown");
  const fourth = document.activeElement;
  pressKey("ArrowDown");
  const fifth = document.activeElement;
  pressKey("ArrowDown");
  const wrapped = document.activeElement;
  pressKey("Escape");

  expect(first).toHaveAccessibleName("Focus mode");
  expect(second).toHaveAccessibleName("Typewriter mode");
  expect(third).toHaveAccessibleName("Download note as PDF");
  expect(fourth).toHaveAccessibleName("Download note as Markdown");
  expect(fifth).toHaveAccessibleName("Delete note");
  expect(wrapped).toBe(first);
  expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();
  expect(trigger).toHaveAttribute("aria-expanded", "false");
});
