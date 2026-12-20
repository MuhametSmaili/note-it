import { deleteStores } from "@modules/database";
import type { DBSchema, IDBPDatabase, UpgradeTransaction } from "@modules/database";
import type { NoteContent } from "../../../rich-text";
import {
  attachmentIds,
  attachmentSource,
  inlineImageBlob,
  isInlineImage,
  replaceImageSources,
} from "../../../rich-text";
import type { Attachment } from "../../internal/attachments";
import { isRecord } from "../../internal/codec";
import { readVersionOne, versionOneKeys } from "../../internal/legacy";
import type { Folder, Note, NotesEnvironment } from "../../internal/model";

/** The stored shape of one note. Change it only with a schema upgrade. */
export type NoteRow = {
  readonly id: string;
  readonly title: string;
  readonly isFavorite: boolean;
  readonly noteContent: NoteContent;
  readonly revision: number;
  readonly sortKey: number;
  readonly createdAt: number | null;
  readonly updatedAt: number | null;
  readonly created?: string;
  readonly updated?: string;
  /** The images that the note shows. The storage fills it on each write. The `byAttachment` index uses it. */
  readonly attachmentIds: readonly string[];
  /**
   * The folder of the note. The `byFolder` index uses it. Records from before version 4 do not have it, and `null`
   * is not a valid key. Thus, the index holds only the notes that are in a folder.
   */
  readonly folderId?: string | null;
};

export type FolderRow = Folder;

export type MigrationRow = { readonly completedAt: number };

export type AttachmentRow = Attachment;

/** An attachment that no note used at the time `since`. */
export type OrphanRow = { readonly since: number };

export interface NotesDatabase extends DBSchema {
  notes: { key: string; value: NoteRow; indexes: { byAttachment: string; byFolder: string } };
  /** Folders. Notes refer to their folder with `folderId`. */
  folders: { key: string; value: FolderRow };
  /** Images. Notes refer to them with the `src` `attachment:<id>`. */
  attachments: { key: string; value: AttachmentRow };
  /** Attachments that no note uses. Cleanup deletes them after the grace period. */
  orphans: { key: string; value: OrphanRow };
  /** One-time imports that are complete. */
  migrations: { key: string; value: MigrationRow };
  /** The version-one collection. It is a read-only backup. Only a database from version one has this store. */
  state: { key: string; value: unknown };
}

export const notesDatabaseVersion = 4;

/** Version one sent edits through the background worker. Its editor stores and inbox database are not used now. */
export const retiredStores = ["editors", "replies"] as const;
export const retiredInboxDatabase = "note-it-inbox";

/** The key, in the `migrations` store, of the import from extension storage. */
export const legacyImport = "legacy-storage";

export const toRow = (note: Note): NoteRow => ({
  id: note.id,
  title: note.title,
  isFavorite: note.isFavorite,
  noteContent: note.noteContent,
  revision: note.revision,
  sortKey: note.sortKey,
  createdAt: note.createdAt,
  updatedAt: note.updatedAt,
  ...(note.created === undefined ? {} : { created: note.created }),
  ...(note.updated === undefined ? {} : { updated: note.updated }),
  attachmentIds: [...attachmentIds(note.noteContent)],
  folderId: note.folderId,
});

type AttachmentStore = { readonly put: (row: AttachmentRow) => Promise<unknown> };

/**
 * Move the inline images (base64 `data:` URLs) of note content to attachments. Each equal image is stored one time.
 * An image that the code cannot decode stays inline. It still shows.
 * The function is synchronous, and the writes go to `store`. Thus, a database upgrade can use it.
 */
export function createImageExtractor(store: AttachmentStore, environment: NotesEnvironment) {
  const stored = new Map<string, string>();
  const writes: Promise<unknown>[] = [];
  const now = environment.now();

  const extract = (src: string) => {
    if (!isInlineImage(src)) return undefined;
    const known = stored.get(src);
    if (known) return known;
    const blob = inlineImageBlob(src);
    if (!blob) return undefined;
    const id = environment.createId();
    writes.push(store.put({ id, type: blob.type, size: blob.size, createdAt: now, blob }));
    const source = attachmentSource(id);
    stored.set(src, source);
    return source;
  };

  return {
    extract: (content: NoteContent) => replaceImageSources(content, extract),
    written: () => Promise.all(writes),
  };
}

