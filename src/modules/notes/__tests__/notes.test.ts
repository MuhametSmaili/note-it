import { createNotesService, NotesConflictError } from "../index";
import type { NoteEditorSession, NotesService } from "../index";
import { document, emptyDocument, memoryStorage, savedNote, testNow } from "./memory";

const newTarget = { noteId: null, revision: 0 };

it("reads notes in collection order", async () => {
  const storage = memoryStorage([
    savedNote({ id: "b", title: "Second", sortKey: 2 }),
    savedNote({ id: "a", title: "First", sortKey: 1 }),
  ]);

  const state = await storage.connect().list();

  expect(state.notes.map((note) => note.title)).toEqual(["First", "Second"]);
  expect(Object.isFrozen(state.notes[0])).toBe(true);
});

it("does not create a note until the first non-empty edit", async () => {
  const storage = memoryStorage();
  const notes = storage.connect();

  const target = await notes.edit(newTarget).update(emptyDocument);

  expect(target).toEqual(newTarget);
  expect((await notes.list()).notes).toEqual([]);
  expect(storage.commits).not.toHaveBeenCalled();
});

it("creates the note on the first edit and keeps updating the same note", async () => {
  const storage = memoryStorage();
  const notes = storage.connect();
  const session = notes.edit(newTarget);

  const created = await session.update(document("Groceries"));
  const updated = await session.update(document("Groceries for Friday"));

  expect(created).toEqual({ noteId: "new-1", revision: 0 });
  expect(updated).toEqual({ noteId: "new-1", revision: 1 });
  expect((await notes.list()).notes).toEqual([
    {
      id: "new-1",
      title: "Groceries for Friday",
      isFavorite: false,
      noteContent: document("Groceries for Friday"),
      revision: 1,
      sortKey: testNow,
      createdAt: testNow,
      updatedAt: testNow,
      folderId: null,
    },
  ]);
});

it("derives the title from the first line of text, or names an image-only note", async () => {
  const notes = memoryStorage().connect();
  const twoLines = {
    type: "doc",
    content: [{ type: "paragraph" }, ...document("  First line  ").content, ...document("Second").content],
  };
  const image = { type: "doc", content: [{ type: "image", attrs: { src: "data:image/png;base64,AA==" } }] };

  await notes.edit(newTarget).update(twoLines);
  await notes.createNote(image);

  expect((await notes.list()).notes.map((note) => note.title)).toEqual(["First line", "Image note"]);
});

it("edits an existing note in place", async () => {
  const storage = memoryStorage([savedNote({ isFavorite: true, createdAt: 1 })]);
  const notes = storage.connect();

  const target = await notes.edit({ noteId: "note-1", revision: 0 }).update(document("Changed"));

  expect(target).toEqual({ noteId: "note-1", revision: 1 });
  expect((await notes.list()).notes).toEqual([
    savedNote({
      title: "Changed",
      noteContent: document("Changed"),
      isFavorite: true,
      revision: 1,
      createdAt: 1,
      updatedAt: testNow,
    }),
  ]);
  expect(storage.commits).toHaveBeenCalledExactlyOnceWith(["note-1"]);
});

it("orders rapid edits and keeps only the latest content", async () => {
  const notes = memoryStorage().connect();
  const session = notes.edit(newTarget);

  await Promise.all([
    session.update(document("First")),
    session.update(document("Second")),
    session.update(document("Third")),
  ]);

  const state = await notes.list();
  expect(state.notes).toHaveLength(1);
  expect(state.notes[0]?.noteContent).toEqual(document("Third"));
});

it("coalesces waiting updates and acknowledges only the latest durable document", async () => {
  const storage = memoryStorage([savedNote()]);
  const notes = storage.connect();
  const session = notes.edit({ noteId: "note-1", revision: 0 });
  const release = storage.hold();
  const acknowledged = vi.fn<() => void>();

  const first = session.update(document("First")).then(acknowledged);
  const last = session.update(document("Last")).then(acknowledged);
  await Promise.resolve();
  const acknowledgedWhileHeld = acknowledged.mock.calls.length;
  release();
  await Promise.all([first, last]);

  expect(acknowledgedWhileHeld).toBe(0);
  expect(acknowledged).toHaveBeenCalledTimes(2);
  expect(storage.commits).toHaveBeenCalledOnce();
  expect((await notes.list()).notes[0]).toMatchObject({ revision: 1, noteContent: document("Last") });
});

