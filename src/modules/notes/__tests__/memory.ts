import { attachmentIds } from "../../rich-text";
import { createNotesService, NotesConflictError } from "../index";
import type {
  Attachment,
  Folder,
  Note,
  NotesChange,
  NotesEnvironment,
  NotesRepository,
  SelectedNoteStore,
} from "../index";
import { collectAttachments, referenceChanges, removeNow } from "../internal/attachments";
import { byCollectionOrder, byFolderOrder, isRecord, readFolder, readNote } from "../internal/codec";

export const testNow = 1_800_000_000_000;

const read = (source: Map<string, unknown>, id: string) => {
  const value = source.get(id);
  return value === undefined ? undefined : readNote(structuredClone(value));
};

const readAll = (source: Map<string, unknown>) => {
  const notes: Note[] = [];
  const unreadable: string[] = [];
  source.forEach((value, id) => {
    try {
      notes.push(readNote(structuredClone(value)));
    } catch {
      unreadable.push(id);
    }
  });
  return { notes: notes.toSorted(byCollectionOrder), unreadable };
};

const readFolders = (source: Map<string, unknown>) => {
  const folders: Folder[] = [];
  const unreadableFolders: string[] = [];
  source.forEach((value, id) => {
    try {
      folders.push(readFolder(structuredClone(value)));
    } catch {
      unreadableFolders.push(id);
    }
  });
  return { folders: folders.toSorted(byFolderOrder), unreadableFolders };
};

/**
 * Storage in memory that works like the IndexedDB adapter: it copies values, commits atomically and keeps the order.
 * `connect` creates an independent service, like a different extension view. All views share the selected note.
 * `failNextWrite` rejects the next write after its change runs. The write stores nothing.
 * `pauseNextWrite` stops the next write after its change runs, before the commit.
 * `hold` stops all later storage operations until you call the returned function.
 * `reset` replaces all records, like an external reset, and tells all views.
 * Attachments and their unused marks follow the same rules as the IndexedDB adapter. `advance` moves the clock.
 * Folders and moves follow the same rules too. `initialFolders` are stored folder records.
 */
