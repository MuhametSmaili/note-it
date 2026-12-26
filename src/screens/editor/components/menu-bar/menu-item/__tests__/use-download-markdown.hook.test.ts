import { act, renderHook, waitFor } from "@testing-library/react";
import type { ExportImageReader } from "@modules/export";
import { Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { strFromU8, unzipSync } from "fflate";
import { useDownloadMarkdown } from "../use-download-markdown.hook";

const saved = vi.hoisted(() => ({
  downloadBlob: vi.fn<(filename: string, blob: Blob) => void>(),
}));

vi.mock("@utils/download", () => ({ downloadBlob: saved.downloadBlob }));

const noImages: ExportImageReader = async () => undefined;

const readEntry = async (blob: Blob, name: string) => {
  const files = unzipSync(new Uint8Array(await blob.arrayBuffer()));
  const entry = files[name];
  if (!entry) throw new Error(`Missing archive entry: ${name}`);
  return strFromU8(entry);
};

beforeEach(() => {
  saved.downloadBlob.mockReset();
});

it("downloads the click-time snapshot as an archive and ignores later edits", async () => {
  const editor = new Editor({ extensions: [StarterKit], content: "<h2>Snapshot</h2><p><strong>Text</strong></p>" });
  try {
    const { result } = renderHook(() => useDownloadMarkdown(editor, noImages));

    act(() => result.current.download());
    expect(result.current.isDownloading).toBe(true);
    editor.commands.setContent("<p>Changed after the export click</p>");
    await waitFor(() => expect(saved.downloadBlob).toHaveBeenCalledOnce());

    const call = saved.downloadBlob.mock.calls[0];
    if (!call) throw new Error("Missing download call.");
    expect(call[0]).toMatch(/^noteit-\d{4}(?:-\d{2}){4}\.zip$/);
    expect(await readEntry(call[1], "Snapshot.md")).toBe("## Snapshot\n\n**Text**\n");
    await waitFor(() => expect(result.current.isDownloading).toBe(false));
  } finally {
    editor.destroy();
  }
});

it("allows another export after a download fails", async () => {
  const editor = new Editor({ extensions: [StarterKit], content: "<p>Retry export</p>" });
  const failure = new Error("Download failed");
  saved.downloadBlob.mockImplementationOnce(() => {
    throw failure;
  });
  const report = vi.spyOn(console, "error").mockImplementation(() => undefined);
  try {
    const { result } = renderHook(() => useDownloadMarkdown(editor, noImages));

    act(() => result.current.download());
    await waitFor(() => expect(report).toHaveBeenCalledWith("Cannot download Markdown:", failure));
    await waitFor(() => expect(result.current.isDownloading).toBe(false));
    act(() => result.current.download());
    await waitFor(() => expect(saved.downloadBlob).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(result.current.isDownloading).toBe(false));
    expect(report).toHaveBeenCalledOnce();
  } finally {
    vi.restoreAllMocks();
    editor.destroy();
  }
});
