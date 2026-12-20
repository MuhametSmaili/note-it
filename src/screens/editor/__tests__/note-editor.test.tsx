import { act, fireEvent, render as renderView, screen, waitFor } from "@testing-library/react";
import type { Editor } from "@tiptap/react";
import type { EditTarget, Note, NoteEditorSession, NotesService } from "@modules/notes";
import { NotesProvider } from "@app/providers/notes.provider";
import type { ReactNode } from "react";
import { StrictMode } from "react";
import { fakeNotesService } from "../../../../test/fixtures/notes-service";
import NoteEditor from "../note-editor";

const note = (overrides: Partial<Note> = {}): Note => ({
  id: "note-1",
  title: "Saved content",
  isFavorite: false,
  noteContent: "<p>Saved content</p>",
  revision: 3,
  sortKey: 0,
  createdAt: null,
  updatedAt: 10,
  folderId: null,
  ...overrides,
});

const storage = {
  opened: undefined as Note | undefined,
  readError: null as Error | null,
  edit: vi.fn<(target: EditTarget) => void>(),
  update: vi.fn<NoteEditorSession["update"]>(),
  createNote: vi.fn<NotesService["createNote"]>(),
  deleteNote: vi.fn<NotesService["deleteNote"]>(),
  selectNote: vi.fn<NotesService["selectNote"]>(),
};

const fakeNotes = fakeNotesService({
  noteToOpen: async () => {
    if (storage.readError) throw storage.readError;
    return storage.opened;
  },
  edit: (target: EditTarget) => {
    storage.edit(target);
    return { update: storage.update };
  },
  createNote: (content) => storage.createNote(content),
  deleteNote: (id, revision) => storage.deleteNote(id, revision),
  selectNote: (id) => storage.selectNote(id),
});

const render = (ui: ReactNode) => renderView(<NotesProvider service={fakeNotes}>{ui}</NotesProvider>);

vi.mock("@app/providers/active-tab.provider", () => ({
  useTab: () => ({ dispatch: vi.fn<() => void>(), state: { activeTab: 0, focusMode: false } }),
}));
vi.mock("@hooks/use-editor-appearance.hook", () => ({ useEditorStyle: () => ({}) }));
vi.mock("../components/typewriter-mode/use-typewriter-mode.hook", () => ({
  useTypewriterMode: () => ({ on: false, toggle: vi.fn<() => void>() }),
}));
vi.mock("../components/menu-bar/menu-bar", () => ({
  MenuBar: ({ editor, onDelete, canDelete }: { editor: Editor; onDelete: () => void; canDelete: boolean }) => (
    <>
      <button type="button" onClick={() => editor.commands.insertContent("<p>Added content</p>")}>
        Insert content
      </button>
      <button type="button" onClick={onDelete} disabled={!canDelete}>
        Delete note
      </button>
    </>
  ),
}));

beforeEach(() => {
  vi.clearAllMocks();
  storage.opened = note();
  storage.readError = null;
  storage.update.mockResolvedValue({ noteId: "note-1", revision: 4 });
  storage.selectNote.mockResolvedValue();
});

const insertContent = () => fireEvent.click(screen.getByRole("button", { name: "Insert content" }));

const confirmDelete = async () => {
  fireEvent.click(await screen.findByRole("button", { name: "Delete note" }));
  fireEvent.click(screen.getByRole("button", { name: "Yes" }));
};

describe("opening", () => {
  it("opens the chosen note under StrictMode without writing during render", async () => {
    render(
      <StrictMode>
        <NoteEditor />
      </StrictMode>,
    );

    expect(await screen.findByText("Saved content")).toBeVisible();
    expect(storage.edit).toHaveBeenCalledWith({ noteId: "note-1", revision: 3 });
    expect(storage.update).not.toHaveBeenCalled();
    expect(storage.selectNote).not.toHaveBeenCalled();
  });

  it("opens an empty editor for a new note when asked", async () => {
    storage.opened = undefined;

    render(<NoteEditor />);

    expect(await screen.findByRole("button", { name: "Delete note" })).toBeDisabled();
    expect(screen.queryByText("Saved content")).not.toBeInTheDocument();
    expect(storage.edit).toHaveBeenCalledWith({ noteId: null, revision: 0 });
  });

  it("shows loading errors without mounting an editable document", async () => {
    storage.readError = new Error("This note data version is not supported.");

    render(<NoteEditor />);

    expect(await screen.findByRole("alert")).toHaveTextContent("version is not supported");
    expect(document.querySelector("[contenteditable]")).toBeNull();
  });
});