it("keeps one latest pending update behind an active write", async () => {
  const storage = memoryStorage([savedNote()]);
  const notes = storage.connect();
  const session = notes.edit({ noteId: "note-1", revision: 0 });
  const gate = storage.pauseNextWrite();
  const first = session.update(document("In flight"));
  await gate.entered;

  const second = session.update(document("Superseded"));
  const third = session.update(document("Latest"));
  gate.release();
  const results = await Promise.all([first, second, third]);

  expect(results).toEqual([
    { noteId: "note-1", revision: 1 },
    { noteId: "note-1", revision: 2 },
    { noteId: "note-1", revision: 2 },
  ]);
  expect(storage.commits).toHaveBeenCalledTimes(2);
  expect((await notes.list()).notes[0]?.noteContent).toEqual(document("Latest"));
});

it("rejects every coalesced acknowledgement when the write fails", async () => {
  const storage = memoryStorage([savedNote()]);
  const notes = storage.connect();
  const session = notes.edit({ noteId: "note-1", revision: 0 });
  storage.failNextWrite(new Error("Storage unavailable"));

  const results = await Promise.allSettled([session.update(document("First")), session.update(document("Latest"))]);

  expect(results).toEqual([
    { status: "rejected", reason: new Error("Storage unavailable") },
    { status: "rejected", reason: new Error("Storage unavailable") },
  ]);
  expect((await notes.list()).notes[0]).toEqual(savedNote());
});

it("saves a retry after a failed write", async () => {
  const storage = memoryStorage([savedNote()]);
  const notes = storage.connect();
  const session = notes.edit({ noteId: "note-1", revision: 0 });
  storage.failNextWrite(new Error("Storage unavailable"));
  await session.update(document("First")).catch(() => undefined);

  await session.update(document("Retry"));

  expect((await notes.list()).notes[0]).toMatchObject({ revision: 1, noteContent: document("Retry") });
});

it("persists the latest queued edit after an active write fails", async () => {
  const storage = memoryStorage([savedNote()]);
  const notes = storage.connect();
  const session = notes.edit({ noteId: "note-1", revision: 0 });
  storage.failNextWrite(new Error("First write failed"));
  const gate = storage.pauseNextWrite();
  const first = session.update(document("In flight"));
  await gate.entered;

  const latest = session.update(document("Latest"));
  gate.release();
  const results = await Promise.allSettled([first, latest]);

  expect(results.map((result) => result.status)).toEqual(["rejected", "fulfilled"]);
  expect((await notes.list()).notes[0]).toMatchObject({ revision: 1, noteContent: document("Latest") });
});

describe("conflicts", () => {
  let first: NotesService;
  let second: NotesService;
  let a: NoteEditorSession;
  let b: NoteEditorSession;

  beforeEach(() => {
    const storage = memoryStorage([savedNote()]);
    first = storage.connect();
    second = storage.connect();
    a = first.edit({ noteId: "note-1", revision: 0 });
    b = second.edit({ noteId: "note-1", revision: 0 });
  });

  it("rejects a stale edit from another view", async () => {
    await a.update(document("Saved in A"));

    const result = b.update(document("Local B"));

    await expect(result).rejects.toBeInstanceOf(NotesConflictError);
    expect((await first.list()).notes[0]?.noteContent).toEqual(document("Saved in A"));
  });

  it("saves a recovery copy next to the note that changed in another view", async () => {
    await a.update(document("Saved in A"));
    await b.update(document("Local B")).catch(() => undefined);

    await second.createNote(document("Local B"));

    const state = await first.list();
    expect(state.notes.map((note) => note.noteContent)).toEqual([document("Saved in A"), document("Local B")]);
  });

  it("rejects an edit to a note deleted in another view", async () => {
    await second.deleteNote("note-1", 0);

    const result = a.update(document("Too late"));

    await expect(result).rejects.toBeInstanceOf(NotesConflictError);
    expect((await first.list()).notes).toEqual([]);
  });
});

it("changes favorites without changing the content revision and merges them with edits", async () => {
  const storage = memoryStorage([savedNote()]);
  const first = storage.connect();
  const second = storage.connect();

  await Promise.all([
    second.setFavorite("note-1", true),
    first.edit({ noteId: "note-1", revision: 0 }).update(document("Edited")),
  ]);

  expect((await first.list()).notes[0]).toMatchObject({
    isFavorite: true,
    noteContent: document("Edited"),
    revision: 1,
  });
});

