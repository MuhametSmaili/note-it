import { useNotesService } from "../providers/notes.provider";
import { useTab } from "../providers/active-tab.provider";

const editorTab = 0;

/** Open a note in the editor tab. `null` opens a new, empty note. */
export function useOpenNote() {
  const notes = useNotesService();
  const { dispatch } = useTab();
  return async (noteId: string | null) => {
    await notes.selectNote(noteId);
    dispatch({ type: "TAB_HANDLER", payload: editorTab });
  };
}
