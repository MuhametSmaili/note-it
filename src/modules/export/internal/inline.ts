import type { JSONContent } from "@tiptap/core";

type Mark = { readonly type: string; readonly href: string };
type Run = { readonly text: string; readonly code: boolean; readonly marks: readonly Mark[] };

/** Marks from the outside to the inside, for marks that cover the same text. */
const markOrder = ["link", "underline", "strike", "bold", "italic"];
const delimiters = new Map([
  ["strike", "~~"],
  ["bold", "**"],
  ["italic", "*"],
]);
const tags = new Map([
  ["underline", "u"],
  ["strike", "del"],
  ["bold", "strong"],
  ["italic", "em"],
]);

const escapeCharacters = /[\\`*_[\]<>~]|&(?=#?\w+;)/g;
const backslash = "\\";
/** The number of an ordered list item at the start of a line. */
const listNumber = /^\d{1,9}(?=[.)](?:\s|$))/;
/** Lines that Markdown reads as a heading, a bullet list, a rule or an underlined heading. */
const blockMarkers = [/^#{1,6}(?:\s|$)/, /^[-+](?:\s|$)/, /^-[-\s|:]*$/, /^=+\s*$/];
const symbolInside = /[\p{P}\p{S}\p{Cs}]/u;
const boundaryOutside = /[\s\p{P}$+<=>^`|~]/u;

/** Escape text that Markdown would read as inline formatting. */
export const escapeText = (text: string): string => text.replaceAll(escapeCharacters, String.raw`\$&`);

/** Escape the start of a line that Markdown would read as a block, such as a heading or a list. */
export function escapeLineStart(line: string): string {
  const number = listNumber.exec(line)?.[0];
  if (number) return `${number}${backslash}${line.slice(number.length)}`;

  return blockMarkers.some((marker) => marker.test(line)) ? `${backslash}${line}` : line;
}

