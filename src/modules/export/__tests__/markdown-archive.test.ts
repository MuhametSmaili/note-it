import { strFromU8, unzipSync } from "fflate";
import { createMarkdownArchive } from "../index";

const pngDataUrl =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=";
const pngBytes = Uint8Array.from(
  atob(pngDataUrl.slice(pngDataUrl.indexOf(",") + 1)),
  (char) => char.codePointAt(0) ?? 0,
);
const png = new Blob([pngBytes], { type: "image/png" });
const date = new Date(2026, 11, 26, 14, 5);

const paragraph = (...content: object[]) => ({ type: "paragraph", content });
const text = (value: string, marks?: object[]) => ({ type: "text", text: value, ...(marks ? { marks } : {}) });
const heading = (level: number, value: string) => ({
  type: "heading",
  attrs: { level },
  content: [text(value)],
});
const image = (src: string, alt = "", title?: string) => ({
  type: "image",
  attrs: { src, alt, ...(title ? { title } : {}) },
});
const doc = (...content: object[]) => ({ type: "doc", content });

const unzip = async (blob: Blob) => unzipSync(new Uint8Array(await blob.arrayBuffer()));

const readMarkdown = async (blob: Blob, path: string) => {
  const files = await unzip(blob);
  const bytes = files[path];
  if (!bytes) throw new Error(`Missing archive entry: ${path}`);
  return strFromU8(bytes);
};

it("writes Markdown and packaged images into one archive for a rich note", async () => {
  const readImage = vi.fn<(src: string) => Promise<Blob | undefined>>(async (src) =>
    src === "attachment:a" ? png : undefined,
  );
  const content = doc(
    heading(2, "Title"),
    paragraph(
      text("Styled", [{ type: "bold" }, { type: "italic" }, { type: "underline" }]),
      text(" and "),
      text("a link", [{ type: "link", attrs: { href: "https://example.com/" } }]),
    ),
    image("attachment:a", "Saved image", "A title"),
    image("attachment:gone", "Gone"),
    image(pngDataUrl, "Inline"),
    image("https://example.com/pic.png", "Remote"),
  );

  const archive = await createMarkdownArchive({ notes: [{ title: "My note", content }], readImage, date });

  expect(archive.filename).toBe("noteit-2026-12-26-14-05.zip");
  const files = await unzip(archive.blob);
  expect(Object.keys(files).toSorted()).toEqual(["My note.md", "assets/a.png", "assets/inline-3.png"]);
  expect(files["assets/a.png"]).toEqual(pngBytes);
  expect(files["assets/inline-3.png"]).toEqual(pngBytes);
  expect(await readMarkdown(archive.blob, "My note.md")).toBe(
    [
      "## Title",
      "",
      "<u>***Styled***</u> and [a link](https://example.com/)",
      "",
      '![Saved image](assets/a.png "A title")',
      "",
      "Gone",
      "",
      "![Inline](assets/inline-3.png)",
      "",
      "![Remote](https://example.com/pic.png)",
      "",
    ].join("\n"),
  );
  expect(readImage.mock.calls).toEqual([["attachment:a"], ["attachment:gone"]]);
});

it("formats blocks, lists, code, and escaped text as valid Markdown", async () => {
  const content = doc(
    paragraph(text(String.raw`# Not heading *stars* [brackets] and \ slash`)),
    heading(1, "Heading"),
    {
      type: "bulletList",
      content: [
        {
          type: "listItem",
          content: [
            paragraph(text("Parent")),
            {
              type: "orderedList",
              attrs: { start: 3 },
              content: [{ type: "listItem", content: [paragraph(text("Child"))] }],
            },
          ],
        },
        { type: "listItem", content: [paragraph(text("Sibling"))] },
      ],
    },
    {
      type: "orderedList",
      attrs: { start: 2 },
      content: [{ type: "listItem", content: [paragraph(text("Second"))] }],
    },
    {
      type: "blockquote",
      content: [paragraph(text("Quoted"), { type: "hardBreak" }, text("line")), paragraph(text("Next paragraph"))],
    },
    { type: "codeBlock", attrs: { language: "ts" }, content: [text("const ticks = ```;")] },
    { type: "codeBlock", attrs: { language: null }, content: [text("plain")] },
    { type: "horizontalRule" },
    paragraph(
      text("a`b", [{ type: "code" }]),
      text(" "),
      text("struck", [{ type: "strike" }]),
      text(" spaced ", [{ type: "bold" }]),
      text("under", [{ type: "underline" }]),
    ),
  );

  const archive = await createMarkdownArchive({
    notes: [{ title: "Formatting", content }],
    readImage: async () => undefined,
    date,
  });

  expect(await readMarkdown(archive.blob, "Formatting.md")).toBe(
    [
      String.raw`\# Not heading \*stars\* \[brackets\] and \\ slash`,
      "",
      "# Heading",
      "",
      "- Parent",
      "",
      "  3. Child",
      "- Sibling",
      "",
      "2. Second",
      "",
      "> Quoted\\",
      "> line",
      ">",
      "> Next paragraph",
      "",
      "````ts",
      "const ticks = ```;",
      "````",
      "",
      "```",
      "plain",
      "```",
      "",
      "___",
      "",
      "``a`b`` ~~struck~~ **spaced** <u>under</u>",
      "",
    ].join("\n"),
  );
});

