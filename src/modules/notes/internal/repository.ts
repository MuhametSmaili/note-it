import type { Attachment } from "./attachments";
import type { Folder, Note } from "./model";

/**
 * What changed in a committed write: the IDs of the notes, and whether any folder changed.
 * `all` means that a full reload is necessary.
 */
export type NotesChange =
  | { readonly kind: "notes"; readonly ids: readonly string[]; readonly folders: boolean }
  | { readonly kind: "all" };

export type FoldersList = {
  /** Readable folders in list order. */
  readonly folders: readonly Folder[];
  /** The IDs of stored records that are not valid folders. The repository does not change these records. */
  readonly unreadableFolders: readonly string[];
};

export type NotesList = FoldersList & {
  /** Readable notes in collection order. */
  readonly notes: readonly Note[];
  /** The IDs of stored records that are not valid notes. The repository does not change these records. */
  readonly unreadable: readonly string[];
};

/**
 * The storage of notes. The service has the rules. The repository only reads notes, writes notes and reports changes.
 * You can replace the adapter (IndexedDB, memory or a remote store). The service and the views do not change.
 */
export type NotesRepository = {
  /** Read all notes and folders in one transaction. */
  list: () => Promise<NotesList>;
  listFolders: () => Promise<FoldersList>;
  get: (id: string) => Promise<Note | undefined>;
  /** Read several notes in one transaction. A missing note is `undefined` at its position. */
  getMany: (ids: readonly string[]) => Promise<ReadonlyArray<Note | undefined>>;
  /**
   * In one atomic operation, read one note, calculate its next version with `change`, and store it.
   * For a missing note, `change` gets `undefined`. It returns `null` to store nothing, or throws to reject the write.
   * In the same operation, mark the attachments that the note stops using. Cleanup deletes them later.
   */
  save: (id: string, change: (current: Note | undefined) => Note | null) => Promise<Note | null>;
  /**
   * Delete the note if its revision is still `expectedRevision`. Otherwise reject with `NotesConflictError`.
   * In the same operation, delete the attachments of the note that no other note uses.
   */
  remove: (id: string, expectedRevision: number) => Promise<void>;
  /**
   * In one atomic operation, read all folders, get the folder to store from `change`, and store it.
   * If `change` returns a folder of `folders` unchanged, nothing is stored. It throws to reject the write.
   */
  saveFolder: (change: (folders: readonly Folder[]) => Folder) => Promise<Folder>;
  /**
   * Set the folder of the notes in one atomic operation. Do not change anything else in them.
   * Skip missing notes and notes that are already in the folder. Return the IDs of the notes that moved.
   * If the folder does not exist, store nothing and reject.
   */
  moveNotes: (ids: readonly string[], folderId: string | null) => Promise<readonly string[]>;
  /**
   * Delete the folder. In the same operation, move its notes and subfolders to its parent.
   * The `byFolder` index finds the notes, so the operation does not read all notes.
   */
  removeFolder: (id: string) => Promise<void>;
  /** Store an image. It stays unused until a saved note refers to it. */
  addAttachment: (attachment: Attachment) => Promise<void>;
  getAttachment: (id: string) => Promise<Attachment | undefined>;
  /** Delete the attachments that no note used during the grace period. Before the first import, do nothing. */
  collectAttachments: () => Promise<void>;
  /** Call `listener` after each commit to the same storage, from this repository and from all other repositories. */
  watch: (listener: (change: NotesChange) => void) => () => void;
};
