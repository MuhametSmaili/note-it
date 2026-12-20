import { readEditorDocument, readNoteContent } from "../index";

const stored = () => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Stored" }] }] });

it("reads stored content without copying it, because storage already returns a new copy", () => {
  const content = stored();

  expect(readNoteContent(content)).toBe(content);
});

it("copies an editor document, so the saved note does not share objects with the editor", () => {
  const content = stored();

  const saved = readEditorDocument(content);

  expect(saved).toEqual(content);
  expect(saved).not.toBe(content);
});
