import { folderNameLimit, notesByFolder } from "../index";
import { document, memoryStorage, savedFolder, savedNote, testNow } from "./memory";

describe("folders", () => {
  it("creates a top-level folder with a trimmed name", async () => {
    const notes = memoryStorage().connect();

    const folder = await notes.folders.create("  Work  ");

    expect(folder).toEqual({
      id: "new-1",
      name: "Work",
      parentId: null,
      role: null,
      sortKey: testNow,
      createdAt: testNow,
      updatedAt: testNow,
    });
    expect((await notes.list()).folders).toEqual([folder]);
  });

  it("returns the existing folder for a name that is taken, whatever its case, and stores nothing", async () => {
    const storage = memoryStorage([], [savedFolder({ name: "Work" })]);
    const notes = storage.connect();
    const listener = vi.fn<() => void>();
    storage.watchers.add(listener);

    const folder = await notes.folders.create("work");

    expect(folder.id).toBe("folder-1");
    expect((await notes.list()).folders).toHaveLength(1);
    expect(listener).not.toHaveBeenCalled();
  });

  it.each([
    ["an empty name", "   ", "A folder needs a name."],
    ["a long name", "x".repeat(folderNameLimit + 1), `A folder name can have ${folderNameLimit} characters at most.`],
  ])("rejects %s", async (_case, name, message) => {
    const notes = memoryStorage().connect();

    await expect(notes.folders.create(name)).rejects.toThrow(message);
  });

  it("renames a folder, and refuses the name of another folder", async () => {
    const storage = memoryStorage([], [savedFolder(), savedFolder({ id: "folder-2", name: "Home", sortKey: 1 })]);
    const notes = storage.connect();
    storage.advance(5);

    const renamed = await notes.folders.rename("folder-1", "Office");
    const taken = notes.folders.rename("folder-1", "home");

    expect(renamed).toMatchObject({ name: "Office", createdAt: testNow, updatedAt: testNow + 5 });
    await expect(taken).rejects.toThrow("There is already a folder named “Home”.");
    await expect(notes.folders.rename("missing", "Any")).rejects.toThrow("This folder no longer exists.");
  });

  it("deletes a folder and moves its notes out of it, leaving other notes alone", async () => {
    const storage = memoryStorage(
      [
        savedNote({ id: "in", folderId: "folder-1" }),
        savedNote({ id: "other", folderId: "folder-2" }),
        savedNote({ id: "none" }),
      ],
      [savedFolder(), savedFolder({ id: "folder-2", name: "Home" })],
    );
    const notes = storage.connect();

    await notes.folders.remove("folder-1");

    const state = await notes.list();
    expect(state.folders.map((folder) => folder.id)).toEqual(["folder-2"]);
    expect(Object.fromEntries(state.notes.map((note) => [note.id, note.folderId]))).toEqual({
      in: null,
      other: "folder-2",
      none: null,
    });
    expect(storage.commits).toHaveBeenCalledExactlyOnceWith(["in"]);
  });

  it("deletes a missing folder without an error", async () => {
    const storage = memoryStorage();

    await storage.connect().folders.remove("missing");

    expect(storage.commits).not.toHaveBeenCalled();
  });

  it("reads a stored note without a folder as a note in no folder", async () => {
    const { folderId: _omitted, ...older } = savedNote();

    const [note] = (await memoryStorage([older]).connect().list()).notes;

    expect(note?.folderId).toBeNull();
  });

  it("keeps readable folders and reports stored records that are not valid folders", async () => {
    const storage = memoryStorage([], [savedFolder(), { id: "bad", name: 42 }]);
    const notes = storage.connect();
    onTestFinished(notes.subscribe(() => undefined));

    await vi.waitFor(() => expect(notes.getSnapshot().state?.folders).toHaveLength(1));

    expect(notes.getSnapshot().error?.message).toBe("1 stored folder(s) cannot be read. They were kept unchanged.");
  });
});

