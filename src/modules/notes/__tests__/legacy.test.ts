import { richNote } from "../../../../test/fixtures/rich-note";
import { readLegacyStorage, readVersionOne } from "../internal/legacy";
import { document, emptyDocument, testNow } from "./memory";

let sequence = 0;
const environment = { createId: () => `new-${++sequence}`, now: () => testNow };

beforeEach(() => {
  sequence = 0;
});

const versionOneNote = {
  id: "a",
  title: "Saved",
  isFavorite: false,
  noteContent: document("Saved"),
  revision: 2,
  createdAt: 1,
  updatedAt: 2,
};

const versionOne = (draft: Record<string, unknown> = {}) => ({
  schemaVersion: 1,
  revision: 4,
  notes: [versionOneNote, { ...versionOneNote, id: "b", title: "Other" }],
  draft: { id: "draft", revision: 0, noteId: null, baseRevision: null, noteContent: emptyDocument, ...draft },
});

describe("original storage format", () => {
  it("converts rich JSON, HTML and numeric IDs in their original order", () => {
    const html = '<h2>Old</h2><p><strong>Bold</strong><img src="data:image/png;base64,AA=="></p>';
    const stored = {
      notes: [richNote, { id: 2, title: "HTML", noteContent: html, isFavorite: false, created: "03/04/2020" }],
    };

    const notes = readLegacyStorage(stored, environment);

    expect(notes).toEqual([
      {
        id: "42",
        title: richNote.title,
        isFavorite: true,
        noteContent: richNote.noteContent,
        revision: 0,
        sortKey: 0,
        createdAt: null,
        updatedAt: null,
        folderId: null,
      },
      {
        id: "2",
        title: "HTML",
        isFavorite: false,
        noteContent: html,
        revision: 0,
        sortKey: 1,
        createdAt: null,
        updatedAt: null,
        created: "03/04/2020",
        folderId: null,
      },
    ]);
  });

  it("keeps unsaved working text as a separate note after the saved ones", () => {
    const stored = { notes: [richNote], currentNote: { ...richNote, noteContent: "<p>Unsaved working text</p>" } };

    const notes = readLegacyStorage(stored, environment);

    expect(notes.map((note) => note.id)).toEqual(["42", "new-1"]);
    expect(notes[1]).toEqual({
      id: "new-1",
      title: richNote.title,
      isFavorite: false,
      noteContent: "<p>Unsaved working text</p>",
      revision: 0,
      sortKey: testNow,
      createdAt: testNow,
      updatedAt: testNow,
      folderId: null,
    });
  });

  it.each([
    ["equal to the saved note", { ...richNote }],
    ["empty HTML", { noteContent: "<p></p>" }],
    ["an empty document", { noteContent: { type: "doc", content: [{ type: "paragraph" }] } }],
  ])("drops working text that is %s", (_name, currentNote) => {
    const stored = { notes: [richNote], currentNote };

    const notes = readLegacyStorage(stored, environment);

    expect(notes.map((note) => note.id)).toEqual(["42"]);
  });

  it("returns no notes for empty storage", () => {
    const notes = readLegacyStorage({}, environment);

    expect(notes).toEqual([]);
  });
});

describe("version-one collection", () => {
  it("converts the collection and keeps the newer draft checkpoint as a note", () => {
    const checkpoint = {
      schemaVersion: 1,
      revision: 7,
      collectionRevision: 4,
      draft: { id: "draft", revision: 3, noteId: "a", baseRevision: 2, noteContent: document("Newer text") },
    };

    const notes = readVersionOne({ notes: versionOne(), draft: checkpoint }, environment);

    expect(notes.map((note) => [note.id, note.sortKey, note.title])).toEqual([
      ["a", 0, "Saved"],
      ["b", 1, "Other"],
      ["draft", testNow, "Newer text"],
    ]);
    expect(notes[0]).toMatchObject({ revision: 2, createdAt: 1, updatedAt: 2 });
  });

  it("drops a draft that equals its saved note", () => {
    const envelope = versionOne({ noteId: "a", baseRevision: 2, noteContent: document("Saved") });

    const notes = readVersionOne({ notes: envelope }, environment);

    expect(notes.map((note) => note.id)).toEqual(["a", "b"]);
  });

  it("gives the recovered draft a new ID when a saved note already uses the draft ID", () => {
    const envelope = versionOne({ id: "a", noteContent: document("Unsaved") });

    const notes = readVersionOne({ notes: envelope }, environment);

    expect(notes.map((note) => note.id)).toEqual(["a", "b", "new-1"]);
  });

  it("reads a version-one collection from extension storage", () => {
    const stored = { "noteIt.notes": versionOne(), notes: "ignored" };

    const notes = readLegacyStorage(stored, environment);

    expect(notes.map((note) => note.id)).toEqual(["a", "b"]);
  });
});

it.each([
  { "noteIt.notes": { schemaVersion: 2 } },
  { "noteIt.notes": null },
  { "noteIt.draft": { schemaVersion: 1, revision: 0, draft: {} } },
  { "noteIt.notes": versionOne(), "noteIt.draft": { schemaVersion: 99 } },
  { "noteIt.notes": versionOne(), "noteIt.draft": { schemaVersion: 1, revision: 1, draft: versionOne().draft } },
  { "noteIt.notes": versionOne({ noteId: "missing", baseRevision: 0 }) },
  { "noteIt.notes": { ...versionOne(), notes: [versionOneNote, versionOneNote] } },
  { notes: "bad" },
  { notes: [{ ...richNote, noteContent: 12 }] },
  { notes: [{ ...richNote, noteContent: { type: "doc", content: [{ type: "unknown" }] } }] },
  { notes: [{ ...richNote, noteContent: { type: "doc", content: [{ type: "heading", attrs: { level: "bad" } }] } }] },
  { notes: [{ ...richNote, noteContent: { type: "doc", content: [{ type: "image", attrs: { src: 123 } }] } }] },
  { notes: [{ ...richNote, noteContent: { type: "doc", content: [{ type: "text", text: "invalid placement" }] } }] },
  { notes: [{ ...richNote, id: "wrong legacy type" }] },
  { notes: [richNote, richNote] },
])("rejects invalid or unsupported data without changing it: %j", (stored) => {
  const original = structuredClone(stored);

  const read = () => readLegacyStorage(stored, environment);

  expect(read).toThrow(/.+/);
  expect(stored).toEqual(original);
});

it.each([
  [{ "noteIt.notes": { schemaVersion: 2 } }, "version is not supported. Stored data was kept."],
  [{ "noteIt.draft": { schemaVersion: 1 } }, "notes checkpoint is missing. Stored draft was kept."],
])("explains why stored data was kept: %j", (stored, message) => {
  const read = () => readLegacyStorage(stored, environment);

  expect(read).toThrow(message);
});
