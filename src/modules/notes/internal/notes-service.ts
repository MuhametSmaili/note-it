import { attachmentIdOf, attachmentSource, hasNoteContent, noteTitle, readEditorDocument } from "../../rich-text";
import type { JSONContent } from "@tiptap/core";
import { readAttachmentBlob } from "./attachments";
import { byCollectionOrder } from "./codec";
import type {
  EditTarget,
  Note,
  NoteAttachments,
  NoteEditorSession,
  NotesEnvironment,
  NotesService,
  NotesSnapshot,
} from "./model";
import { NotesConflictError } from "./model";
import type { NotesChange, NotesRepository } from "./repository";

/** Keeps the note that the editor opens on this device. `null` means a new, empty note. */
export type SelectedNoteStore = {
  get: () => Promise<string | null | undefined>;
  set: (noteId: string | null) => Promise<void>;
};

/** The dependencies of the service. The composition root gives real adapters. Tests give fakes. */
export type NotesServiceDependencies = {
  readonly repository: NotesRepository;
  readonly selectedNote: SelectedNoteStore;
  readonly environment: NotesEnvironment;
};

// Note rules. Each function takes the current note and returns the next note. The rules do not access storage.

const nextRevision = (revision: number) => {
  const next = revision + 1;
  if (!Number.isSafeInteger(next)) throw new Error("The note revision limit was reached.");
  return next;
};

function readNewNoteContent(content: unknown): JSONContent {
  const document = readEditorDocument(content);
  if (!hasNoteContent(document)) throw new Error("An empty note cannot be saved.");
  return document;
}

function createNote(
  current: Note | undefined,
  draft: { readonly id: string; readonly document: JSONContent },
  environment: NotesEnvironment,
) {
  if (current) throw new Error("Duplicate note ID.");
  const now = environment.now();
  return {
    id: draft.id,
    title: noteTitle(draft.document),
    isFavorite: false,
    noteContent: draft.document,
    revision: 0,
    sortKey: now,
    createdAt: now,
    updatedAt: now,
  } satisfies Note;
}

/**
 * Apply one editor update. The first update with content creates the note. `null` means "store nothing".
 * If another view changed or deleted the note after this editor read it, throw `NotesConflictError`.
 */
function applyEdit(
  current: Note | undefined,
  edit: { readonly id: string; readonly target: EditTarget; readonly content: unknown },
  environment: NotesEnvironment,
): Note | null {
  const document = readEditorDocument(edit.content);
  if (edit.target.noteId === null)
    return hasNoteContent(document) ? createNote(current, { id: edit.id, document }, environment) : null;

  if (current?.revision !== edit.target.revision) throw new NotesConflictError();
  return {
    ...current,
    title: noteTitle(document),
    noteContent: document,
    revision: nextRevision(current.revision),
    updatedAt: environment.now(),
  };
}

function applyFavorite(current: Note | undefined, value: boolean): Note {
  if (typeof value !== "boolean") throw new Error("Invalid favorite value.");
  if (!current) throw new Error("This note no longer exists.");
  return { ...current, isFavorite: value };
}

const recency = (note: Note) => note.updatedAt ?? Number.NEGATIVE_INFINITY;

function chooseNote(notes: readonly Note[], selected: string | null | undefined): Note | undefined {
  if (selected === null) return undefined;
  const remembered = notes.find((note) => note.id === selected);
  if (remembered) return remembered;
  return notes.reduce<Note | undefined>(
    (latest, note) =>
      !latest || recency(note) > recency(latest) || (recency(note) === recency(latest) && note.sortKey > latest.sortKey)
        ? note
        : latest,
    undefined,
  );
}

const freeze = <T>(value: T): T => {
  if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach((child: unknown) => freeze(child));
  }
  return value;
};

// Live list. It holds the notes that the views show.

const errorFrom = (error: unknown) => (error instanceof Error ? error : new Error("Cannot access notes."));

const unreadableError = (ids: readonly string[]) =>
  ids.length === 0 ? null : new Error(`${ids.length} stored note(s) cannot be read. They were kept unchanged.`);

/**
 * Loads run one at a time and read only committed data. `reflect` reloads the notes that this view changed.
 * Thus, the snapshot shows them before the change notice comes.
 */