describe("moving notes", () => {
  it("moves notes in one write without changing their revision or edit time", async () => {
    const storage = memoryStorage(
      [savedNote({ revision: 4, updatedAt: 7 }), savedNote({ id: "note-2", sortKey: 1 })],
      [savedFolder()],
    );
    const notes = storage.connect();

    await notes.moveNotes(["note-1", "note-2", "missing"], "folder-1");

    expect((await notes.list()).notes).toEqual([
      savedNote({ revision: 4, updatedAt: 7, folderId: "folder-1" }),
      savedNote({ id: "note-2", sortKey: 1, folderId: "folder-1" }),
    ]);
    expect(storage.commits).toHaveBeenCalledExactlyOnceWith(["note-1", "note-2"]);
  });

  it("takes notes out of their folder", async () => {
    const notes = memoryStorage([savedNote({ folderId: "folder-1" })], [savedFolder()]).connect();

    await notes.moveNotes(["note-1"], null);

    expect((await notes.list()).notes[0]?.folderId).toBeNull();
  });

  it("moves nothing when the folder does not exist", async () => {
    const storage = memoryStorage([savedNote()]);

    await expect(storage.connect().moveNotes(["note-1"], "missing")).rejects.toThrow("This folder no longer exists.");

    expect(storage.commits).not.toHaveBeenCalled();
  });

  it("does not write notes that are already in the folder", async () => {
    const storage = memoryStorage([savedNote({ folderId: "folder-1" })], [savedFolder()]);

    await storage.connect().moveNotes(["note-1"], "folder-1");

    expect(storage.commits).not.toHaveBeenCalled();
  });

  it("lets an open editor keep saving a note that another view moved, and keeps the move", async () => {
    const storage = memoryStorage([savedNote()], [savedFolder()]);
    const editor = storage.connect();
    const collections = storage.connect();
    const session = editor.edit({ noteId: "note-1", revision: 0 });

    await collections.moveNotes(["note-1"], "folder-1");
    const target = await session.update(document("Edited after the move"));

    expect(target).toEqual({ noteId: "note-1", revision: 1 });
    expect((await editor.list()).notes[0]).toMatchObject({ title: "Edited after the move", folderId: "folder-1" });
  });
});

describe("folder roles", () => {
  it("creates the Sessions folder once, even for calls at the same time", async () => {
    const notes = memoryStorage().connect();

    const [first, second] = await Promise.all([notes.folders.forRole("sessions"), notes.folders.forRole("sessions")]);

    expect(first).toMatchObject({ name: "Sessions", role: "sessions" });
    expect(second).toEqual(first);
    expect((await notes.list()).folders).toHaveLength(1);
  });

  it("gives the role to a folder that the user already named Sessions", async () => {
    const notes = memoryStorage([], [savedFolder({ name: "sessions" })]).connect();

    const folder = await notes.folders.forRole("sessions");

    expect(folder).toMatchObject({ id: "folder-1", name: "sessions", role: "sessions" });
    expect((await notes.list()).folders).toHaveLength(1);
  });

  it("finds the role folder after the user renames it", async () => {
    const notes = memoryStorage([], [savedFolder({ name: "Saved tabs", role: "sessions" })]).connect();

    expect((await notes.folders.forRole("sessions")).id).toBe("folder-1");
  });
});

describe("folder snapshots", () => {
  it("shows folder changes and moves from other views", async () => {
    const storage = memoryStorage([savedNote()]);
    const writer = storage.connect();
    const observer = storage.connect();
    onTestFinished(observer.subscribe(() => undefined));
    await vi.waitFor(() => expect(observer.getSnapshot().state?.notes).toHaveLength(1));

    const folder = await writer.folders.create("Work");
    await writer.moveNotes(["note-1"], folder.id);

    await vi.waitFor(() => {
      expect(observer.getSnapshot().state?.folders.map((item) => item.name)).toEqual(["Work"]);
      expect(observer.getSnapshot().state?.notes[0]?.folderId).toBe(folder.id);
    });
  });

  it("keeps the same notes list when only folders change", async () => {
    const storage = memoryStorage([savedNote()]);
    const notes = storage.connect();
    onTestFinished(notes.subscribe(() => undefined));
    await vi.waitFor(() => expect(notes.getSnapshot().state?.notes).toHaveLength(1));
    const before = notes.getSnapshot().state?.notes;

    await notes.folders.create("Work");

    await vi.waitFor(() => expect(notes.getSnapshot().state?.folders).toHaveLength(1));
    expect(notes.getSnapshot().state?.notes).toBe(before);
  });

  it("groups note IDs by folder once for each state", () => {
    const state = {
      notes: [
        savedNote({ id: "a", folderId: "folder-1" }),
        savedNote({ id: "b" }),
        savedNote({ id: "c", folderId: "deleted" }),
        savedNote({ id: "d", folderId: "folder-1" }),
      ],
      folders: [savedFolder()],
    };

    const groups = notesByFolder(state);

    expect(groups).toEqual(
      new Map([
        ["folder-1", ["a", "d"]],
        [null, ["b", "c"]],
      ]),
    );
    expect(notesByFolder(state)).toBe(groups);
  });
});
