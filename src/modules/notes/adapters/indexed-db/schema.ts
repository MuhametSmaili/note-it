import { deleteStores } from "@modules/database";
import type { DBSchema, IDBPDatabase, UpgradeTransaction } from "@modules/database";
import type { NoteContent } from "../../../rich-text";
import { readVersionOne, versionOneKeys } from "../../internal/legacy";
import type { Note, NotesEnvironment } from "../../internal/model";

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
};

export type MigrationRow = { readonly completedAt: number };

export interface NotesDatabase extends DBSchema {
  notes: { key: string; value: NoteRow };
  /** One-time imports that are complete. */
  migrations: { key: string; value: MigrationRow };
  /** The version-one collection. It is a read-only backup. Only a database from version one has this store. */
  state: { key: string; value: unknown };
}

export const notesDatabaseVersion = 2;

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
});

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
 * The upgrade deletes the version-one editor stores. It migrates data only if the `state` store exists.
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
    if (!stores.contains("notes")) database.createObjectStore("notes", { keyPath: "id" });
    if (!stores.contains("migrations")) database.createObjectStore("migrations");
    return previousVersion === 1 && stores.contains("state") ? migrateVersionOne(transaction, environment) : undefined;
  };
