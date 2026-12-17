export { createIndexedDbNotes } from "./adapters/indexed-db/repository";
export type { IndexedDbNotesOptions } from "./adapters/indexed-db/repository";
export { notesDatabaseVersion, retiredInboxDatabase, upgradeNotesDatabase } from "./adapters/indexed-db/schema";
export type { NotesDatabase } from "./adapters/indexed-db/schema";
