import { createNotesService } from "@modules/notes";
import type { NotesService, SelectedNoteStore } from "@modules/notes";
import { localStorage } from "@utils/storage";
import { createNotesRepository, notesEnvironment } from "./storage/databases";

export type AppServices = { readonly notes: NotesService };

const selectedNote: SelectedNoteStore = {
  get: async () => (await localStorage.get("lastOpenedNote"))?.noteId,
  set: (noteId) => localStorage.set("lastOpenedNote", { noteId }),
};

/**
 * The composition root of a view. It makes each adapter one time and connects the adapters to the services.
 * Only `popup/popup.tsx` calls it. The React tree gets the services through `NotesProvider`.
 */
export function createAppServices(): AppServices {
  return {
    notes: createNotesService({ repository: createNotesRepository(), selectedNote, environment: notesEnvironment }),
  };
}
