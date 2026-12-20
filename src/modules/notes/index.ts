export { createNotesService } from "./internal/notes-service";
export type { NotesServiceDependencies, SelectedNoteStore } from "./internal/notes-service";
export { NotesConflictError } from "./internal/model";
export { folderNameLimit, notesByFolder } from "./internal/folders";
export type {
  EditTarget,
  Folder,
  FolderRole,
  Note,
  NoteAttachments,
  NoteFolders,
  NoteEditorSession,
  NotesEnvironment,
  NotesService,
  NotesSnapshot,
  NotesState,
} from "./internal/model";
export type { FoldersList, NotesChange, NotesList, NotesRepository } from "./internal/repository";
export type { Attachment } from "./internal/attachments";
export { attachmentGracePeriod } from "./internal/attachments";
