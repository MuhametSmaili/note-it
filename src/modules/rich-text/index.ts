import { createDocument, getSchema } from "@tiptap/core";
import type { JSONContent, NodeViewRenderer } from "@tiptap/core";
import Image from "@tiptap/extension-image";
import { DOMSerializer } from "@tiptap/pm/model";
import StarterKit from "@tiptap/starter-kit";
import { attachmentIdOf } from "./internal/images";

export {
  attachmentIdOf,
  attachmentIds,
  attachmentSource,
  inlineImageBlob,
  isInlineImage,
  replaceImageSources,
} from "./internal/images";

/** The supported editor content. Strings contain unchanged legacy HTML. */
export type NoteContent = JSONContent | string;

export type EditorExtensionOptions = {
  /** Shows each image. A view uses it to load stored attachments. The document does not change. */
  readonly imageView?: NodeViewRenderer;
};

/** Create the editor extensions. Use them to edit, to show previews and to validate content. */
export const createEditorExtensions = ({ imageView }: EditorExtensionOptions = {}) => [
  StarterKit,
  (imageView ? Image.extend({ addNodeView: () => imageView }) : Image).configure({
    allowBase64: true,
    HTMLAttributes: { class: "block mx-auto" },
  }),
];

const schema = getSchema(createEditorExtensions());
const nodeTypes = new Set(Object.keys(schema.nodes));
const markTypes = new Set(Object.keys(schema.marks));
const textAttributes = new Set(["src", "alt", "title", "href", "target", "rel", "class", "language", "type"]);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isAttribute = (name: string, value: unknown): boolean => {
  if (textAttributes.has(name)) return value === null || typeof value === "string";
  if (name === "level") return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 6;
  if (name === "start") return typeof value === "number" && Number.isSafeInteger(value);
  if (name === "width" || name === "height")
    return (
      value === null || typeof value === "string" || (typeof value === "number" && Number.isFinite(value) && value >= 0)
    );
  return (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean" ||
    (typeof value === "number" && Number.isFinite(value))
  );
};

const isAttributes = (value: unknown): boolean =>
  isRecord(value) && Object.entries(value).every(([name, item]) => isAttribute(name, item));

const isNode = (value: unknown, depth = 0): value is JSONContent => {
  if (!isRecord(value) || depth > 100 || typeof value.type !== "string" || !nodeTypes.has(value.type)) return false;
  if (value.text !== undefined && typeof value.text !== "string") return false;
  if (value.attrs !== undefined && !isAttributes(value.attrs)) return false;
  if (
    value.marks !== undefined &&
    (!Array.isArray(value.marks) ||
      !value.marks.every(
        (mark: unknown) =>
          isRecord(mark) &&
          typeof mark.type === "string" &&
          markTypes.has(mark.type) &&
          (mark.attrs === undefined || isAttributes(mark.attrs)),
      ))
  )
    return false;
  return (
    value.content === undefined ||
    (Array.isArray(value.content) && value.content.every((child: unknown) => isNode(child, depth + 1)))
  );
};

/**
 * Validate stored content and return the same value. Do not change HTML, document nodes, marks or attributes.
 * Storage returns a new copy on each read, so the caller already owns the value and no copy is made.
 */
export function readNoteContent(value: unknown): NoteContent {
  if (typeof value === "string") return value;
  if (!isNode(value) || value.type !== "doc") throw new Error("The note contains an invalid document.");
  schema.nodeFromJSON(value).check();
  return value;
}

/**
 * Validate a new editor write and return a copy. The editor keeps its own document, and the saved note is frozen,
 * so they must not share objects. Accept legacy HTML only when you read stored data.
 */
export function readEditorDocument(value: unknown): JSONContent {
  const content = readNoteContent(value);
  if (typeof content === "string") throw new Error("New edits must contain an editor document.");
  return structuredClone(content);
}

/**
 * Read stored content as an editor document. Legacy HTML is parsed with the shared schema, so the result contains
 * only supported nodes and marks. A valid JSON document is returned without a copy.
 */
export function readNoteDocument(value: unknown): JSONContent {
  const content = readNoteContent(value);
  if (typeof content !== "string") return content;

  return readEditorDocument(createDocument(content, schema).toJSON());
}

/** Return the first line of text. Use a fallback name for a document with only images or no content. */
export function noteTitle(content: JSONContent): string {
  const document = schema.nodeFromJSON(content);
  const text = document.textBetween(0, document.content.size, "\n", "\n");
  const line = text
    .split("\n")
    .map((part) => part.trim())
    .find((part) => part.length > 0);
  if (line) return line;
  return hasNoteContent(content) ? "Image note" : "Untitled note";
}

/** Check whether a validated document contains text or an image. */
export function hasNoteContent(content: JSONContent): boolean {
  const document = schema.nodeFromJSON(content);
  if (document.textContent.trim()) return true;
  let image = false;
  document.descendants((node) => {
    if (node.type.name === "image") image = true;
    return !image;
  });
  return image;
}

const serializer = DOMSerializer.fromSchema(schema);
const previews = new WeakMap<JSONContent, DocumentFragment>();

/** The attribute that keeps the source of a stored image in a preview. The view loads the image. */
export const previewAttachmentAttribute = "data-attachment";

function drawPreview(content: NoteContent, target: Document): DocumentFragment {
  const inert = target.implementation.createHTMLDocument("");
  const fragment = inert.createDocumentFragment();
  serializer.serializeFragment(createDocument(content, schema).content, { document: inert }, fragment);
  fragment.querySelectorAll("img").forEach((image) => {
    const src = image.getAttribute("src");
    if (attachmentIdOf(src) === undefined) return;
    image.removeAttribute("src");
    image.setAttribute(previewAttachmentAttribute, src ?? "");
  });
  return fragment;
}

/**
 * Draw a note as read-only HTML, without an editor. The schema keeps only what an editor would show, so legacy HTML
 * cannot run scripts. A stored image has no `src`: its source is in `data-attachment`, and the view loads it.
 * The drawing of a document is kept, and each call returns a new copy for `target`.
 */
export function renderNoteContent(content: NoteContent, target: Document): DocumentFragment {
  if (typeof content === "string") return target.importNode(drawPreview(content, target), true);
  let drawn = previews.get(content);
  if (!drawn) {
    drawn = drawPreview(content, target);
    previews.set(content, drawn);
  }
  return target.importNode(drawn, true);
}
