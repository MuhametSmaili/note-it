import { useState } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import type { Note } from "@modules/notes";
import { createEditorExtensions } from "@modules/rich-text";
import { ConfirmNoteDeletion } from "@components";
import { useNoteImages } from "@app/hooks/use-note-images.hook";
import NoteHeader, { SingleNoteFooter } from "./note-header";

type NoteContentProps = {
  note: Note;
  onDeleteNoteHandler: (id: string) => void;
  onError: (error: unknown) => void;
};

const NoteContent = ({ note, onDeleteNoteHandler, onError }: NoteContentProps) => {
  const [confirmDelete, setConfirmDelete] = useState<boolean>(false);
  const { imageView } = useNoteImages();

  const editor = useEditor({
    extensions: createEditorExtensions({ imageView }),
    content: note.noteContent,
    editable: false,
    editorProps: {
      attributes: {
        class: "ProseMirror p-2 pr-0 min-w-[182px] max-h-[100px] overflow-hidden text-ellipsis",
      },
    },
  });

  const onDeleteNote = () => {
    setConfirmDelete((state) => !state);
  };

  return (
    <div className="relative m-2 h-full max-h-[300px] max-w-[200px] overflow-hidden rounded-md border border-primary">
      {confirmDelete ? (
        <ConfirmNoteDeletion
          onDeclineHandler={onDeleteNote}
          onConfirmHandler={() => note.id && onDeleteNoteHandler(note.id)}
        />
      ) : null}
      <NoteHeader note={note} onError={onError} />
      <EditorContent editor={editor} style={{ maxHeight: "200px", overflow: "hidden" }} />
      <SingleNoteFooter note={note} onDeleteNote={onDeleteNote} onError={onError} />
    </div>
  );
};

export default NoteContent;
