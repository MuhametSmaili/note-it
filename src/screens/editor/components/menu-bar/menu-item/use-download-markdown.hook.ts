import type { ExportImageReader } from "@modules/export";
import { noteTitle } from "@modules/rich-text";
import type { Editor } from "@tiptap/react";
import { useState } from "react";
import { downloadBlob } from "@utils/download";

async function downloadMarkdown(editor: Editor, readImage: ExportImageReader) {
  const content = editor.getJSON();
  const title = noteTitle(content);

  const { createMarkdownArchive } = await import("@modules/export");
  const { filename, blob } = await createMarkdownArchive({
    notes: [{ title, content }],
    readImage,
    date: new Date(),
  });

  downloadBlob(filename, blob);
}

export const useDownloadMarkdown = (editor: Editor, readImage: ExportImageReader) => {
  const [isDownloading, setIsDownloading] = useState(false);

  const download = () => {
    setIsDownloading(true);
    downloadMarkdown(editor, readImage)
      .catch((error: unknown) => console.error("Cannot download Markdown:", error))
      .finally(() => setIsDownloading(false));
  };

  return { isDownloading, download };
};