it("reads legacy HTML content with the shared schema", async () => {
  const content = "<h3>Old note</h3><p><strong>Bold</strong> and <u>under</u></p><ul><li><p>Item</p></li></ul>";

  const archive = await createMarkdownArchive({
    notes: [{ title: "Old", content }],
    readImage: async () => undefined,
    date,
  });

  expect(await readMarkdown(archive.blob, "Old.md")).toBe("### Old note\n\n**Bold** and <u>under</u>\n\n- Item\n");
});

it("puts several notes next to one assets folder and shares equal images", async () => {
  const readImage = vi.fn<(src: string) => Promise<Blob | undefined>>(async () => png);
  const first = doc(image("attachment:shared"), image(pngDataUrl), paragraph(text("First")));
  const second = doc(image("attachment:shared"), image(pngDataUrl), paragraph(text("Second")));

  const archive = await createMarkdownArchive({
    notes: [
      { title: "Plan: Q1/Q2", content: first },
      { title: "plan: q1/q2", content: second },
      { title: "assets", content: doc(paragraph(text("Third"))) },
    ],
    readImage,
    date,
  });

  expect(archive.filename).toBe("noteit-2026-12-26-14-05.zip");
  const files = await unzip(archive.blob);
  expect(Object.keys(files).toSorted()).toEqual([
    "Plan Q1 Q2.md",
    "assets.md",
    "assets/inline-2.png",
    "assets/shared.png",
    "plan q1 q2 (2).md",
  ]);
  const images = "![](assets/shared.png)\n\n![](assets/inline-2.png)";
  expect(await readMarkdown(archive.blob, "Plan Q1 Q2.md")).toBe(`${images}\n\nFirst\n`);
  expect(await readMarkdown(archive.blob, "plan q1 q2 (2).md")).toBe(`${images}\n\nSecond\n`);
  expect(readImage).toHaveBeenCalledExactlyOnceWith("attachment:shared");
});

it.each([
  ["CON", "CON_"],
  ["nul.backup", "nul_.backup"],
  [" ... ", "Untitled note"],
  ["../../etc/passwd", "etc passwd"],
  ["Tab\tand\nline", "Tab and line"],
  ["Shënim 📝", "Shënim 📝"],
  ["x".repeat(300), "x".repeat(80)],
  ["📝".repeat(80), "📝".repeat(50)],
])("makes a safe file name from the title %j", async (title, expected) => {
  const notes = [{ title, content: doc(paragraph(text("Text"))) }];

  const archive = await createMarkdownArchive({ notes, readImage: async () => undefined, date });

  expect(Object.keys(await unzip(archive.blob))).toEqual([`${expected}.md`]);
});

const bold = { type: "bold" };
const italic = { type: "italic" };
const link = { type: "link", attrs: { href: "https://example.com/" } };
const lineBreak = { type: "hardBreak" };
const bullets = (...items: object[][]) => ({
  type: "bulletList",
  content: items.map((content) => ({ type: "listItem", content })),
});