describe("autosave", () => {
  it("saves each change without pending or success messages", async () => {
    const pending = Promise.withResolvers<EditTarget>();
    storage.update.mockReturnValueOnce(pending.promise);
    render(<NoteEditor />);
    await screen.findByText("Saved content");

    insertContent();
    const pendingStatus = screen.queryByRole("status");
    await act(async () => pending.resolve({ noteId: "note-1", revision: 4 }));

    expect(storage.update).toHaveBeenCalledOnce();
    expect(JSON.stringify(storage.update.mock.calls[0]?.[0])).toContain("Added content");
    expect(pendingStatus).toBeNull();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("can delete a new note once the first edit creates it", async () => {
    storage.opened = undefined;
    storage.update.mockResolvedValue({ noteId: "created", revision: 0 });
    render(<NoteEditor />);
    await screen.findByRole("button", { name: "Delete note" });

    insertContent();

    await waitFor(() => expect(screen.getByRole("button", { name: "Delete note" })).toBeEnabled());
  });

  it("keeps legacy HTML formatting, links and embedded images in the first saved document", async () => {
    const html =
      '<p><strong>Legacy bold</strong><a href="https://example.com/">source</a></p><img src="data:image/png;base64,AA==" alt="Legacy image">';
    storage.opened = note({ noteContent: html });
    render(<NoteEditor />);
    await screen.findByRole("img", { name: "Legacy image" });

    insertContent();

    await waitFor(() => expect(storage.update).toHaveBeenCalledOnce());
    const saved = JSON.stringify(storage.update.mock.calls[0]?.[0]);
    expect(saved).toContain('"bold"');
    expect(saved).toContain("https://example.com/");
    expect(saved).toContain("data:image/png;base64,AA==");
  });

  it("shows the error with a retry and a recovery copy when saving fails", async () => {
    storage.update.mockRejectedValueOnce(new Error("This note changed in another view."));
    render(<NoteEditor />);
    await screen.findByText("Saved content");

    insertContent();

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("changed in another view");
    expect(screen.getByRole("button", { name: "Retry save" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Save a copy" })).toBeVisible();
  });

  it("saves a recovery copy of the current text after a failed save", async () => {
    storage.update.mockRejectedValueOnce(new Error("This note changed in another view."));
    storage.createNote.mockResolvedValue(note({ id: "copy" }));
    render(<NoteEditor />);
    await screen.findByText("Saved content");
    insertContent();
    await screen.findByRole("alert");

    fireEvent.click(screen.getByRole("button", { name: "Save a copy" }));

    expect(await screen.findByText("Saved a copy to Collections")).toBeVisible();
    expect(JSON.stringify(storage.createNote.mock.calls[0]?.[0])).toContain("Added content");
  });

  it("ignores an older failure while the latest edit is pending and after it succeeds", async () => {
    const older = Promise.withResolvers<EditTarget>();
    const newer = Promise.withResolvers<EditTarget>();
    storage.update.mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise);
    render(<NoteEditor />);
    await screen.findByText("Saved content");

    insertContent();
    insertContent();
    await act(async () => older.reject(new Error("Old failure")));
    const pendingError = screen.queryByRole("alert")?.textContent;
    await act(async () => newer.resolve({ noteId: "note-1", revision: 5 }));

    expect(pendingError).toBeUndefined();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("keeps the latest failure visible when an older operation succeeds late", async () => {
    const older = Promise.withResolvers<EditTarget>();
    storage.update.mockReturnValueOnce(older.promise).mockRejectedValueOnce(new Error("Latest failure"));
    render(<NoteEditor />);
    await screen.findByText("Saved content");

    insertContent();
    insertContent();
    await screen.findByRole("alert");
    await act(async () => older.resolve({ noteId: "note-1", revision: 4 }));

    expect(screen.getByRole("alert")).toHaveTextContent("Latest failure");
  });
});

describe("deletion", () => {
  it("deletes the open note at its latest revision, then opens an empty editor", async () => {
    storage.deleteNote.mockResolvedValue();
    render(<NoteEditor />);
    await screen.findByText("Saved content");

    await confirmDelete();

    await waitFor(() => expect(screen.queryByText("Saved content")).not.toBeInTheDocument());
    expect(storage.deleteNote).toHaveBeenCalledExactlyOnceWith("note-1", 4);
    expect(storage.selectNote).toHaveBeenCalledWith(null);
    expect(storage.update.mock.invocationCallOrder[0]).toBeLessThan(
      storage.deleteNote.mock.invocationCallOrder[0] ?? 0,
    );
    expect(screen.getByRole("button", { name: "Delete note" })).toBeDisabled();
    await waitFor(() => expect(document.querySelector("[contenteditable]")).toHaveFocus());
  });

  it("clears a new note that was never stored without deleting anything", async () => {
    storage.opened = undefined;
    storage.update.mockResolvedValue({ noteId: null, revision: 0 });
    render(<NoteEditor />);
    await screen.findByRole("button", { name: "Delete note" });
    insertContent();
    storage.update.mockResolvedValue({ noteId: null, revision: 0 });

    await confirmDelete();

    await waitFor(() => expect(screen.queryByText("Added content")).not.toBeInTheDocument());
    expect(storage.deleteNote).not.toHaveBeenCalled();
  });

  it("keeps the note when deletion is declined", async () => {
    render(<NoteEditor />);

    fireEvent.click(await screen.findByRole("button", { name: "Delete note" }));
    fireEvent.click(screen.getByRole("button", { name: "No" }));

    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(screen.getByText("Saved content")).toBeVisible();
    expect(storage.deleteNote).not.toHaveBeenCalled();
  });

  it("keeps the content editable and shows the error when deletion fails", async () => {
    storage.deleteNote.mockRejectedValueOnce(new Error("This note changed in another view."));
    render(<NoteEditor />);
    await screen.findByText("Saved content");

    await confirmDelete();

    expect(await screen.findByRole("alert")).toHaveTextContent("changed in another view");
    expect(screen.getByText("Saved content")).toBeVisible();
    expect(document.querySelector("[contenteditable]")).toHaveAttribute("contenteditable", "true");
  });
});