const isNoteContent = (value: unknown): value is NoteContent =>
  typeof value === "string" || (isRecord(value) && Array.isArray(value.content));

/**
 * Move the inline images of all stored notes to attachments, and fill the image list of each record.
 * For a record that the code cannot read, the content stays unchanged, and the list contains each reference in it.
 */
async function indexAttachments(transaction: UpgradeTransaction<NotesDatabase>, environment: NotesEnvironment) {
  const notes = transaction.objectStore("notes");
  const images = createImageExtractor(transaction.objectStore("attachments"), environment);
  const writes: Promise<unknown>[] = [];
  for (const row of await notes.getAll()) {
    const content: unknown = row.noteContent;
    const next = { ...row, ...(isNoteContent(content) ? { noteContent: images.extract(content) } : {}) };
    writes.push(notes.put({ ...next, attachmentIds: [...attachmentIds({ ...next, attachmentIds: [] })] }));
  }
  await Promise.all([...writes, images.written()]);
}

/**
 * Copy the version-one collection into one record for each note. Do not change `state`.
 * Invalid data causes an error. The error cancels the upgrade, and version one stays.
 */
async function migrateVersionOne(transaction: UpgradeTransaction<NotesDatabase>, environment: NotesEnvironment) {
  const state = transaction.objectStore("state");
  const [notes, draft] = await Promise.all([state.get(versionOneKeys.notes), state.get(versionOneKeys.draft)]);

  if (notes === undefined) {
    if (draft !== undefined) throw new Error("The notes checkpoint is missing. Stored draft was kept.");
    return;
  }

  const converted = readVersionOne({ notes, ...(draft === undefined ? {} : { draft }) }, environment);
  const store = transaction.objectStore("notes");
  await Promise.all(converted.map((note) => store.put(toRow(note))));
  await transaction.objectStore("migrations").put({ completedAt: environment.now() }, legacyImport);
}

/**
 * Create the upgrade for the notes database. Use it in the application database definition.
 * The upgrade creates missing stores. Thus, an empty database from another tool also upgrades.
 * The upgrade deletes the version-one editor stores. It migrates the version-one data only if `state` exists.
 * Then it moves inline images to attachments and indexes the images of each note.
 * Version 4 adds folders. It does not rewrite notes: a note without `folderId` is in no folder.
 */
export const upgradeNotesDatabase =
  (environment: NotesEnvironment) =>
  (
    database: IDBPDatabase<NotesDatabase>,
    previousVersion: number,
    transaction: UpgradeTransaction<NotesDatabase>,
  ): Promise<void> | undefined => {
    const stores = database.objectStoreNames;
    deleteStores(database, retiredStores);
    const notes = stores.contains("notes")
      ? transaction.objectStore("notes")
      : database.createObjectStore("notes", { keyPath: "id" });
    if (!notes.indexNames.contains("byAttachment"))
      notes.createIndex("byAttachment", "attachmentIds", { multiEntry: true });
    if (!notes.indexNames.contains("byFolder")) notes.createIndex("byFolder", "folderId");
    if (!stores.contains("folders")) database.createObjectStore("folders", { keyPath: "id" });
    if (!stores.contains("migrations")) database.createObjectStore("migrations");
    if (!stores.contains("attachments")) database.createObjectStore("attachments", { keyPath: "id" });
    if (!stores.contains("orphans")) database.createObjectStore("orphans");
    if (previousVersion === 0 || previousVersion >= 3) return undefined;
    const fromVersionOne = previousVersion === 1 && stores.contains("state");
    return (async () => {
      if (fromVersionOne) await migrateVersionOne(transaction, environment);
      await indexAttachments(transaction, environment);
    })();
  };