it("rejects a favorite change for a missing note", async () => {
  const notes = memoryStorage().connect();

  const result = notes.setFavorite("missing", true);

  await expect(result).rejects.toThrow("no longer exists");
});

it("rejects a delete at an outdated revision", async () => {
  const notes = memoryStorage([savedNote({ revision: 3 })]).connect();

  const result = notes.deleteNote("note-1", 2);

  await expect(result).rejects.toBeInstanceOf(NotesConflictError);
  expect((await notes.list()).notes).toHaveLength(1);
});

it("deletes only the requested note", async () => {
  const notes = memoryStorage([savedNote(), savedNote({ id: "note-2", sortKey: 1 })]).connect();

  await notes.deleteNote("note-1", 0);

  expect((await notes.list()).notes.map((note) => note.id)).toEqual(["note-2"]);
});

it("creates an independent note after the existing ones", async () => {
  const notes = memoryStorage([savedNote({ sortKey: 5 })]).connect();

  const created = await notes.createNote(document("Copy"));

  expect(created).toMatchObject({ id: "new-1", title: "Copy", revision: 0, sortKey: testNow });
  expect((await notes.list()).notes.map((note) => note.id)).toEqual(["note-1", "new-1"]);
});

it.each([
  ["empty content", emptyDocument, "empty note"],
  ["whitespace", document("   "), "empty note"],
  ["legacy HTML", "<p>Not JSON</p>", "editor document"],
  ["invalid attributes", { type: "doc", content: [{ type: "paragraph", attrs: { bad: {} } }] }, "invalid document"],
])("rejects %s for a new note without writing", async (_name, content, message) => {
  const storage = memoryStorage();

  const result = storage.connect().createNote(content);

  await expect(result).rejects.toThrow(message);
  expect(storage.commits).not.toHaveBeenCalled();
});

it("rejects invalid editor content before it reaches storage", async () => {
  const storage = memoryStorage([savedNote()]);
  const session = storage.connect().edit({ noteId: "note-1", revision: 0 });

  const result = session.update("<p>Not JSON</p>");

  await expect(result).rejects.toThrow("editor document");
  expect(storage.commits).not.toHaveBeenCalled();
});

describe("snapshots", () => {
  it("publishes only committed notes to other views", async () => {
    const storage = memoryStorage();
    const writer = storage.connect();
    const observer = storage.connect();
    const changed = vi.fn<() => void>();
    onTestFinished(observer.subscribe(changed));
    await vi.waitFor(() => expect(observer.getSnapshot().state).toEqual({ notes: [], folders: [] }));
    storage.failNextWrite(new Error("Rejected"));

    await writer.createNote(document("Lost")).catch(() => undefined);
    await writer.createNote(document("Durable"));

    await vi.waitFor(() => expect(observer.getSnapshot().state?.notes.map((note) => note.title)).toEqual(["Durable"]));
    expect(changed).toHaveBeenCalled();
  });

  it("stops watching storage when the last listener unsubscribes", async () => {
    const storage = memoryStorage();
    const notes = storage.connect();
    const unsubscribe = notes.subscribe(() => undefined);
    await vi.waitFor(() => expect(notes.getSnapshot().state).not.toBeNull());

    unsubscribe();

    expect(storage.watchers.size).toBe(0);
  });

  it("shows a local change in the snapshot of the view that made it", async () => {
    const notes = memoryStorage([savedNote()]).connect();
    await notes.list();

    await notes.setFavorite("note-1", true);

    await vi.waitFor(() => expect(notes.getSnapshot().state?.notes[0]?.isFavorite).toBe(true));
  });

  it("removes a note deleted in another view", async () => {
    const storage = memoryStorage([savedNote(), savedNote({ id: "note-2", sortKey: 1 })]);
    const observer = storage.connect();
    onTestFinished(observer.subscribe(() => undefined));
    await vi.waitFor(() => expect(observer.getSnapshot().state?.notes).toHaveLength(2));

    await storage.connect().deleteNote("note-1", 0);

    await vi.waitFor(() => expect(observer.getSnapshot().state?.notes.map((note) => note.id)).toEqual(["note-2"]));
  });

  it("reloads everything after an external reset", async () => {
    const storage = memoryStorage([savedNote()]);
    const notes = storage.connect();
    onTestFinished(notes.subscribe(() => undefined));
    await vi.waitFor(() => expect(notes.getSnapshot().state?.notes).toHaveLength(1));

    storage.reset();

    await vi.waitFor(() => expect(notes.getSnapshot().state).toEqual({ notes: [], folders: [] }));
  });

  it("keeps readable notes and reports stored records that are not valid notes", async () => {
    const storage = memoryStorage([savedNote(), { ...savedNote({ id: "broken" }), revision: -1 }]);
    const notes = storage.connect();

    onTestFinished(notes.subscribe(() => undefined));

    await vi.waitFor(() => expect(notes.getSnapshot().error?.message).toContain("1 stored note(s) cannot be read"));
    expect(notes.getSnapshot().state?.notes.map((note) => note.id)).toEqual(["note-1"]);
    expect(storage.stored("broken")).toMatchObject({ revision: -1 });
  });

  it("exposes a failed initial read instead of publishing an empty collection", async () => {
    const storage = memoryStorage();
    const repository = storage.repository();
    vi.spyOn(repository, "list").mockRejectedValue(new Error("This note data version is not supported."));
    const notes = createNotesService({
      repository,
      selectedNote: storage.selectedNote,
      environment: storage.environment,
    });

    onTestFinished(notes.subscribe(() => undefined));

    await vi.waitFor(() => expect(notes.getSnapshot().error?.message).toContain("version is not supported"));
    expect(notes.getSnapshot().state).toBeNull();
  });
});

