import type { Database, Transaction } from "@modules/database";
import { platform } from "@platform/extension";
import { byCollectionOrder, isRecord, readNote } from "../../internal/codec";
import { legacyStorageKeys, readLegacyStorage } from "../../internal/legacy";
import type { Note, NotesEnvironment } from "../../internal/model";
import { NotesConflictError } from "../../internal/model";
import type { NotesChange, NotesList, NotesRepository } from "../../internal/repository";
import type { NotesDatabase } from "./schema";
import { legacyImport, toRow } from "./schema";

const channelName = "note-it:notes";
const stores = ["notes", "migrations"] as const;

type NotesTransaction = Transaction<NotesDatabase, (typeof stores)[number], "readwrite">;

export type IndexedDbNotesOptions = {
  readonly environment: NotesEnvironment;
  /** Reads notes in earlier formats. The default reads extension storage. */
  readonly readLegacy?: () => Promise<Record<string, unknown>>;
};

/** The note records in one transaction. Each write adds the note ID to the change notice. */
type NoteRecords = {
  readonly list: () => Promise<NotesList>;
  readonly get: (id: string) => Promise<Note | undefined>;
  readonly put: (note: Note) => Promise<void>;
  readonly remove: (id: string) => Promise<void>;
};

const rowId = (row: unknown) => (isRecord(row) && typeof row.id === "string" ? row.id : "unknown");

function recordsIn(transaction: NotesTransaction, changed: Set<string>): NoteRecords {
  const store = transaction.objectStore("notes");
  return {
    list: async () => {
      const notes: Note[] = [];
      const unreadable: string[] = [];
      for (const row of await store.getAll()) {
        try {
          notes.push(readNote(row));
        } catch {
          unreadable.push(rowId(row));
        }
      }
      return { notes: notes.toSorted(byCollectionOrder), unreadable };
    },
    get: async (id) => {
      const row = await store.get(id);
      return row === undefined ? undefined : readNote(row);
    },
    put: async (note) => {
      await store.put(toRow(note));
      changed.add(note.id);
    },
    remove: async (id) => {
      await store.delete(id);
      changed.add(id);
    },
  };
}

function broadcast(change: NotesChange) {
  const channel = new BroadcastChannel(channelName);
  // oxlint-disable-next-line unicorn/require-post-message-target-origin -- BroadcastChannel has no targetOrigin argument.
  channel.postMessage(change);
  channel.close();
}

function readChange(value: unknown): NotesChange | undefined {
  if (!isRecord(value)) return undefined;
  if (value.kind === "all") return { kind: "all" };
  if (value.kind === "notes" && Array.isArray(value.ids) && value.ids.every((id) => typeof id === "string"))
    return { kind: "notes", ids: value.ids.filter((id): id is string => typeof id === "string") };
  return undefined;
}

/**
 * Store notes in IndexedDB, one record for each note. Each view writes directly.
 * A revision check in the same transaction rejects an edit to an old version of a note.
 * After each commit, the other views get a change notice on a BroadcastChannel.
 * On first use, the repository imports notes from extension storage.
 */
export function createIndexedDbNotes(database: Database<NotesDatabase>, options: IndexedDbNotesOptions) {
  const { environment } = options;
  const readLegacy = options.readLegacy ?? (() => platform.storage.read([...legacyStorageKeys]));

  const importLegacy = async () => {
    const notes = readLegacyStorage(await readLegacy(), environment);
    await database.write(stores, async (transaction) => {
      const migrations = transaction.objectStore("migrations");
      if (await migrations.get(legacyImport)) return;
      const store = transaction.objectStore("notes");
      await Promise.all(notes.map((note) => store.put(toRow(note))));
      await migrations.put({ completedAt: environment.now() }, legacyImport);
    });
  };

  const attempt = async <T>(operation: (notes: NoteRecords) => Promise<T>) => {
    const changed = new Set<string>();
    const outcome = await database.write(stores, async (transaction) => {
      if (!(await transaction.objectStore("migrations").get(legacyImport))) return { ready: false } as const;
      return { ready: true, value: await operation(recordsIn(transaction, changed)) } as const;
    });
    if (outcome.ready && changed.size > 0) broadcast({ kind: "notes", ids: [...changed] });
    return outcome;
  };

  const transact = async <T>(operation: (notes: NoteRecords) => Promise<T>): Promise<T> => {
    const first = await attempt(operation);
    if (first.ready) return first.value;
    await importLegacy();
    const second = await attempt(operation);
    if (second.ready) return second.value;
    throw new Error("Cannot prepare the notes database.");
  };

  const repository: NotesRepository = {
    list: () => transact((notes) => notes.list()),
    get: (id) => transact((notes) => notes.get(id)),
    save: (id, change) =>
      transact(async (notes) => {
        const next = change(await notes.get(id));
        if (next && next.id !== id) throw new Error("A note cannot change its ID.");
        if (next) await notes.put(next);
        return next;
      }),
    remove: (id, expectedRevision) =>
      transact(async (notes) => {
        const current = await notes.get(id);
        if (current?.revision !== expectedRevision) throw new NotesConflictError();
        await notes.remove(id);
      }),
    watch: (listener) => {
      const channel = new BroadcastChannel(channelName);
      channel.addEventListener("message", (event: MessageEvent<unknown>) => {
        const change = readChange(event.data);
        if (change) listener(change);
      });
      return () => channel.close();
    },
  };

  return repository;
}
