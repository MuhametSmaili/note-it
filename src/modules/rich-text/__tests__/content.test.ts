import { readEditorDocument, readNoteContent, readNoteDocument, renderNoteContent } from "../index";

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

it("draws a new copy of a document for each preview", () => {
  const content = stored();

  const first = renderNoteContent(content, document);
  const second = renderNoteContent(content, document);

  expect(first.textContent).toBe("Stored");
  expect(second.firstChild).not.toBe(first.firstChild);
  expect(second.firstChild?.ownerDocument).toBe(document);
});

it("draws a stored image without a source, so the view can load it", () => {
  const content = { type: "doc", content: [{ type: "image", attrs: { src: "attachment:a", alt: "Stored" } }] };

  const image = renderNoteContent(content, document).querySelector("img");

  expect(image).not.toHaveAttribute("src");
  expect(image).toHaveAttribute("data-attachment", "attachment:a");
});

it("reads legacy HTML as an editor document with only supported content", () => {
  const content = readNoteDocument("<h2>Legacy</h2><p><strong>Text</strong><script>alert(1)</script></p>");

  expect(content.type).toBe("doc");
  expect(content.content).toEqual([
    { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Legacy" }] },
    { type: "paragraph", content: [{ type: "text", text: "Text", marks: [{ type: "bold" }] }] },
  ]);
});

it("returns a valid stored document without a copy", () => {
  const content = stored();

  expect(readNoteDocument(content)).toBe(content);
});