const notesByDate = () =>
  memoryStorage([savedNote({ id: "old", updatedAt: 1 }), savedNote({ id: "recent", sortKey: 1, updatedAt: 9 })]);

describe("opening notes", () => {
  it("opens the most recently updated note when no note is selected", async () => {
    const notes = notesByDate().connect();

    const opened = await notes.noteToOpen();

    expect(opened?.id).toBe("recent");
  });

  it("opens the selected note", async () => {
    const notes = notesByDate().connect();
    await notes.selectNote("old");

    const opened = await notes.noteToOpen();

    expect(opened?.id).toBe("old");
  });

  it("reads only the selected note, not the whole list", async () => {
    const storage = notesByDate();
    const repository = storage.repository();
    const list = vi.spyOn(repository, "list");
    const notes = createNotesService({
      repository,
      selectedNote: storage.selectedNote,
      environment: storage.environment,
    });
    await notes.selectNote("old");

    const opened = await notes.noteToOpen();

    expect(opened?.id).toBe("old");
    expect(Object.isFrozen(opened?.noteContent)).toBe(true);
    expect(list).not.toHaveBeenCalled();
  });

  it("opens the most recently updated note when the selected note was deleted", async () => {
    const storage = notesByDate();
    const notes = storage.connect();
    await notes.selectNote("old");
    await storage.connect().deleteNote("old", 0);

    const opened = await notes.noteToOpen();

    expect(opened?.id).toBe("recent");
  });

  it("opens a new, empty note when one is selected", async () => {
    const notes = memoryStorage([savedNote()]).connect();
    await notes.selectNote(null);

    const opened = await notes.noteToOpen();

    expect(opened).toBeUndefined();
  });

  it("keeps a new note selected while its edits are empty", async () => {
    const storage = memoryStorage();
    const notes = storage.connect();
    await notes.selectNote(null);

    await notes.edit(newTarget).update(emptyDocument);

    expect(await storage.selectedNote.get()).toBeNull();
  });

  it("selects the note that the first edit creates", async () => {
    const storage = memoryStorage();
    const notes = storage.connect();
    await notes.selectNote(null);

    const { noteId } = await notes.edit(newTarget).update(document("Created"));

    await vi.waitFor(async () => expect(await storage.selectedNote.get()).toBe(noteId));
    expect((await notes.noteToOpen())?.title).toBe("Created");
  });
});

describe("content copies", () => {
  it("keeps a saved note apart from the document that the editor goes on changing", async () => {
    const notes = memoryStorage().connect();
    const text = { type: "text", text: "Saved text" };
    const editorDocument = { type: "doc", content: [{ type: "paragraph", content: [text] }] };

    const created = await notes.createNote(editorDocument);
    text.text = "Changed later";

    expect(created.noteContent).toEqual(document("Saved text"));
    expect(Object.isFrozen(editorDocument)).toBe(false);
  });
});
