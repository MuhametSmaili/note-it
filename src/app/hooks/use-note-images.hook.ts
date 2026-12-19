import { useNotesService } from "@app/providers/notes.provider";
import { useMemo } from "react";
import type { AttachmentImages } from "../images/attachment-images";
import { createAttachmentImages } from "../images/attachment-images";

/** Show and export the stored images of notes. */
export function useNoteImages(): AttachmentImages {
  const notes = useNotesService();
  return useMemo(() => createAttachmentImages(notes.attachments.read), [notes]);
}
