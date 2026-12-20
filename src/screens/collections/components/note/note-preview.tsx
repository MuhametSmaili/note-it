import { useNoteImages } from "@app/hooks/use-note-images.hook";
import type { NoteContent } from "@modules/rich-text";
import { renderNoteContent } from "@modules/rich-text";
import { useCallback } from "react";

type NotePreviewProps = { readonly content: NoteContent };

/**
 * Show a note as read-only HTML. It creates no editor, so a long list of notes opens and closes fast.
 * The drawing and its stored images belong to the element: they come when it attaches and go when it leaves.
 */
export function NotePreview({ content }: NotePreviewProps) {
  const { showPreviewImages } = useNoteImages();
  const draw = useCallback(
    (element: HTMLDivElement) => {
      element.replaceChildren(renderNoteContent(content, element.ownerDocument));
      const release = showPreviewImages(element);
      return () => {
        release();
        element.replaceChildren();
      };
    },
    [content, showPreviewImages],
  );

  return (
    <div style={{ maxHeight: "200px", overflow: "hidden" }}>
      <div
        ref={draw}
        // oxlint-disable-next-line better-tailwindcss/no-unknown-classes -- The preview uses the editor content styles.
        className="ProseMirror max-h-[100px] min-w-[182px] overflow-hidden p-2 pr-0 break-words text-ellipsis whitespace-pre-wrap"
      />
    </div>
  );
}
