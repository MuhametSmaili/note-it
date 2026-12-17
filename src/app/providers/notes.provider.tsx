import type { NotesService, NotesSnapshot } from "@modules/notes";
import type { ReactNode } from "react";
import { createContext, useContext, useSyncExternalStore } from "react";

const NotesContext = createContext<NotesService | undefined>(undefined);

type NotesProviderProps = { readonly service: NotesService; readonly children: ReactNode };

/** Gives the notes service to all views below it. Views must not import storage. */
export const NotesProvider = ({ service, children }: NotesProviderProps) => (
  <NotesContext.Provider value={service}>{children}</NotesContext.Provider>
);

export function useNotesService(): NotesService {
  const service = useContext(NotesContext);
  if (!service) throw new Error("useNotesService must be used within NotesProvider.");
  return service;
}

/** The current notes. The value changes when a note changes in any extension view. */
export function useNotes(): NotesSnapshot {
  const service = useNotesService();
  return useSyncExternalStore(service.subscribe, service.getSnapshot, service.getSnapshot);
}
