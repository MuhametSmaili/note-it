import type { Folder, FolderRole, NotesState } from "./model";

// Folder rules. Each function takes the stored folders and returns the folder to store. The rules do not access
// storage. A rule returns a folder from `folders` unchanged when there is nothing to store.

export const folderNameLimit = 40;

/** The name that a folder with a role gets when the code creates it. */
export const roleFolderNames: Readonly<Record<FolderRole, string>> = { sessions: "Sessions" };

/** Trim a folder name and check its length. */
export function readFolderName(value: unknown): string {
  if (typeof value !== "string") throw new Error("Invalid folder name.");
  const name = value.trim();
  if (name.length === 0) throw new Error("A folder needs a name.");
  if (name.length > folderNameLimit) throw new Error(`A folder name can have ${folderNameLimit} characters at most.`);
  return name;
}

const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

const sibling = (folders: readonly Folder[], parentId: string | null, name: string) =>
  folders.find((folder) => folder.parentId === parentId && sameName(folder.name, name));

type NewFolder = { readonly id: string; readonly name: string; readonly now: number };

const newFolder = ({ id, name, now }: NewFolder, role: FolderRole | null = null): Folder => ({
  id,
  name,
  parentId: null,
  role,
  sortKey: now,
  createdAt: now,
  updatedAt: now,
});

/** A new top-level folder, or the top-level folder that already has this name. */
export function createFolder(folders: readonly Folder[], request: NewFolder): Folder {
  if (folders.some((folder) => folder.id === request.id)) throw new Error("Duplicate folder ID.");
  return sibling(folders, null, request.name) ?? newFolder(request);
}

export function renameFolder(
  folders: readonly Folder[],
  request: { readonly id: string; readonly name: string; readonly now: number },
): Folder {
  const current = folders.find((folder) => folder.id === request.id);
  if (!current) throw new Error("This folder no longer exists.");
  if (current.name === request.name) return current;
  const taken = sibling(folders, current.parentId, request.name);
  if (taken && taken.id !== current.id) throw new Error(`There is already a folder named “${taken.name}”.`);
  return { ...current, name: request.name, updatedAt: request.now };
}

/**
 * The folder that has `role`. If no folder has it, a top-level folder with the default name gets it, so the user
 * does not get two folders with the same name. Otherwise a new folder is created.
 */
export function folderForRole(
  folders: readonly Folder[],
  role: FolderRole,
  request: { readonly id: string; readonly now: number },
): Folder {
  const existing = folders.find((folder) => folder.role === role);
  if (existing) return existing;
  const name = roleFolderNames[role];
  const named = sibling(folders, null, name);
  if (named) return { ...named, role, updatedAt: request.now };
  return newFolder({ ...request, name }, role);
}

const grouped = new WeakMap<NotesState, ReadonlyMap<string | null, readonly string[]>>();

/**
 * The IDs of the notes in each folder, in collection order. The key `null` holds the notes in no folder, and also
 * notes whose folder does not exist. The result is computed once for each state, so all views share it.
 */
export function notesByFolder(state: NotesState): ReadonlyMap<string | null, readonly string[]> {
  const cached = grouped.get(state);
  if (cached) return cached;
  const known = new Set(state.folders.map((folder) => folder.id));
  const result = new Map<string | null, string[]>();
  for (const note of state.notes) {
    const key = note.folderId !== null && known.has(note.folderId) ? note.folderId : null;
    const ids = result.get(key);
    if (ids) ids.push(note.id);
    else result.set(key, [note.id]);
  }
  grouped.set(state, result);
  return result;
}
