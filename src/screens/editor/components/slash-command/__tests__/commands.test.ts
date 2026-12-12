import { Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { filterSlashCommands, slashCommands } from "../commands";

const labels = (query: string) => filterSlashCommands(query).map(({ label }) => label);

it("lists every command before anything is typed", () => {
  expect(filterSlashCommands("")).toEqual(slashCommands);
});

it("matches any part of a command's name, ignoring case", () => {
  expect(labels("LIST")).toEqual(["Bullet list", "Numbered list"]);
  expect(labels("quote")).toEqual(["Blockquote"]);
});

it("matches the start of a keyword", () => {
  expect(labels("h2")).toEqual(["Heading 2"]);
  expect(labels("ol")).toEqual(["Numbered list", "Bold"]);
  expect(labels("hr")).toEqual(["Divider"]);
});

it("returns nothing when no command matches", () => {
  expect(filterSlashCommands("table")).toEqual([]);
});

const applyCommand = (label: string, html: string) => {
  const editor = new Editor({ extensions: [StarterKit], content: `${html}<p>End</p>` });
  let itemStart = 0;
  editor.state.doc.descendants((node, position) => {
    if (node.text?.startsWith("Item")) itemStart = position;
  });
  editor.commands.setTextSelection(itemStart + 1);
  const command = slashCommands.find((item) => item.label === label);
  if (command) command.apply(editor.chain().focus()).run();
  const result = editor.getHTML().replace("<p>End</p>", "");
  editor.destroy();
  return result;
};

describe("turning a line into a block", () => {
  const lines = {
    paragraph: "<p>Item</p>",
    heading: "<h2>Item</h2>",
    "bullet list": "<ul><li><p>Item</p></li></ul>",
    "numbered list": "<ol><li><p>Item</p></li></ol>",
    quote: "<blockquote><p>Item</p></blockquote>",
    "list in a quote": "<blockquote><ul><li><p>Item</p></li></ul></blockquote>",
    "nested list": "<ul><li><p>Top</p><ul><li><p>Item</p></li></ul></li></ul>",
  };
  const turnIntoCommands = slashCommands.filter(({ group, label }) => group !== "style" && label !== "Divider");

  it.each(turnIntoCommands.flatMap(({ label }) => Object.entries(lines).map(([line, html]) => [label, line, html])))(
    "%s on a %s gives the same result when chosen twice",
    (label, _line, html) => {
      const once = applyCommand(label, html);
      expect(once).toContain("Item");
      expect(applyCommand(label, once)).toBe(once);
    },
  );

  it("turns a list item into a quote", () => {
    expect(applyCommand("Blockquote", "<ul><li><p>Item</p></li></ul>")).toBe("<blockquote><p>Item</p></blockquote>");
  });

  it("switches a bullet list to a numbered one", () => {
    expect(applyCommand("Numbered list", "<ul><li><p>Item</p></li></ul>")).toBe("<ol><li><p>Item</p></li></ol>");
  });

  it.each([
    ["Text", "<p>Item</p>"],
    ["Heading 2", "<h2>Item</h2>"],
  ])("lifts a list item out of its list for %s", (label, expected) => {
    expect(applyCommand(label, "<ul><li><p>Item</p></li></ul>")).toBe(expected);
  });
});
