import type { Attachment } from "./attachments";
import type { Note } from "./model";

/** Notes that changed in a committed write. `all` means that a full reload is necessary. */
export type NotesChange = { readonly kind: "notes"; readonly ids: readonly string[] } | { readonly kind: "all" };

export type NotesList = {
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
  list: () => Promise<NotesList>;
  get: (id: string) => Promise<Note | undefined>;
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
  /** Store an image. It stays unused until a saved note refers to it. */
  addAttachment: (attachment: Attachment) => Promise<void>;
  getAttachment: (id: string) => Promise<Attachment | undefined>;
  /** Delete the attachments that no note used during the grace period. Before the first import, do nothing. */
  collectAttachments: () => Promise<void>;
  /** Call `listener` after each commit to the same storage, from this repository and from all other repositories. */
  watch: (listener: (change: NotesChange) => void) => () => void;
};
