import type { Editor } from "@tiptap/react";
import { useState } from "react";

async function downloadPdf(content: string) {
  const [{ default: htmlToPdfMake }, { default: pdfMake }, { default: pdfFonts }] = await Promise.all([
    import("html-to-pdfmake"),
    import("pdfmake/build/pdfmake"),
    import("pdfmake/build/vfs_fonts"),
  ]);
  pdfMake.addVirtualFileSystem(pdfFonts);
  await pdfMake
    .createPdf({
      content: htmlToPdfMake(content),
      info: { author: "NoteIt", creationDate: new Date(), title: "note" },
    })
    .download("note-it.pdf");
}

export const useDownloadNote = (editor: Editor) => {
  const [isDownloading, setIsDownloading] = useState(false);

  const download = () => {
    setIsDownloading(true);
    downloadPdf(editor.getHTML())
      .catch((error: unknown) => console.error("Cannot download PDF:", error))
      .finally(() => setIsDownloading(false));
  };

  return { isDownloading, download };
};
