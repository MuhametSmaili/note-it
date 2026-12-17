import { useNotesService } from "@app/providers/notes.provider";
import type { EditTarget, Note } from "@modules/notes";
import type { JSONContent } from "@tiptap/react";
import { useRef, useState } from "react";

export type EditorFeedback = { readonly kind: "error" | "success"; readonly message: string };

type Callbacks = { readonly onSuccess?: () => void; readonly onFailure?: () => void };

const messageOf = (error: unknown) => (error instanceof Error ? error.message : "Cannot save this note.");

/**
 * The editor state for one open note: autosave, delete and "Save a copy".
 * The hook shows only the result of the latest operation. Thus, a slow, older save cannot hide a newer error.
 */
export function useNoteEditing(note: Note | undefined) {
  const notes = useNotesService();
  const [session] = useState(() => notes.edit({ noteId: note?.id ?? null, revision: note?.revision ?? 0 }));
  const [noteId, setNoteId] = useState(note?.id ?? null);
  const [feedback, setFeedback] = useState<EditorFeedback | null>(null);
  const latestOperation = useRef(0);

  const observe = (operation: Promise<unknown>, message = "", callbacks: Callbacks = {}) => {
    const request = ++latestOperation.current;
    setFeedback(null);
    operation.then(
      () => {
        if (request === latestOperation.current) setFeedback(message ? { kind: "success", message } : null);
        callbacks.onSuccess?.();
      },
      (error: unknown) => {
        if (request === latestOperation.current) setFeedback({ kind: "error", message: messageOf(error) });
        callbacks.onFailure?.();
      },
    );
  };

  const save = async (document: JSONContent): Promise<EditTarget> => {
    const target = await session.update(document);
    if (target.noteId !== null) setNoteId(target.noteId);
    return target;
  };

  const remove = async (document: JSONContent) => {
    const latest = await save(document);
    if (latest.noteId !== null) await notes.deleteNote(latest.noteId, latest.revision);
    await notes.selectNote(null).catch((error: unknown) => console.error("Cannot remember the open note:", error));
  };

  return {
    noteId,
    feedback,
    save: (document: JSONContent) => observe(save(document)),
    remove: (document: JSONContent, callbacks: Callbacks) => observe(remove(document), "", callbacks),
    saveCopy: (document: JSONContent) => observe(notes.createNote(document), "Saved a copy to Collections"),
  };
}
