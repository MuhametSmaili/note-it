import type { JSONContent } from "@tiptap/core";

const scheme = "attachment:";
const reference = /attachment:([\w-]+)/g;
const htmlImageSource = /(<img\b[^>]*?\bsrc\s*=\s*)(["'])(.*?)\2/gi;
const inlineImage = /^data:(image\/[\w.+-]+)(?:;[^;,]*)*;base64,/i;
const maxDepth = 200;

/** The `src` of an image that is stored in the attachments store. */
export const attachmentSource = (id: string) => `${scheme}${id}`;

/** Return the attachment ID of an image `src`, or `undefined` for other sources. */
export function attachmentIdOf(src: unknown): string | undefined {
  if (typeof src !== "string" || !src.startsWith(scheme)) return undefined;
  const id = src.slice(scheme.length);
  return /^[\w-]+$/.test(id) ? id : undefined;
}

/**
 * Find all attachment references in a stored value. The value can be a document, legacy HTML or a record that
 * the code cannot read. Thus, cleanup never deletes an image that any stored note still shows.
 */
export function attachmentIds(value: unknown, found = new Set<string>(), depth = 0): Set<string> {
  if (typeof value === "string") {
    if (value.includes(scheme)) for (const [, id] of value.matchAll(reference)) if (id) found.add(id);
  } else if (Array.isArray(value)) {
    if (depth < maxDepth) value.forEach((item: unknown) => attachmentIds(item, found, depth + 1));
  } else if (typeof value === "object" && value !== null && depth < maxDepth) {
    Object.values(value).forEach((item: unknown) => attachmentIds(item, found, depth + 1));
  }
  return found;
}

function replaceInDocument(node: JSONContent, replace: (src: string) => string | undefined): JSONContent {
  let next = node;
  const src: unknown = node.attrs?.src;
  if (node.type === "image" && typeof src === "string") {
    const replacement = replace(src);
    if (replacement !== undefined && replacement !== src)
      next = { ...node, attrs: { ...node.attrs, src: replacement } };
  }
  if (!node.content) return next;
  const content = node.content.map((child) => replaceInDocument(child, replace));
  return content.some((child, index) => child !== node.content?.[index]) ? { ...next, content } : next;
}

/**
 * Replace the `src` of each image in a document or in legacy HTML. `replace` returns `undefined` to keep a source.
 * The function does not change the input. If nothing changes, it returns the input.
 */
export function replaceImageSources(content: string, replace: (src: string) => string | undefined): string;
export function replaceImageSources(content: JSONContent, replace: (src: string) => string | undefined): JSONContent;
export function replaceImageSources(
  content: JSONContent | string,
  replace: (src: string) => string | undefined,
): JSONContent | string;
export function replaceImageSources(
  content: JSONContent | string,
  replace: (src: string) => string | undefined,
): JSONContent | string {
  if (typeof content !== "string") return replaceInDocument(content, replace);
  return content.replaceAll(htmlImageSource, (match, ...groups: string[]) => {
    const [start, quote, src = ""] = groups;
    const replacement = replace(src);
    return replacement === undefined ? match : `${start}${quote}${replacement}${quote}`;
  });
}

/** Check whether an image `src` contains the image data (a base64 `data:` URL). */
export const isInlineImage = (src: string) => inlineImage.test(src);

/**
 * Decode a base64 image `data:` URL. Return `undefined` if the source is not a valid inline image.
 * The function is synchronous. Thus, a database upgrade can use it.
 */
export function inlineImageBlob(src: string): Blob | undefined {
  const type = inlineImage.exec(src)?.[1];
  if (!type) return undefined;
  try {
    const binary = atob(src.slice(src.indexOf(",") + 1));
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index++) bytes[index] = binary.codePointAt(index) ?? 0;
    return new Blob([bytes], { type: type.toLowerCase() });
  } catch {
    return undefined;
  }
}
