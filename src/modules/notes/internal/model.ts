import type { NoteContent } from "../../rich-text";

export type Note = {
  readonly id: string;
  readonly title: string;
  readonly isFavorite: boolean;
  readonly noteContent: NoteContent;
  /** The content revision. A favorite change does not change it. */
  readonly revision: number;
  /** The position in the collection. Imported notes keep their original position. New notes go to the end. */
  readonly sortKey: number;
  /** Unix time in milliseconds, or `null` if the legacy date is not known. */
  readonly createdAt: number | null;
  readonly updatedAt: number | null;
  /** The original legacy date labels. The code does not read them as timestamps. */
  readonly created?: string;
  readonly updated?: string;
};

/** The note that an editor writes to. `noteId` is `null` until the first edit with content creates the note. */
export type EditTarget = {
  readonly noteId: string | null;
  readonly revision: number;
};

export type NotesState = {
  /** Notes in collection order. */
  readonly notes: readonly Note[];
};

export type NotesSnapshot = {
  readonly state: NotesState | null;
  /** A load failure, or the notes that the code cannot read. `state` keeps the notes that it can read. */
  readonly error: Error | null;
};

/** Runtime capabilities. The composition root gives them to the domain. */
export type NotesEnvironment = {
  readonly createId: () => string;
  readonly now: () => number;
};

export type NoteEditorSession = {
  /**
   * Save the content to the target note. The first update with content creates the note.
   * Older waiting updates get the same result as the latest update.
   * If another view changed or deleted the note, the promise rejects.
   */
  update: (content: unknown) => Promise<EditTarget>;
};

/** All operations that the views can do on notes. The views get the service through dependency injection. */
export type NotesService = {
  /** Read all notes. On first use, import legacy data and keep the original records. */
  list: () => Promise<NotesState>;
  /** Return the last committed snapshot. */
  getSnapshot: () => NotesSnapshot;
  /** Call `listener` when a note changes in any extension view. Load failures are in the snapshot. */
  subscribe: (listener: () => void) => () => void;
  /** The note that the editor opens: the selected note, or else the latest note. `undefined` means a new note. */
  noteToOpen: () => Promise<Note | undefined>;
  /** Select the note that the editor opens next. `null` selects a new, empty note. */
  selectNote: (noteId: string | null) => Promise<void>;
  /** Save content as a new, separate note. */
  createNote: (content: unknown) => Promise<Note>;
  /** Set the favorite flag. The content revision does not change. */
  setFavorite: (noteId: string, value: boolean) => Promise<Note>;
  /** Delete the note only if its revision is still `expectedRevision`. */
  deleteNote: (noteId: string, expectedRevision: number) => Promise<void>;
  /** Start an editor session. When the session creates a note, that note becomes the selected note. */
  edit: (target: EditTarget) => NoteEditorSession;
  readonly attachments: NoteAttachments;
};

/** The images of notes. A document refers to an image with the `src` that `add` returns. */
export type NoteAttachments = {
  /** Store an image and return its `src`. If no saved note uses the image, cleanup deletes it later. */
  add: (image: Blob) => Promise<string>;
  /** Read the image of an `attachment:` `src`. Resolve `undefined` for other sources and for deleted images. */
  read: (src: string) => Promise<Blob | undefined>;
};

export class NotesConflictError extends Error {
  constructor() {
    super("This note changed in another view. Your text is still in the editor. Save a copy to keep it.");
    this.name = "NotesConflictError";
  }
}