/** Return the length of the longest sequence of backticks. */
export function longestBackticks(text: string): number {
  let longest = 0;
  for (const [ticks] of text.matchAll(/`+/g)) longest = Math.max(longest, ticks.length);

  return longest;
}

/** Write a URL as a link destination. */
export function linkDestination(url: string): string {
  const safe = url
    .replaceAll("\\", "%5C")
    .replaceAll("<", "%3C")
    .replaceAll(">", "%3E")
    .replaceAll(/\r?\n/g, "%0A")
    .replaceAll(/&(?=#?\w+;)/g, "&amp;");

  return safe && !/[\s()]/.test(safe) ? safe : `<${safe}>`;
}

function codeSpan(text: string): string {
  const ticks = "`".repeat(longestBackticks(text) + 1);
  const padding = /^`|`$|^ .*[^ ].* $/.test(text) ? " " : "";

  return `${ticks}${padding}${text}${padding}${ticks}`;
}

function readRun(node: JSONContent): Run {
  const marks = (node.marks ?? []).map((mark): Mark => {
    const href: unknown = mark.attrs?.href;

    return { type: mark.type, href: mark.type === "link" && typeof href === "string" ? href : "" };
  });

  return {
    text: (node.text ?? "").replaceAll(/\r\n|\r|\n/g, " "),
    code: marks.some((mark) => mark.type === "code"),
    marks: marks.filter((mark) => (mark.type === "link" ? mark.href !== "" : tags.has(mark.type))),
  };
}

/** The characters around some text. They are empty at the ends of a line. */
type Around = { readonly before: string; readonly after: string };

const sameMark = (left: Mark, right: Mark) => left.type === right.type && left.href === right.href;

/** Find the mark at `start` that covers the most runs. It goes on the outside, so the other marks can nest in it. */
function widestMark(runs: readonly Run[], start: number): { mark: Mark; end: number } | undefined {
  let widest: { mark: Mark; end: number } | undefined;

  for (const type of markOrder) {
    const mark = runs[start]?.marks.find((item) => item.type === type);
    if (!mark) continue;

    let end = start + 1;
    while (runs[end]?.marks.some((item) => sameMark(item, mark))) end += 1;

    if (!widest || end > widest.end) widest = { mark, end };
  }

  return widest;
}

/**
 * Markdown ignores a delimiter between a letter and a symbol, as in `**Price:**20`. It also joins delimiters that
 * touch. Check that both sides of the text are safe.
 */
function canDelimit(delimiter: string, text: string, { before, after }: Around): boolean {
  const inner = delimiter.startsWith("~") ? text : text.replaceAll(/(?:^\*+)|(?:\*+$)/g, "");
  const isSafe = (outside: string, inside: string) =>
    outside !== delimiter.charAt(0) && (outside === "" || boundaryOutside.test(outside) || !symbolInside.test(inside));

  return isSafe(before, inner.charAt(0)) && isSafe(after, inner.at(-1) ?? "");
}

function applyMark({ type, href }: Mark, text: string, around: Around): string {
  if (type === "link") return `[${text}](${linkDestination(href)})`;

  const delimiter = delimiters.get(type);
  if (delimiter && canDelimit(delimiter, text, around)) return `${delimiter}${text}${delimiter}`;

  const tag = tags.get(type) ?? "span";

  return `<${tag}>${text}</${tag}>`;
}

/** A `!` before a link would make it an image, so it is escaped. */
const escapeImageMarker = (text: string): string => (text.endsWith("!") ? `${text.slice(0, -1)}${backslash}!` : text);

/** Runs that share one mark, with that mark removed from them. */
type Span = { readonly mark: Mark; readonly runs: readonly Run[] };

/**
 * Add the runs that share `mark` to `result`. Markdown does not allow spaces next to a delimiter, so they stay outside
 * the mark. In `***a* b**` the first delimiters are ambiguous. Thus, text that only starts with emphasis is handled as
 * if a delimiter is before it, and gets a tag.
 */
function appendMarked(result: string, { mark, runs }: Span, around: Around): string {
  const inner = renderRuns(runs, around);
  const text = inner.trim();
  if (!text) return result + inner;

  const lead = inner.slice(0, inner.length - inner.trimStart().length);
  const trail = inner.slice(inner.trimEnd().length);
  const isAmbiguous = mark.type !== "strike" && runs.length > 1 && text.startsWith("*");
  let before = lead ? " " : around.before;
  if (isAmbiguous) before = "*";

  const start = mark.type === "link" && !lead ? escapeImageMarker(result) : result;

  return start + lead + applyMark(mark, text, { before, after: trail ? " " : around.after }) + trail;
}

/** Render text runs. The widest mark goes on the outside and the other marks nest in it. */
function renderRuns(runs: readonly Run[], { before, after }: Around): string {
  let result = "";
  let index = 0;

  while (index < runs.length) {
    const run = runs[index];
    if (!run) break;

    const widest = widestMark(runs, index);
    if (widest) {
      const { mark, end } = widest;
      const marked = runs
        .slice(index, end)
        .map((item) => ({ ...item, marks: item.marks.filter((other) => !sameMark(other, mark)) }));
      const around = { before: result.slice(-1) || before, after: runs[end]?.text.charAt(0) ?? after };
      result = appendMarked(result, { mark, runs: marked }, around);
      index = end;
    } else {
      result += run.code ? codeSpan(run.text) : escapeText(run.text);
      index += 1;
    }
  }

  return result;
}

/**
 * Render the text of a paragraph or heading. `lineBreak` is the Markdown for a hard break. Hard breaks at the end have
 * no effect and are removed, because Markdown would show a backslash there.
 */
export function renderInline(nodes: readonly JSONContent[] = [], lineBreak = "\\\n"): string {
  const lines: Run[][] = [[]];
  for (const node of nodes) {
    if (node.type === "hardBreak") lines.push([]);
    else if (node.text) lines.at(-1)?.push(readRun(node));
  }

  const rendered = lines.map((line) => escapeLineStart(renderRuns(line, { before: "", after: "" }).trim()));
  while (rendered.at(-1) === "") rendered.pop();

  return rendered.join(lineBreak);
}
