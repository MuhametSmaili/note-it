import { createDatabase, deleteDatabase } from "@modules/database";
import type { NotesEnvironment } from "@modules/notes";
import type { NotesDatabase } from "@modules/notes/storage";
import {
  createIndexedDbNotes,
  notesDatabaseVersion,
  retiredInboxDatabase,
  upgradeNotesDatabase,
} from "@modules/notes/storage";

export const notesEnvironment: NotesEnvironment = {
  createId: () => crypto.randomUUID(),
  now: () => Date.now(),
};

export const notesDatabase = createDatabase<NotesDatabase>({
  name: "note-it",
  version: notesDatabaseVersion,
  upgrade: upgradeNotesDatabase(notesEnvironment),
});

export const createNotesRepository = () => createIndexedDbNotes(notesDatabase, { environment: notesEnvironment });

/** Delete the images that no note used during the grace period. */
export const collectUnusedImages = () => createNotesRepository().collectAttachments();

/** Delete the editor inbox of version 1.4. The extension does not use it now. */
export const removeRetiredDatabases = () => deleteDatabase(retiredInboxDatabase);
