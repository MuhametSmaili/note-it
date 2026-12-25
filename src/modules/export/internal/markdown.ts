import type { JSONContent } from "@tiptap/core";
import { isInlineImage } from "@modules/rich-text";
import { escapeLineStart, escapeText, linkDestination, longestBackticks, renderInline } from "./inline";

/**
 * Find the path of an image, relative to the Markdown file. Return `null` for a missing image: the Markdown then
 * shows its description. Return `undefined` for an image that stays a direct URL.
 */
export type MarkdownImagePath = (src: string) => string | null | undefined;

const maximumListStart = 999_999_999;

function textAttribute(node: JSONContent, name: string): string {
  const value: unknown = node.attrs?.[name];
  return typeof value === "string" ? value : "";
}

function numberAttribute(node: JSONContent, name: string, fallback: number): number {
  const value: unknown = node.attrs?.[name];
  return typeof value === "number" ? value : fallback;
}

/** Render an image. Without the image, its description is a block of its own, so it must not start like a heading. */
function renderImage(node: JSONContent, imagePath: MarkdownImagePath): string {
  const src = textAttribute(node, "src");
  const alt = escapeText(textAttribute(node, "alt").replaceAll(/\s+/g, " ").trim());
  const path = src ? imagePath(src) : null;
  if (path === null) return escapeLineStart(alt);

  const title = textAttribute(node, "title").replaceAll(/\s+/g, " ");
  const escapedTitle = title.replaceAll(/[\\"]|&(?=#?\w+;)/g, String.raw`\$&`);
  const suffix = title ? ` "${escapedTitle}"` : "";

  return `![${alt}](${linkDestination(path ?? src)}${suffix})`;
}

/** Render a heading. Markdown removes number signs at the end of a heading, so they are escaped. */
function renderHeading(node: JSONContent): string {
  const text = renderInline(node.content, "<br>").replace(/(^|\s)(#+)$/, String.raw`$1\$2`);
  return `${"#".repeat(numberAttribute(node, "level", 1))} ${text}`.trimEnd();
}

function renderCodeBlock(node: JSONContent): string {
  const code = (node.content ?? []).map((child) => child.text ?? "").join("");
  const fence = "`".repeat(Math.max(3, longestBackticks(code) + 1));
  const language = textAttribute(node, "language").split(/[\s`]/)[0] ?? "";

  return `${fence}${language}\n${code}${code && !code.endsWith("\n") ? "\n" : ""}${fence}`;
}

/** Put a prefix before each line. Only the prefix of an empty line is trimmed, so code keeps its spaces. */
const prefixLines = (text: string, first: string, rest: string): string =>
  text
    .split("\n")
    .map((line, index) => {
      const prefix = index === 0 ? first : rest;
      return line ? `${prefix}${line}` : prefix.trimEnd();
    })
    .join("\n");

/**
 * `alternate` selects the second marker style. Markdown joins two lists in a row that have the same style. A list
 * number has at most nine digits, so a list whose last number is longer starts at 1.
 */
function renderList(node: JSONContent, imagePath: MarkdownImagePath, alternate: boolean): string {
  const items = node.content ?? [];
  const start = numberAttribute(node, "start", 1);
  const first = start >= 0 && start + items.length - 1 <= maximumListStart ? start : 1;

  return items
    .map((item, index) => {
      const delimiter = alternate ? ")" : ".";
      const bullet = alternate ? "*" : "-";
      const marker = node.type === "orderedList" ? `${first + index}${delimiter}` : bullet;

      return prefixLines(renderBlocks(item.content, imagePath, true), `${marker} `, " ".repeat(marker.length + 1));
    })
    .join("\n");
}

function renderBlock(node: JSONContent, imagePath: MarkdownImagePath, alternate: boolean): string {
  switch (node.type) {
    case "paragraph":
      return renderInline(node.content);
    case "heading":
      return renderHeading(node);
    case "horizontalRule":
      return "___";
    case "codeBlock":
      return renderCodeBlock(node);
    case "blockquote":
      return prefixLines(renderBlocks(node.content, imagePath), "> ", "> ");
    case "bulletList":
    case "orderedList":
      return renderList(node, imagePath, alternate);
    case "image":
      return renderImage(node, imagePath);
    case undefined:
    default:
      return renderBlocks(node.content, imagePath);
  }
}

/**
 * Render blocks with an empty line between them. In a list item, a bullet list or a list that starts at 1 can follow
 * its paragraph directly, which keeps the outer list compact.
 */
function renderBlocks(
  nodes: readonly JSONContent[] | undefined,
  imagePath: MarkdownImagePath,
  inListItem = false,
): string {
  let result = "";
  let previous: string | undefined;
  let alternate = false;

  for (const node of nodes ?? []) {
    alternate = node.type === previous && !alternate;
    const block = renderBlock(node, imagePath, alternate);
    if (!block) continue;

    const isTight = inListItem && previous === "paragraph" && /^(?:[-*]|1[.)]) \S/.test(block) && isList(node);
    if (result) result += isTight ? "\n" : "\n\n";
    result += block;
    previous = node.type;
  }

  return result;
}

const isList = (node: JSONContent): boolean => node.type === "bulletList" || node.type === "orderedList";

/** Return the sources of the images that need a file in the archive, in document order. */
export function packagedImageSources(document: JSONContent): Set<string> {
  const sources = new Set<string>();
  const visit = (node: JSONContent) => {
    const src = node.type === "image" ? textAttribute(node, "src") : "";
    if (src.startsWith("attachment:") || isInlineImage(src)) sources.add(src);
    node.content?.forEach(visit);
  };

  visit(document);

  return sources;
}

/** Render a validated document as Markdown with a newline at the end. */
export function renderMarkdown(document: JSONContent, imagePath: MarkdownImagePath): string {
  const body = renderBlocks(document.content, imagePath);
  return body ? `${body}\n` : "";
}
