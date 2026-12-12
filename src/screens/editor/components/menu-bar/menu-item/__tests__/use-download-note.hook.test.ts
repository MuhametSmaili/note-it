import { act, renderHook, waitFor } from "@testing-library/react";
import { Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import pdfMake from "pdfmake/build/pdfmake";
import type { TDocumentDefinitions } from "pdfmake/interfaces";
import { richNote } from "../../../../../../../test/fixtures/rich-note";
import { useDownloadNote } from "../use-download-note.hook";

const appearance = vi.hoisted(() => ({ lineSpacing: 1.5 }));

vi.mock("@hooks/use-editor-appearance.hook", () => ({
  useEditorAppearance: () => appearance,
}));

const collectLineHeights = (value: unknown): number[] => {
  if (Array.isArray(value)) return value.flatMap(collectLineHeights);
  if (typeof value !== "object" || value === null) return [];
  const own = "lineHeight" in value && typeof value.lineHeight === "number" ? [value.lineHeight] : [];
  return [...own, ...Object.values(value).flatMap(collectLineHeights)];
};

beforeEach(() => {
  appearance.lineSpacing = 1.5;
});

it("exports rich text, fonts, links, and metadata to PDF", async () => {
  const editor = new Editor({
    extensions: [StarterKit],
    content: {
      ...richNote.noteContent,
      content: richNote.noteContent.content.filter((node) => node.type !== "image"),
    },
  });
  const createPdf = pdfMake.createPdf.bind(pdfMake);
  const download = vi.fn<(filename?: string) => Promise<void>>().mockResolvedValue(undefined);
  const generated = Promise.withResolvers<Buffer>();
  vi.spyOn(pdfMake, "createPdf").mockImplementation((...args) => {
    const document = createPdf(...args);
    document.getBuffer().then(generated.resolve, generated.reject);
    document.download = download;
    return document;
  });

  try {
    const { result } = renderHook(() => useDownloadNote(editor));

    act(() => result.current.download());
    const wasDownloading = result.current.isDownloading;
    editor.commands.setContent("<p>Changed after the export click</p>");
    await waitFor(() => expect(result.current.isDownloading).toBe(false));
    const loading = getDocument({ data: new Uint8Array(await generated.promise) });
    try {
      const pdf = await loading.promise;
      const metadata = await pdf.getMetadata();
      const firstPage = await pdf.getPage(1);
      const content = await firstPage.getTextContent();
      const text = content.items.flatMap((item) => ("str" in item ? [item.str] : [])).join(" ");
      const fonts = new Set(content.items.flatMap((item) => ("fontName" in item ? [item.fontName] : [])));
      const annotations = await firstPage.getAnnotations();

      expect(wasDownloading).toBe(true);
      expect(download).toHaveBeenCalledExactlyOnceWith("note-it.pdf");
      expect(pdf.numPages).toBe(1);
      expect(metadata.info).toMatchObject({ Author: "NoteIt", Title: "note" });
      for (const expected of [
        "Legacy heading",
        "Styled text",
        "a link",
        "Plain text",
        "Bullet item",
        "Ordered item",
        "Quoted text",
        "const saved = true;",
        "End of saved note",
      ]) {
        expect(text).toContain(expected);
      }
      expect(fonts.size).toBeGreaterThanOrEqual(3);
      expect(text).not.toContain("Changed after the export click");
      expect(annotations).toEqual(
        expect.arrayContaining([expect.objectContaining({ subtype: "Link", url: "https://example.com/" })]),
      );
    } finally {
      await loading.destroy();
    }
  } finally {
    vi.restoreAllMocks();
    editor.destroy();
  }
});

it("applies the editor line spacing to the exported PDF", async () => {
  appearance.lineSpacing = 1.8;
  const editor = new Editor({
    extensions: [StarterKit],
    content:
      "<h1>Heading</h1><p>Paragraph text</p><ul><li><p>List item</p></li></ul><blockquote><p>Quote</p></blockquote><pre><code>Code</code></pre>",
  });
  const createPdf = pdfMake.createPdf.bind(pdfMake);
  let definition: TDocumentDefinitions | undefined;
  vi.spyOn(pdfMake, "createPdf").mockImplementation((...args) => {
    definition = args[0];
    const document = createPdf(...args);
    document.download = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
    return document;
  });

  try {
    const { result } = renderHook(() => useDownloadNote(editor));

    act(() => result.current.download());
    await waitFor(() => expect(result.current.isDownloading).toBe(false));

    expect(definition?.defaultStyle).toEqual({ lineHeightMode: "css" });
    const lineHeights = collectLineHeights(definition?.content);
    expect(lineHeights).toContain(1.8);
    expect(lineHeights).toContain(1.3);
  } finally {
    vi.restoreAllMocks();
    editor.destroy();
  }
});

it("allows another export after a download fails", async () => {
  const editor = new Editor({ extensions: [StarterKit], content: "<p>Retry export</p>" });
  const createPdf = pdfMake.createPdf.bind(pdfMake);
  const failure = new Error("Download failed");
  const download = vi.fn<() => Promise<void>>().mockRejectedValueOnce(failure).mockResolvedValue(undefined);
  const report = vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(pdfMake, "createPdf").mockImplementation((...args) => {
    const document = createPdf(...args);
    document.download = download;
    return document;
  });

  try {
    const { result } = renderHook(() => useDownloadNote(editor));

    act(() => result.current.download());
    await waitFor(() => expect(report).toHaveBeenCalledWith("Cannot download PDF:", failure));
    await waitFor(() => expect(result.current.isDownloading).toBe(false));
    act(() => result.current.download());

    await waitFor(() => expect(download).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(result.current.isDownloading).toBe(false));
    expect(report).toHaveBeenCalledOnce();
  } finally {
    vi.restoreAllMocks();
    editor.destroy();
  }
});
