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
  /**
   * The folder of the note, or `null` if the note is not in a folder. A note is in one folder at most.
   * A move does not change `revision` or `updatedAt`. Thus, an open editor does not get a conflict.
   */
  readonly folderId: string | null;
};

/** A folder that has a fixed job. The code finds it by its role, not by its name. Thus, the user can rename it. */
export type FolderRole = "sessions";

export type Folder = {
  readonly id: string;
  /** The name is unique among the folders that have the same parent. Case does not matter. */
  readonly name: string;
  /** The parent folder, or `null` for a top-level folder. All folders are top-level until nesting is available. */
  readonly parentId: string | null;
  readonly role: FolderRole | null;
  /** The position in the folder list. New folders go to the end. */
  readonly sortKey: number;
  /** Unix time in milliseconds. */
  readonly createdAt: number;
  readonly updatedAt: number;
};

/** The note that an editor writes to. `noteId` is `null` until the first edit with content creates the note. */
export type EditTarget = {
  readonly noteId: string | null;
  readonly revision: number;
};

export type NotesState = {
  /** Notes in collection order. */
  readonly notes: readonly Note[];
  /** Folders in list order. */
  readonly folders: readonly Folder[];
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
  /**
   * Put the notes in a folder, or take them out of their folders with `null`, in one write.
   * Deleted notes are skipped. If the folder does not exist, nothing moves and the promise rejects.
   */
  moveNotes: (noteIds: readonly string[], folderId: string | null) => Promise<void>;
  /** Start an editor session. When the session creates a note, that note becomes the selected note. */
  edit: (target: EditTarget) => NoteEditorSession;
  readonly attachments: NoteAttachments;
  readonly folders: NoteFolders;
};

/** The folders of notes. */
export type NoteFolders = {
  /** Create a top-level folder. If a top-level folder already has this name, return that folder. */
  create: (name: string) => Promise<Folder>;
  /** Rename a folder. The name must not be the name of another folder with the same parent. */
  rename: (folderId: string, name: string) => Promise<Folder>;
  /** Delete a folder. Its notes and subfolders move to its parent. A missing folder is not an error. */
  remove: (folderId: string) => Promise<void>;
  /**
   * Return the folder that has this role. If there is none, a top-level folder with the default name gets the role,
   * or a new folder is created. Calls at the same time return the same folder.
   */
  forRole: (role: FolderRole) => Promise<Folder>;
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
