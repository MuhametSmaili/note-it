import { useEditorAppearance } from "@hooks/use-editor-appearance.hook";
import type { Editor } from "@tiptap/react";
import type { Content } from "pdfmake/interfaces";
import { useState } from "react";

// Headings use a fixed line height in src/styles/editor.css.
const headingLineHeight = 1.3;

async function downloadPdf(content: string, lineSpacing: number) {
  const [{ default: htmlToPdfMake }, { default: pdfMake }, { default: pdfFonts }] = await Promise.all([
    import("html-to-pdfmake"),
    import("pdfmake/build/pdfmake"),
    import("pdfmake/build/vfs_fonts"),
  ]);
  pdfMake.addVirtualFileSystem(pdfFonts);
  await pdfMake
    .createPdf({
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- html-to-pdfmake's types are intentionally loose to avoid a pdfmake dependency.
      content: htmlToPdfMake(content, {
        defaultStyles: {
          p: { lineHeight: lineSpacing },
          li: { lineHeight: lineSpacing },
          blockquote: { lineHeight: lineSpacing },
          pre: { lineHeight: lineSpacing },
          code: { lineHeight: lineSpacing },
          h1: { lineHeight: headingLineHeight },
          h2: { lineHeight: headingLineHeight },
          h3: { lineHeight: headingLineHeight },
          h4: { lineHeight: lineSpacing },
          h5: { lineHeight: lineSpacing },
          h6: { lineHeight: lineSpacing },
        },
      }) as Content,
      defaultStyle: { lineHeightMode: "css" },
      info: { author: "NoteIt", creationDate: new Date(), title: "note" },
    })
    .download("note-it.pdf");
}

const keepImages = async (html: string) => html;

export const useDownloadNote = (editor: Editor, embedImages = keepImages) => {
  const [isDownloading, setIsDownloading] = useState(false);
  const { lineSpacing } = useEditorAppearance();

  const download = () => {
    setIsDownloading(true);
    embedImages(editor.getHTML())
      .then((html) => downloadPdf(html, lineSpacing))
      .catch((error: unknown) => console.error("Cannot download PDF:", error))
      .finally(() => setIsDownloading(false));
  };

  return { isDownloading, download };
};
