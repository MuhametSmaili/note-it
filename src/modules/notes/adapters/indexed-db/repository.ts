import type { Database, Transaction } from "@modules/database";
import { platform } from "@platform/extension";
import { attachmentIds } from "../../../rich-text";
import type { Attachment } from "../../internal/attachments";
import { collectAttachments, readAttachment, referenceChanges, removeNow } from "../../internal/attachments";
import { byCollectionOrder, byFolderOrder, isRecord, readFolder, readNote } from "../../internal/codec";
import { legacyStorageKeys, readLegacyStorage } from "../../internal/legacy";
import type { Folder, Note, NotesEnvironment } from "../../internal/model";
import { NotesConflictError } from "../../internal/model";
import type { FoldersList, NotesChange, NotesList, NotesRepository } from "../../internal/repository";
import type { NotesDatabase } from "./schema";
import { createImageExtractor, legacyImport, toRow } from "./schema";

const channelName = "note-it:notes";
const stores = ["notes", "folders", "migrations", "attachments", "orphans"] as const;

type NotesTransaction = Transaction<NotesDatabase, (typeof stores)[number], "readwrite">;

export type IndexedDbNotesOptions = {
  readonly environment: NotesEnvironment;
  /** Reads notes in earlier formats. The default reads extension storage. */
  readonly readLegacy?: () => Promise<Record<string, unknown>>;
};

/** What one transaction changed. It becomes the change notice after the commit. */
type Changes = { readonly notes: Set<string>; folders: boolean };

/** The records in one transaction. Each write adds to the change notice. */
type NoteRecords = {
  readonly list: () => Promise<NotesList>;
  readonly listFolders: () => Promise<FoldersList>;
  readonly saveFolder: (change: (folders: readonly Folder[]) => Folder) => Promise<Folder>;
  readonly moveNotes: (ids: readonly string[], folderId: string | null) => Promise<readonly string[]>;
  readonly removeFolder: (id: string) => Promise<void>;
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

/** Read each row with `read`. Keep the IDs of the rows that are not valid. */
function readRows<T>(rows: readonly unknown[], read: (row: unknown) => T) {
  const values: T[] = [];
  const unreadable: string[] = [];
  for (const row of rows) {
    try {
      values.push(read(row));
    } catch {
      unreadable.push(rowId(row));
    }
  }
  return { values, unreadable };
}

/**
 * The records of one transaction. A move changes only `folderId`: the rest of the record, its revision included,
 * stays. A folder delete also moves records that are not valid notes, so nothing points to a deleted folder.
 */
function recordsIn(transaction: NotesTransaction, changes: Changes, now: number): NoteRecords {
  const store = transaction.objectStore("notes");
  const folders = transaction.objectStore("folders");
  const attachments = attachmentsIn(transaction, now);
  const changed = changes.notes;

  const listFolders = async (): Promise<FoldersList> => {
    const { values, unreadable } = readRows(await folders.getAll(), readFolder);
    return { folders: values.toSorted(byFolderOrder), unreadableFolders: unreadable };
  };

  return {
    list: async () => {
      const [rows, folderList] = await Promise.all([store.getAll(), listFolders()]);
      const { values, unreadable } = readRows(rows, readNote);
      return { notes: values.toSorted(byCollectionOrder), unreadable, ...folderList };
    },
    listFolders,
    saveFolder: async (change) => {
      const { folders: current } = await listFolders();
      const next = change(current);
      if (current.includes(next)) return next;
      await folders.put(readFolder(next));
      changes.folders = true;
      return next;
    },
    moveNotes: async (ids, folderId) => {
      if (folderId !== null && (await folders.get(folderId)) === undefined)
        throw new Error("This folder no longer exists.");
      const unique = [...new Set(ids)];
      const rows = await Promise.all(unique.map((id) => store.get(id)));
      const moving = rows.filter(
        (row): row is NonNullable<typeof row> => row !== undefined && readNote(row).folderId !== folderId,
      );
      await Promise.all(moving.map((row) => store.put({ ...row, folderId })));
      const moved = moving.map((row) => row.id);
      moved.forEach((id) => changed.add(id));
      return moved;
    },
    removeFolder: async (id) => {
      const row = await folders.get(id);
      if (row === undefined) return;
      const { parentId } = readFolder(row);
      const [notes, all] = await Promise.all([store.index("byFolder").getAll(id), folders.getAll()]);
      await Promise.all([
        ...notes.map((note) => store.put({ ...note, folderId: parentId })),
        ...all.filter((folder) => folder.parentId === id).map((folder) => folders.put({ ...folder, parentId })),
        folders.delete(id),
      ]);
      notes.forEach((note) => changed.add(rowId(note)));
      changes.folders = true;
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
    return {
      kind: "notes",
      ids: value.ids.filter((id): id is string => typeof id === "string"),
      folders: value.folders === true,
    };
  return undefined;
}

/**
 * Store notes in IndexedDB, one record for each note. Each view writes directly.
 * A revision check in the same transaction rejects an edit to an old version of a note.
 * After each commit, the other views get a change notice on a BroadcastChannel.
 * Images are separate records. Each note write marks the images that the note stops using, in the same transaction.
 * The `byAttachment` index finds the notes that use an image. Thus, cleanup does not read all notes.
 * Folders are separate records. Each note has a `folderId`, and the `byFolder` index finds the notes of a folder.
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
    const changes: Changes = { notes: new Set(), folders: false };
    const outcome = await database.write(stores, async (transaction) => {
      if (!(await transaction.objectStore("migrations").get(legacyImport))) return { ready: false } as const;
      return { ready: true, value: await operation(recordsIn(transaction, changes, environment.now())) } as const;
    });
    if (outcome.ready && (changes.notes.size > 0 || changes.folders))
      broadcast({ kind: "notes", ids: [...changes.notes], folders: changes.folders });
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
    listFolders: () => transact((notes) => notes.listFolders()),
    saveFolder: (change) => transact((notes) => notes.saveFolder(change)),
    moveNotes: (ids, folderId) => transact((notes) => notes.moveNotes(ids, folderId)),
    removeFolder: (id) => transact((notes) => notes.removeFolder(id)),
    get: (id) => transact((notes) => notes.get(id)),
    getMany: (ids) => transact((notes) => Promise.all(ids.map((id) => notes.get(id)))),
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
