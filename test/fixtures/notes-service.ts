import type { NotesService } from "../../src/modules/notes";

const unexpected = (name: string) => () => {
  throw new Error(`NotesService.${name} is not used in this test.`);
};

/** A notes service for view tests. Give the methods that the test uses. All other methods throw an error. */
export function fakeNotesService(methods: Partial<NotesService> = {}): NotesService {
  return {
    list: unexpected("list"),
    getSnapshot: () => ({ state: null, error: null }),
    subscribe: () => () => undefined,
    noteToOpen: unexpected("noteToOpen"),
    selectNote: unexpected("selectNote"),
    createNote: unexpected("createNote"),
    setFavorite: unexpected("setFavorite"),
    deleteNote: unexpected("deleteNote"),
    edit: unexpected("edit"),
    attachments: { add: unexpected("attachments.add"), read: async () => undefined },
    ...methods,
  };
}
