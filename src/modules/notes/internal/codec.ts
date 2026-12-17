import { readNoteContent } from "../../rich-text";
import type { Note } from "./model";

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const readRecord = (value: unknown): Record<string, unknown> => {
  if (!isRecord(value)) throw new Error("Invalid note data.");
  return value;
};

export const readString = (value: unknown): string => {
  if (typeof value !== "string") throw new Error("Invalid text in note data.");
  return value;
};

export const readId = (value: unknown): string => {
  const result = readString(value);
  if (result.length === 0) throw new Error("A note ID is missing.");
  return result;
};

export const readRevision = (value: unknown): number => {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) throw new Error("Invalid note revision.");
  return value;
};

export const readTimestamp = (value: unknown): number | null => {
  if (value === null) return null;
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0 || value > 8.64e15)
    throw new Error("Invalid note timestamp.");
  return value;
};

export const readFavorite = (value: unknown): boolean => {
  if (typeof value !== "boolean") throw new Error("Invalid favorite value.");
  return value;
};

const readSortKey = (value: unknown): number => {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new Error("Invalid note order.");
  return value;
};

export const readDateLabels = (value: Record<string, unknown>) => ({
  ...(value.created === undefined ? {} : { created: readString(value.created) }),
  ...(value.updated === undefined ? {} : { updated: readString(value.updated) }),
});

/** Validate one stored note. The editor schema validates its content. */
export function readNote(value: unknown): Note {
  const note = readRecord(value);
  return {
    id: readId(note.id),
    title: readString(note.title),
    isFavorite: readFavorite(note.isFavorite),
    noteContent: readNoteContent(note.noteContent),
    revision: readRevision(note.revision),
    sortKey: readSortKey(note.sortKey),
    createdAt: readTimestamp(note.createdAt),
    updatedAt: readTimestamp(note.updatedAt),
    ...readDateLabels(note),
  };
}

/** Sort notes in collection order. Notes at the same position are in ID order. */
export const byCollectionOrder = (a: Note, b: Note) => a.sortKey - b.sortKey || a.id.localeCompare(b.id);
