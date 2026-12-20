import { useState } from "react";
import type { Note } from "@modules/notes";
import { ConfirmNoteDeletion } from "@components";
import NoteHeader, { SingleNoteFooter } from "./note-header";
import { NotePreview } from "./note-preview";

type NoteContentProps = {
  note: Note;
  onDeleteNoteHandler: (id: string) => void;
  onError: (error: unknown) => void;
};

const NoteContent = ({ note, onDeleteNoteHandler, onError }: NoteContentProps) => {
  const [confirmDelete, setConfirmDelete] = useState<boolean>(false);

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
      <NotePreview content={note.noteContent} />
      <SingleNoteFooter note={note} onDeleteNote={onDeleteNote} onError={onError} />
    </div>
  );
};

export default NoteContent;
