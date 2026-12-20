import { fireEvent, render, screen } from "@testing-library/react";
import type { Note, NotesService } from "@modules/notes";
import { ActiveTabProvider } from "@app/providers/active-tab.provider";
import { NotesProvider } from "@app/providers/notes.provider";
import { fakeNotesService } from "../../../../test/fixtures/notes-service";
import NotesFolder from "../collections";

const notes: Note[] = [
  {
    id: "1",
    revision: 2,
    title: "Visible",
    isFavorite: true,
    noteContent: "",
    sortKey: 0,
    createdAt: null,
    updatedAt: null,
    folderId: null,
  },
  {
    id: "2",
    revision: 0,
    title: "Hidden",
    isFavorite: false,
    noteContent: "",
    sortKey: 1,
    createdAt: null,
    updatedAt: null,
    folderId: null,
  },
];
const deleteNote = vi.fn<NotesService["deleteNote"]>();
const snapshot = { state: { notes, folders: [] }, error: null };
const service = fakeNotesService({ getSnapshot: () => snapshot, deleteNote });
vi.mock("@icons/star.svg", () => ({ default: () => <svg data-testid="star" /> }));
vi.mock("@icons/star-filled.svg", () => ({ default: () => <svg data-testid="star-filled" /> }));
vi.mock("../components/note/note-content", () => ({
  default: ({ note, onDeleteNoteHandler }: { note: Note; onDeleteNoteHandler: (id: string) => void }) => (
    <button type="button" onClick={() => onDeleteNoteHandler(note.id)}>
      Delete {note.title}
    </button>
  ),
}));

it("deletes only the selected ID and revision under the favorites filter", () => {
  deleteNote.mockImplementation(() => new Promise(() => {}));
  render(
    <NotesProvider service={service}>
      <ActiveTabProvider>
        <NotesFolder />
      </ActiveTabProvider>
    </NotesProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Favorites" }));

  fireEvent.click(screen.getByRole("button", { name: "Delete Visible" }));

  expect(screen.queryByRole("button", { name: "Delete Hidden" })).not.toBeInTheDocument();
  expect(deleteNote).toHaveBeenCalledExactlyOnceWith("1", 2);
});