function createLiveList(repository: NotesRepository) {
  let snapshot: NotesSnapshot = freeze({ state: null, error: null });
  const listeners = new Set<() => void>();
  let unwatch: (() => void) | undefined;
  let loading: Promise<unknown> = Promise.resolve();

  const publish = (next: NotesSnapshot) => {
    snapshot = freeze(next);
    listeners.forEach((listener) => listener());
  };

  const fail = (error: unknown) => publish({ state: snapshot.state, error: errorFrom(error) });

  const serially = <T>(task: () => Promise<T>) => {
    const result = loading.catch(() => undefined).then(task);
    loading = result;
    return result;
  };

  const loadAll = () =>
    serially(async () => {
      const list = await repository.list();
      publish({ state: { notes: list.notes }, error: unreadableError(list.unreadable) });
      return snapshot.state ?? { notes: list.notes };
    });

  const loadNotes = (ids: readonly string[]) =>
    serially(async () => {
      const current = snapshot.state;
      if (!current) return;
      const found = await Promise.all(ids.map((id) => repository.get(id)));
      const byId = new Map<string, Note>(current.notes.map((note) => [note.id, note]));
      ids.forEach((id, index) => {
        const note = found[index];
        if (note) byId.set(id, note);
        else byId.delete(id);
      });
      publish({ state: { notes: [...byId.values()].toSorted(byCollectionOrder) }, error: snapshot.error });
    });

  const refresh = (change: NotesChange) => {
    const loaded = change.kind === "all" || !snapshot.state ? loadAll() : loadNotes(change.ids);
    loaded.catch(fail);
  };

  return {
    load: loadAll,
    getSnapshot: () => snapshot,
    reflect: (ids: readonly string[]) => {
      if (snapshot.state) loadNotes(ids).catch(fail);
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      if (!unwatch) {
        unwatch = repository.watch(refresh);
        refresh({ kind: "all" });
      }
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) {
          unwatch?.();
          unwatch = undefined;
        }
      };
    },
  };
}

// Editor session. It saves the edits in sequence, one write at a time.

type Queued = { readonly request: { content: unknown }; readonly result: Promise<EditTarget> };

/**
 * While one write runs, later updates wait in one slot. Each new update replaces the waiting content.
 * All waiting updates get the result of the latest update.
 */
function createEditSession(
  repository: NotesRepository,
  initial: EditTarget,
  options: { readonly environment: NotesEnvironment; readonly onSaved: (note: Note) => void },
): NoteEditorSession {
  const { environment } = options;
  let target = initial;
  let pending: Promise<unknown> = Promise.resolve();
  let queued: Queued | undefined;

  const write = (request: { content: unknown }) => {
    const id = target.noteId ?? environment.createId();
    return repository.save(id, (current) => {
      if (queued?.request === request) queued = undefined;
      return applyEdit(current, { id, target, content: request.content }, environment);
    });
  };

  return {
    update: async (content) => {
      readEditorDocument(content);
      if (queued) {
        queued.request.content = content;
        return queued.result;
      }

      const request = { content };
      const result = pending
        .catch(() => undefined)
        .then(() => write(request))
        .then((note) => {
          if (note) {
            target = { noteId: note.id, revision: note.revision };
            options.onSaved(note);
          }
          return freeze({ ...target });
        })
        .finally(() => {
          if (queued?.request === request) queued = undefined;
        });

      pending = result;
      queued = { request, result };
      return result;
    },
  };
}

// Attachments.

function createAttachments(repository: NotesRepository, environment: NotesEnvironment): NoteAttachments {
  return {
    add: async (image) => {
      const blob = readAttachmentBlob(image);
      const id = environment.createId();
      await repository.addAttachment({ id, type: blob.type, size: blob.size, createdAt: environment.now(), blob });
      return attachmentSource(id);
    },
    read: async (src) => {
      const id = attachmentIdOf(src);
      return id === undefined ? undefined : (await repository.getAttachment(id))?.blob;
    },
  };
}

// The service that the views use.

const stored = (note: Note | null): Note => {
  if (!note) throw new Error("The note was not saved.");
  return freeze(note);
};

const logSelectionError = (error: unknown) => console.error("Cannot remember the open note:", error);

export function createNotesService(dependencies: NotesServiceDependencies): NotesService {
  const { repository, selectedNote, environment } = dependencies;
  const live = createLiveList(repository);

  return {
    list: live.load,
    getSnapshot: live.getSnapshot,
    subscribe: live.subscribe,

    noteToOpen: async () => {
      const [state, selected] = await Promise.all([live.load(), selectedNote.get()]);
      return chooseNote(state.notes, selected);
    },

    selectNote: (noteId) => selectedNote.set(noteId),

    createNote: async (content) => {
      const document = readNewNoteContent(content);
      const id = environment.createId();
      const note = stored(await repository.save(id, (current) => createNote(current, { id, document }, environment)));
      live.reflect([note.id]);
      return note;
    },

    setFavorite: async (noteId, value) => {
      const note = stored(await repository.save(noteId, (current) => applyFavorite(current, value)));
      live.reflect([noteId]);
      return note;
    },

    deleteNote: async (noteId, expectedRevision) => {
      await repository.remove(noteId, expectedRevision);
      live.reflect([noteId]);
    },

    edit: (initial) =>
      createEditSession(repository, initial, {
        environment,
        onSaved: (note) => {
          live.reflect([note.id]);
          if (initial.noteId === null && note.revision === 0) selectedNote.set(note.id).catch(logSelectionError);
        },
      }),

    attachments: createAttachments(repository, environment),
  };
}