it.each([
  ["nested emphasis", [paragraph(text("a", [bold]), text("b", [bold, italic]))], "**a*b***"],
  ["emphasis next to a letter", [paragraph(text("Price:", [bold]), text("20"))], "<strong>Price:</strong>20"],
  ["neighbouring emphasis", [paragraph(text("a", [bold]), text("b", [italic]))], "**a**<em>b</em>"],
  [
    "a link with a bold part",
    [paragraph(text("a ", [link]), text("b", [bold, link]))],
    "[a **b**](https://example.com/)",
  ],
  [
    "an exclamation mark before a link",
    [paragraph(text("Go!"), text("a", [link]))],
    String.raw`Go\![a](https://example.com/)`,
  ],
  ["a line break at the end", [paragraph(text("a"), lineBreak), paragraph(text("b"))], "a\n\nb"],
  [
    "a line break in a heading",
    [{ ...heading(1, ""), content: [text("a"), lineBreak, text("b #")] }],
    String.raw`# a<br>b \#`,
  ],
  ["spaces at the start of a line", [paragraph(text("    a"))], "a"],
  ["block syntax after a line break", [paragraph(text("a"), lineBreak, text("1. b"))], "a\\\n1\\. b"],
  [
    "text that only looks like syntax",
    [paragraph(text("#tag -5 3.14 &amp; R&D"))],
    String.raw`#tag -5 3.14 \&amp; R&D`,
  ],
  ["two lists in a row", [bullets([paragraph(text("a"))]), bullets([paragraph(text("b"))])], "- a\n\n* b"],
  ["a rule in a list item", [bullets([paragraph(), { type: "horizontalRule" }])], "- ___"],
  ["a compact nested list", [bullets([paragraph(text("a")), bullets([paragraph(text("b"))])])], "- a\n  - b"],
  ["a missing image that looks like a heading", [image("attachment:gone", "# Chart")], String.raw`\# Chart`],
  ["a missing image that looks like a list", [image("attachment:gone", " 1. Diagram")], String.raw`1\. Diagram`],
  [
    "spaces at the end of code in a list item",
    [bullets([paragraph(text("a")), { type: "codeBlock", content: [text("foo  \n\nbar\t")] }])],
    "- a\n\n  ```\n  foo  \n\n  bar\t\n  ```",
  ],
  [
    "an ordered list whose last number is too long",
    [
      {
        type: "orderedList",
        attrs: { start: 999_999_999 },
        content: [
          { type: "listItem", content: [paragraph(text("a"))] },
          { type: "listItem", content: [paragraph(text("b"))] },
        ],
      },
    ],
    "1. a\n2. b",
  ],
])("keeps the meaning of %s", async (_name, content, expected) => {
  const archive = await createMarkdownArchive({
    notes: [{ title: "Note", content: doc(...content) }],
    readImage: async () => undefined,
    date,
  });

  expect(await readMarkdown(archive.blob, "Note.md")).toBe(`${expected}\n`);
});

it.each([
  [new Date(2026, 11, 26, 23, 59), "noteit-2026-12-26-23-59.zip"],
  [new Date(2027, 0, 5, 0, 0), "noteit-2027-01-05-00-00.zip"],
])("names the archive by the local date and time %s", async (day, expected) => {
  const notes = [{ title: "Note", content: doc(paragraph(text("Text"))) }];

  const archive = await createMarkdownArchive({ notes, readImage: async () => undefined, date: day });

  expect(archive.filename).toBe(expected);
});

it("rejects an empty export and reports image read failures", async () => {
  await expect(createMarkdownArchive({ notes: [], readImage: async () => undefined, date })).rejects.toThrow(
    "Choose at least one note to export.",
  );
  const failure = new Error("Image store failed");
  await expect(
    createMarkdownArchive({
      notes: [{ title: "Broken", content: doc(image("attachment:a")) }],
      readImage: async () => {
        throw failure;
      },
      date,
    }),
  ).rejects.toBe(failure);
});

it("exports the description of a stored image that cannot be read", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  const damaged = new Blob([pngBytes], { type: "image/png" });
  vi.spyOn(damaged, "arrayBuffer").mockRejectedValue(new DOMException("Gone", "NotReadableError"));

  const archive = await createMarkdownArchive({
    notes: [{ title: "Damaged", content: doc(image("attachment:a", "Chart"), paragraph(text("Text"))) }],
    readImage: async () => damaged,
    date,
  });

  expect(Object.keys(await unzip(archive.blob))).toEqual(["Damaged.md"]);
  expect(await readMarkdown(archive.blob, "Damaged.md")).toBe("Chart\n\nText\n");
  expect(warn).toHaveBeenCalledOnce();
  warn.mockRestore();
});