export function memoryStorage(initial: readonly unknown[] = [], initialFolders: readonly unknown[] = []) {
  let records = new Map<string, unknown>(
    initial.map((value, index) => [isRecord(value) && typeof value.id === "string" ? value.id : `bad-${index}`, value]),
  );
  const watchers = new Set<(change: NotesChange) => void>();
  let queue: Promise<unknown> = Promise.resolve();
  let sequence = 0;
  const failures: Error[] = [];
  const gates: Array<{ entered: () => void; released: Promise<void> }> = [];
  const commits = vi.fn<(ids: readonly string[]) => void>();

  let folderRecords = new Map<string, unknown>(
    initialFolders.map((value, index) => [
      isRecord(value) && typeof value.id === "string" ? value.id : `bad-folder-${index}`,
      value,
    ]),
  );
  let files = new Map<string, Attachment>();
  let orphans = new Map<string, number>();
  let clock = testNow;
  const environment: NotesEnvironment = { createId: () => `new-${++sequence}`, now: () => clock };

  type Draft = {
    readonly records: Map<string, unknown>;
    readonly folders: Map<string, unknown>;
    readonly files: Map<string, Attachment>;
    readonly orphans: Map<string, number>;
    foldersChanged: boolean;
  };

  const collect = (draft: Draft) => {
    if (draft.orphans.size === 0) return;
    const referenced = new Set<string>();
    draft.records.forEach((value) => attachmentIds(value, referenced));
    const { used, expired } = collectAttachments([...draft.orphans], referenced, clock);
    [...used, ...expired].forEach((id) => draft.orphans.delete(id));
    expired.forEach((id) => draft.files.delete(id));
  };

  const serial = <T>(task: () => Promise<T>) => {
    const result = queue.catch(() => undefined).then(task);
    queue = result;
    return result;
  };

  const notify = (change: NotesChange) => queueMicrotask(() => watchers.forEach((listener) => listener(change)));

  const commit = <T>(apply: (next: Map<string, unknown>, changed: Set<string>, draft: Draft) => T) =>
    serial(async () => {
      const next = new Map(records);
      const draft: Draft = {
        records: next,
        folders: new Map(folderRecords),
        files: new Map(files),
        orphans: new Map(orphans),
        foldersChanged: false,
      };
      const changed = new Set<string>();
      const value = apply(next, changed, draft);
      const gate = gates.shift();
      if (gate) {
        gate.entered();
        await gate.released;
      }
      const failure = failures.shift();
      if (failure) throw failure;
      records = next;
      folderRecords = draft.folders;
      files = draft.files;
      orphans = draft.orphans;
      if (changed.size > 0) commits([...changed]);
      if (changed.size > 0 || draft.foldersChanged)
        notify({ kind: "notes", ids: [...changed], folders: draft.foldersChanged });
      return value;
    });

  const repository = (): NotesRepository => ({
    list: () => serial(async () => ({ ...readAll(records), ...readFolders(folderRecords) })),
    listFolders: () => serial(async () => readFolders(folderRecords)),
    saveFolder: (change) =>
      commit((_next, _changed, draft) => {
        const { folders } = readFolders(draft.folders);
        const folder = change(folders);
        if (folders.includes(folder)) return folder;
        draft.folders.set(folder.id, structuredClone(readFolder(folder)));
        draft.foldersChanged = true;
        return folder;
      }),
    moveNotes: (ids, folderId) =>
      commit((next, changed, draft) => {
        if (folderId !== null && !draft.folders.has(folderId)) throw new Error("This folder no longer exists.");
        const moved: string[] = [];
        for (const id of new Set(ids)) {
          const row = next.get(id);
          if (!isRecord(row) || readNote(structuredClone(row)).folderId === folderId) continue;
          next.set(id, { ...row, folderId });
          changed.add(id);
          moved.push(id);
        }
        return moved;
      }),
    removeFolder: (id) =>
      commit((next, changed, draft) => {
        const row = draft.folders.get(id);
        if (row === undefined) return;
        const { parentId } = readFolder(structuredClone(row));
        next.forEach((value, noteId) => {
          if (isRecord(value) && value.folderId === id) {
            next.set(noteId, { ...value, folderId: parentId });
            changed.add(noteId);
          }
        });
        draft.folders.forEach((value, folderId) => {
          if (isRecord(value) && value.parentId === id) draft.folders.set(folderId, { ...value, parentId });
        });
        draft.folders.delete(id);
        draft.foldersChanged = true;
      }),
    get: (id) => serial(async () => read(records, id)),
    getMany: (ids) => serial(async () => ids.map((id) => read(records, id))),
    save: (id, change) =>
      commit((next, changed, draft) => {
        const current = read(next, id);
        const note = change(current);
        if (note) {
          next.set(id, structuredClone(note));
          changed.add(id);
          const { added, removed } = referenceChanges(current, note);
          added.forEach((used) => draft.orphans.delete(used));
          removed.forEach((unused) => draft.orphans.set(unused, clock));
        }
        return note;
      }),
    remove: (id, expectedRevision) =>
      commit((next, changed, draft) => {
        const current = read(next, id);
        if (current?.revision !== expectedRevision) throw new NotesConflictError();
        next.delete(id);
        changed.add(id);
        attachmentIds(current).forEach((unused) => draft.orphans.set(unused, removeNow));
        collect(draft);
      }),
    addAttachment: (attachment) =>
      commit((_next, _changed, draft) => {
        draft.files.set(attachment.id, attachment);
        draft.orphans.set(attachment.id, clock);
      }),
    getAttachment: (id) => serial(async () => files.get(id)),
    collectAttachments: () => commit((_next, _changed, draft) => collect(draft)),
    watch: (listener) => {
      watchers.add(listener);
      return () => watchers.delete(listener);
    },
  });

  let selected: string | null | undefined;
  const selectedNote: SelectedNoteStore = {
    get: async () => selected,
    set: async (noteId) => {
      selected = noteId;
    },
  };

  return {
    environment,
    commits,
    watchers,
    connect: () => createNotesService({ repository: repository(), selectedNote, environment }),
    repository,
    selectedNote,
    failNextWrite: (error: Error) => failures.push(error),
    pauseNextWrite: () => {
      const entered = Promise.withResolvers<void>();
      const released = Promise.withResolvers<void>();
      gates.push({ entered: entered.resolve, released: released.promise });
      return { entered: entered.promise, release: released.resolve };
    },
    hold: () => {
      const released = Promise.withResolvers<void>();
      serial(() => released.promise).catch(() => undefined);
      return released.resolve;
    },
    stored: (id: string) => records.get(id),
    storedFolder: (id: string) => folderRecords.get(id),
    attachments: () => [...files.keys()],
    orphans: () => new Map(orphans),
    advance: (milliseconds: number) => {
      clock += milliseconds;
    },
    put: (value: unknown, id: string) => {
      records.set(id, value);
    },
    reset: (values: readonly Note[] = []) => {
      records = new Map(values.map((note) => [note.id, note]));
      notify({ kind: "all" });
    },
  };
}

export const document = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

export const emptyDocument = { type: "doc", content: [{ type: "paragraph" }] };

export const savedNote = (overrides: Partial<Note> = {}): Note => ({
  id: "note-1",
  title: "Saved",
  isFavorite: false,
  noteContent: document("Saved"),
  revision: 0,
  sortKey: 0,
  createdAt: null,
  updatedAt: null,
  folderId: null,
  ...overrides,
});

export const savedFolder = (overrides: Partial<Folder> = {}): Folder => ({
  id: "folder-1",
  name: "Work",
  parentId: null,
  role: null,
  sortKey: 0,
  createdAt: testNow,
  updatedAt: testNow,
  ...overrides,
});
