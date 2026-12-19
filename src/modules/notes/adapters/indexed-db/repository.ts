import type { Database, Transaction } from "@modules/database";
import { platform } from "@platform/extension";
import { attachmentIds } from "../../../rich-text";
import type { Attachment } from "../../internal/attachments";
import { collectAttachments, readAttachment, referenceChanges, removeNow } from "../../internal/attachments";
import { byCollectionOrder, isRecord, readNote } from "../../internal/codec";
import { legacyStorageKeys, readLegacyStorage } from "../../internal/legacy";
import type { Note, NotesEnvironment } from "../../internal/model";
import { NotesConflictError } from "../../internal/model";
import type { NotesChange, NotesList, NotesRepository } from "../../internal/repository";
import type { NotesDatabase } from "./schema";
import { createImageExtractor, legacyImport, toRow } from "./schema";

const channelName = "note-it:notes";
const stores = ["notes", "migrations", "attachments", "orphans"] as const;

type NotesTransaction = Transaction<NotesDatabase, (typeof stores)[number], "readwrite">;

export type IndexedDbNotesOptions = {
  readonly environment: NotesEnvironment;
  /** Reads notes in earlier formats. The default reads extension storage. */
  readonly readLegacy?: () => Promise<Record<string, unknown>>;
};

/** The records in one transaction. Each note write adds the note ID to the change notice. */
type NoteRecords = {
  readonly list: () => Promise<NotesList>;
  readonly get: (id: string) => Promise<Note | undefined>;
  readonly put: (note: Note, previous: Note | undefined) => Promise<void>;
  readonly remove: (note: Note) => Promise<void>;
  readonly addAttachment: (attachment: Attachment) => Promise<void>;
  readonly getAttachment: (id: string) => Promise<Attachment | undefined>;
  readonly collectAttachments: () => Promise<void>;
};

const rowId = (row: unknown) => (isRecord(row) && typeof row.id === "string" ? row.id : "unknown");

function attachmentsIn(transaction: NotesTransaction, now: number) {
  const files = transaction.objectStore("attachments");
  const orphans = transaction.objectStore("orphans");
  const byAttachment = transaction.objectStore("notes").index("byAttachment");

  const mark = (ids: readonly string[], since: number) => Promise.all(ids.map((id) => orphans.put({ since }, id)));

  return {
    add: async (attachment: Attachment) => {
      await Promise.all([files.put(attachment), orphans.put({ since: now }, attachment.id)]);
    },
    get: async (id: string) => readAttachment(await files.get(id)),
    track: async (previous: unknown, next: unknown) => {
      const { added, removed } = referenceChanges(previous, next);
      await Promise.all([...added.map((id) => orphans.delete(id)), mark(removed, now)]);
    },
    release: (note: Note) => mark([...attachmentIds(note)], removeNow),
    collect: async () => {
      const [ids, marks] = await Promise.all([orphans.getAllKeys(), orphans.getAll()]);
      if (ids.length === 0) return;
      const users = await Promise.all(ids.map((id) => byAttachment.count(id)));
      const referenced = new Set(ids.filter((_, index) => (users[index] ?? 0) > 0));
      const entries = ids.map((id, index) => [id, marks[index]?.since ?? now] as const);
      const { used, expired } = collectAttachments(entries, referenced, now);
      await Promise.all([...used, ...expired].map((id) => orphans.delete(id)));
      await Promise.all(expired.map((id) => files.delete(id)));
    },
  };
}

function recordsIn(transaction: NotesTransaction, changed: Set<string>, now: number): NoteRecords {
  const store = transaction.objectStore("notes");
  const attachments = attachmentsIn(transaction, now);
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
    put: async (note, previous) => {
      await Promise.all([store.put(toRow(note)), attachments.track(previous, note)]);
      changed.add(note.id);
    },
    remove: async (note) => {
      await Promise.all([store.delete(note.id), attachments.release(note)]);
      changed.add(note.id);
      await attachments.collect();
    },
    addAttachment: attachments.add,
    getAttachment: attachments.get,
    collectAttachments: attachments.collect,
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
 * Images are separate records. Each note write marks the images that the note stops using, in the same transaction.
 * The `byAttachment` index finds the notes that use an image. Thus, cleanup does not read all notes.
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
      const images = createImageExtractor(transaction.objectStore("attachments"), environment);
      await Promise.all([
        ...notes.map((note) => store.put(toRow({ ...note, noteContent: images.extract(note.noteContent) }))),
        images.written(),
      ]);
      await migrations.put({ completedAt: environment.now() }, legacyImport);
    });
  };

  const attempt = async <T>(operation: (notes: NoteRecords) => Promise<T>) => {
    const changed = new Set<string>();
    const outcome = await database.write(stores, async (transaction) => {
      if (!(await transaction.objectStore("migrations").get(legacyImport))) return { ready: false } as const;
      return { ready: true, value: await operation(recordsIn(transaction, changed, environment.now())) } as const;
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
        const current = await notes.get(id);
        const next = change(current);
        if (next && next.id !== id) throw new Error("A note cannot change its ID.");
        if (next) await notes.put(next, current);
        return next;
      }),
    remove: (id, expectedRevision) =>
      transact(async (notes) => {
        const current = await notes.get(id);
        if (current?.revision !== expectedRevision) throw new NotesConflictError();
        await notes.remove(current);
      }),
    addAttachment: (attachment) => transact((notes) => notes.addAttachment(attachment)),
    getAttachment: (id) => transact((notes) => notes.getAttachment(id)),
    collectAttachments: async () => {
      await attempt((notes) => notes.collectAttachments());
    },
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
