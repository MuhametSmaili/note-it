import { hasNoteContent, noteTitle, readNoteContent } from "../../rich-text";
import type { NoteContent } from "../../rich-text";
import { readDateLabels, readFavorite, readId, readRecord, readRevision, readString, readTimestamp } from "./codec";
import type { Note, NotesEnvironment } from "./model";

/** Storage keys of the version-one collection and its draft checkpoint. */
export const versionOneKeys = { notes: "noteIt.notes", draft: "noteIt.draft" } as const;

/** Keys of all earlier storage formats in extension storage. */
export const legacyStorageKeys = [versionOneKeys.notes, versionOneKeys.draft, "notes", "currentNote"] as const;

type LegacyNote = Omit<Note, "sortKey" | "folderId">;

type LegacyDraft = {
  readonly id: string;
  readonly revision: number;
  readonly noteId: string | null;
  readonly baseRevision: number | null;
  readonly noteContent: NoteContent;
};

const readLegacyNote = (value: unknown): LegacyNote => {
  const note = readRecord(value);
  return {
    id: readId(note.id),
    revision: readRevision(note.revision),
    title: readString(note.title),
    isFavorite: readFavorite(note.isFavorite),
    noteContent: readNoteContent(note.noteContent),
    createdAt: readTimestamp(note.createdAt),
    updatedAt: readTimestamp(note.updatedAt),
    ...readDateLabels(note),
  };
};

const readDraft = (value: unknown): LegacyDraft => {
  const draft = readRecord(value);
  if ((draft.noteId === null) !== (draft.baseRevision === null)) throw new Error("Invalid draft reference.");
  return {
    id: readId(draft.id),
    revision: readRevision(draft.revision),
    noteId: draft.noteId === null ? null : readId(draft.noteId),
    baseRevision: draft.baseRevision === null ? null : readRevision(draft.baseRevision),
    noteContent: readNoteContent(draft.noteContent),
  };
};

function readEnvelope(value: unknown) {
  const stored = readRecord(value);
  if (stored.schemaVersion !== 1) throw new Error("This note data version is not supported. Stored data was kept.");
  if (!Array.isArray(stored.notes)) throw new Error("Invalid notes collection.");
  const notes = stored.notes.map(readLegacyNote);
  if (new Set(notes.map((note) => note.id)).size !== notes.length) throw new Error("Duplicate note IDs.");
  const draft = readDraft(stored.draft);
  if (draft.noteId !== null && !notes.some((note) => note.id === draft.noteId))
    throw new Error("The draft refers to a missing note.");
  return { revision: readRevision(stored.revision), notes, draft };
}

function readCheckpoint(value: unknown, envelope: ReturnType<typeof readEnvelope>): LegacyDraft {
  const stored = readRecord(value);
  if (stored.schemaVersion !== 1) throw new Error("This draft data version is not supported. Stored data was kept.");
  const revision = readRevision(stored.revision);
  const draft = readDraft(stored.draft);
  if (revision < envelope.revision) throw new Error("The draft checkpoint is out of date.");
  if (stored.collectionRevision !== undefined && readRevision(stored.collectionRevision) !== envelope.revision)
    throw new Error("The collection checkpoint is out of date.");
  if (draft.noteId !== null && !envelope.notes.some((note) => note.id === draft.noteId))
    throw new Error("The draft refers to a missing note.");
  return draft;
}

const isEmptyContent = (content: NoteContent) =>
  typeof content === "string"
    ? !/<img\b/i.test(content) && content.replaceAll(/<[^>]*>/g, "").trim() === ""
    : !hasNoteContent(content);

/** Return unsaved draft text as a separate note. If the draft is empty or the same as its note, return nothing. */
function recoverDraft(notes: readonly LegacyNote[], draft: LegacyDraft, environment: NotesEnvironment) {
  if (isEmptyContent(draft.noteContent)) return undefined;
  const original = notes.find((note) => note.id === draft.noteId);
  if (original && JSON.stringify(original.noteContent) === JSON.stringify(draft.noteContent)) return undefined;

  const now = environment.now();
  const content = draft.noteContent;
  const title = typeof content === "string" ? (original?.title ?? "Unsaved note") : noteTitle(content);
  const id = notes.some((note) => note.id === draft.id) ? environment.createId() : draft.id;
  const recovered: Note = {
    id,
    title,
    isFavorite: false,
    noteContent: content,
    revision: 0,
    sortKey: now,
    createdAt: now,
    updatedAt: now,
    folderId: null,
  };
  return recovered;
}

function toNotes(notes: readonly LegacyNote[], draft: LegacyDraft | undefined, environment: NotesEnvironment) {
  const ordered: Note[] = notes.map((note, index) => ({ ...note, sortKey: index, folderId: null }));
  const recovered = draft ? recoverDraft(notes, draft, environment) : undefined;
  return recovered ? [...ordered, recovered] : ordered;
}

/**
 * Convert the version-one collection and its newer draft checkpoint.
 * If the data is not valid, throw and change nothing.
 */
export function readVersionOne(
  values: { readonly notes: unknown; readonly draft?: unknown },
  environment: NotesEnvironment,
): Note[] {
  const envelope = readEnvelope(values.notes);
  const draft = values.draft === undefined ? envelope.draft : readCheckpoint(values.draft, envelope);
  return toNotes(envelope.notes, draft, environment);
}

const legacyId = (value: unknown, createId: () => string): string => {
  if (value === undefined || value === null) return createId();
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0)
    throw new Error("Invalid legacy note ID.");
  return String(value);
};

function readOriginalFormat(stored: Record<string, unknown>, environment: NotesEnvironment): Note[] {
  const values = stored.notes ?? [];
  if (!Array.isArray(values)) throw new Error("Invalid legacy notes collection. Stored data was kept.");
  const notes = values.map((value: unknown): LegacyNote => {
    const note = readRecord(value);
    return {
      id: legacyId(note.id, environment.createId),
      revision: 0,
      title: readString(note.title),
      isFavorite: readFavorite(note.isFavorite),
      noteContent: readNoteContent(note.noteContent),
      createdAt: null,
      updatedAt: null,
      ...readDateLabels(note),
    };
  });
  if (new Set(notes.map((note) => note.id)).size !== notes.length) throw new Error("Duplicate note IDs.");

  if (stored.currentNote === undefined || stored.currentNote === null) return toNotes(notes, undefined, environment);
  const current = readRecord(stored.currentNote);
  const currentId = current.id === undefined || current.id === null ? null : legacyId(current.id, environment.createId);
  const saved = notes.find((note) => note.id === currentId);
  const draft: LegacyDraft = {
    id: environment.createId(),
    revision: 0,
    noteId: saved?.id ?? null,
    baseRevision: saved?.revision ?? null,
    noteContent: readNoteContent(current.noteContent),
  };
  return toNotes(notes, draft, environment);
}

/** Convert notes from extension storage, in all earlier formats. If the data is not valid, throw and change nothing. */
export function readLegacyStorage(stored: Record<string, unknown>, environment: NotesEnvironment): Note[] {
  if (Object.hasOwn(stored, versionOneKeys.notes))
    return readVersionOne(
      {
        notes: stored[versionOneKeys.notes],
        ...(Object.hasOwn(stored, versionOneKeys.draft) ? { draft: stored[versionOneKeys.draft] } : {}),
      },
      environment,
    );
  if (Object.hasOwn(stored, versionOneKeys.draft))
    throw new Error("The notes checkpoint is missing. Stored draft was kept.");
  return readOriginalFormat(stored, environment);
}
