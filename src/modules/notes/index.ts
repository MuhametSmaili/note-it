export { createNotesService } from "./internal/notes-service";
export type { NotesServiceDependencies, SelectedNoteStore } from "./internal/notes-service";
export { NotesConflictError } from "./internal/model";
export type {
  EditTarget,
  Note,
  NoteEditorSession,
  NotesEnvironment,
  NotesService,
  NotesSnapshot,
  NotesState,
} from "./internal/model";
export type { NotesChange, NotesList, NotesRepository } from "./internal/repository";
