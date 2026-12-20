import { build } from "vite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { launchChromiumDriver } from "../drivers/chromium.mts";
import { launchFirefoxDriver } from "../drivers/firefox.mts";
import type { ExtensionDriver } from "../drivers/driver.mts";

let databaseScript: string;
let notesStorageScript: string;
let notesScript: string;

async function bundle(entry: string, name: string) {
  const result = await build({
    configFile: false,
    logLevel: "silent",
    resolve: {
      alias: {
        "@modules": new URL("../../src/modules", import.meta.url).pathname,
        "@platform": new URL("../../src/platform", import.meta.url).pathname,
      },
    },
    build: {
      write: false,
      lib: {
        entry: new URL(entry, import.meta.url).pathname,
        name,
        formats: ["iife"],
      },
    },
  });
  const output = Array.isArray(result) ? result[0] : result;
  if (!output || !("output" in output)) throw new Error("Missing database test bundle.");
  const script = output.output.find((item) => item.type === "chunk");
  if (!script) throw new Error("Missing database test script.");
  return script.code;
}

beforeAll(async () => {
  [databaseScript, notesStorageScript, notesScript] = await Promise.all([
    bundle("../../src/modules/database/index.ts", "DatabaseModule"),
    bundle("../../src/modules/notes/storage.ts", "NotesStorage"),
    bundle("../../src/modules/notes/index.ts", "NotesModule"),
  ]);
});

const currentVersion = (name: string) => `
  const { createDatabase } = globalThis.databaseUnderTest;
  const { notesDatabaseVersion, upgradeNotesDatabase } = globalThis.notesStorageUnderTest;
  let sequence = 0;
  const environment = { createId: () => 'created-' + ++sequence, now: () => 1800000000000 };
  const database = createDatabase({
    name: ${JSON.stringify(name)}, version: notesDatabaseVersion, upgrade: upgradeNotesDatabase(environment),
  });
`;

const pngDataUrl = "data:image/png;base64,iVBORw==";
const gifDataUrl = "data:image/gif;base64,R0lGOA==";
const withImage = (text: string, src: string) => ({
  type: "doc",
  content: [...paragraph(text).content, { type: "image", attrs: { src } }],
});

/** Read the stored attachments in a form that can leave the page. */
const readAttachments = `
  const describe = async (row) => ({
    id: row.id, type: row.type, size: row.size, createdAt: row.createdAt,
    bytes: [...new Uint8Array(await row.blob.arrayBuffer())],
  });
`;

const paragraph = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});
const versionOneNote = {
  id: "a",
  title: "Saved",
  isFavorite: true,
  noteContent: paragraph("Saved"),
  revision: 2,
  createdAt: 1,
  updatedAt: 2,
};

describe.each([
  { name: "Chrome", launch: launchChromiumDriver },
  { name: "Firefox", launch: launchFirefoxDriver },
])("$name database module", ({ launch }) => {
  let browser: ExtensionDriver;
  let page: string;

  beforeAll(async () => {
    browser = await launch();
    page = await browser.page(`${browser.origin}/frame-content.html`);
    await browser.evaluate(page, `${databaseScript}; globalThis.databaseUnderTest = DatabaseModule;`);
    await browser.evaluate(page, `${notesStorageScript}; globalThis.notesStorageUnderTest = NotesStorage;`);
    await browser.evaluate(page, `${notesScript}; globalThis.notesUnderTest = NotesModule;`);
  });

  afterAll(async () => {
    await browser?.close();
  });

  const openVersionOne = (name: string, values: Record<string, unknown>) =>
    browser.evaluate(
      page,
      `
      const values = ${JSON.stringify(values)};
      const opening = indexedDB.open(${JSON.stringify(name)}, 1);
      opening.onupgradeneeded = () => {
        const db = opening.result;
        const state = db.createObjectStore('state');
        db.createObjectStore('editors').put({ target: { id: 'draft', revision: 0 }, closed: false }, 'old-session');
        db.createObjectStore('replies');
        for (const [key, value] of Object.entries(values)) state.put(value, key);
      };
      const db = await new Promise((resolve, reject) => {
        opening.onsuccess = () => resolve(opening.result);
        opening.onerror = () => reject(opening.error);
      });
      db.close();
    `,
    );

  it("upgrades a supplied schema while preserving its existing records", async () => {
    const name = "schema-upgrade";
    await browser.evaluate(
      page,
      `
      const { createDatabase } = globalThis.databaseUnderTest;
      const database = createDatabase({
        name: ${JSON.stringify(name)}, version: 1,
        upgrade: db => { db.createObjectStore('items', { keyPath: 'id' }); }
      });
      await database.write(['items'], tx => tx.objectStore('items').put({ id: 'one', label: 'Keep me' }));
    `,
    );

    const result = await browser.evaluate(
      page,
      `
      const { createDatabase } = globalThis.databaseUnderTest;
      const versions = [];
      const database = createDatabase({
        name: ${JSON.stringify(name)}, version: 2,
        upgrade: (db, previousVersion, tx) => {
          versions.push(previousVersion);
          tx.objectStore('items').createIndex('label', 'label');
          db.createObjectStore('metadata');
        }
      });
      const item = await database.read(['items'], tx => tx.objectStore('items').index('label').get('Keep me'));
      await database.write(['metadata'], tx => tx.objectStore('metadata').put('ready', 'status'));
      const status = await database.read(['metadata'], tx => tx.objectStore('metadata').get('status'));
      return { item, status, versions };
    `,
    );

    expect(result).toEqual({ item: { id: "one", label: "Keep me" }, status: "ready", versions: [1] });
    expect(browser.failures).toEqual([]);
  });

  it.each(["synchronous", "asynchronous"])("rolls back a failed %s operation", async (failure) => {
    const operation =
      failure === "synchronous"
        ? `tx => { tx.objectStore('items').put('partial', 'key').catch(() => undefined); throw new Error('Rejected write'); }`
        : `async tx => { await tx.objectStore('items').put('partial', 'key'); throw new Error('Rejected write'); }`;

    const result = await browser.evaluate(
      page,
      `
      const { createDatabase } = globalThis.databaseUnderTest;
      const database = createDatabase({
        name: ${JSON.stringify(`rollback-${failure}`)}, version: 1,
        upgrade: db => { db.createObjectStore('items'); }
      });
      let error;
      try { await database.write(['items'], ${operation}); }
      catch (failure) { error = failure.message; }
      const count = await database.read(['items'], tx => tx.objectStore('items').count());
      await database.write(['items'], tx => tx.objectStore('items').put('retry', 'key'));
      const value = await database.read(['items'], tx => tx.objectStore('items').get('key'));
      return { error, count, value };
    `,
    );

    expect(result).toEqual({ error: "Rejected write", count: 0, value: "retry" });
    expect(browser.failures).toEqual([]);
  });

  it("migrates a version-one database to one record per note and keeps the original", async () => {
    const envelope = {
      schemaVersion: 1,
      revision: 4,
      notes: [versionOneNote, { ...versionOneNote, id: "b", title: "Other", isFavorite: false }],
      draft: { id: "draft", revision: 0, noteId: null, baseRevision: null, noteContent: paragraph("Unsaved") },
    };
    await openVersionOne("version-one", { "noteIt.notes": envelope });

    const result = await browser.evaluate(
      page,
      `
      ${currentVersion("version-one")}
      const migrated = await database.read(['notes', 'state', 'migrations'], async tx => ({
        notes: await tx.objectStore('notes').getAll(),
        state: await tx.objectStore('state').get('noteIt.notes'),
        imported: await tx.objectStore('migrations').get('legacy-storage'),
      }));
      const opening = indexedDB.open('version-one');
      const db = await new Promise((resolve, reject) => {
        opening.onsuccess = () => resolve(opening.result);
        opening.onerror = () => reject(opening.error);
      });
      const stores = [...db.objectStoreNames];
      db.close();
      return { ...migrated, stores };
    `,
    );

    expect(result).toEqual({
      notes: [
        { ...versionOneNote, sortKey: 0, attachmentIds: [], folderId: null },
        {
          ...versionOneNote,
          id: "b",
          title: "Other",
          isFavorite: false,
          sortKey: 1,
          attachmentIds: [],
          folderId: null,
        },
        {
          id: "draft",
          title: "Unsaved",
          isFavorite: false,
          noteContent: paragraph("Unsaved"),
          revision: 0,
          sortKey: 1_800_000_000_000,
          createdAt: 1_800_000_000_000,
          updatedAt: 1_800_000_000_000,
          attachmentIds: [],
          folderId: null,
        },
      ],
      state: envelope,
      stores: ["attachments", "folders", "migrations", "notes", "orphans", "state"],
      imported: { completedAt: 1_800_000_000_000 },
    });
    expect(browser.failures).toEqual([]);
  });

  it("keeps version one unchanged when its data cannot be migrated", async () => {
    const future = { schemaVersion: 99, notes: "Keep this intact" };
    await openVersionOne("version-one-invalid", { "noteIt.notes": future });

    const result = await browser.evaluate(
      page,
      `
      ${currentVersion("version-one-invalid")}
      let error;
      try { await database.read(['notes'], tx => tx.objectStore('notes').count()); }
      catch (failure) { error = failure.message; }
      const opening = indexedDB.open('version-one-invalid');
      const db = await new Promise((resolve, reject) => {
        opening.onsuccess = () => resolve(opening.result);
        opening.onerror = () => reject(opening.error);
      });
      const stored = await new Promise((resolve) => {
        const request = db.transaction('state').objectStore('state').get('noteIt.notes');
        request.onsuccess = () => resolve(request.result);
      });
      const version = db.version;
      db.close();
      return { error, version, stored };
    `,
    );

    expect(result).toEqual({
      error: "This note data version is not supported. Stored data was kept.",
      version: 1,
      stored: future,
    });
    expect(browser.failures).toEqual([]);
  });

  it("moves the inline images of a version-two database to attachments", async () => {
    const notes = [
      { ...versionOneNote, id: "json", sortKey: 0, noteContent: withImage("Receipt", pngDataUrl) },
      {
        ...versionOneNote,
        id: "html",
        sortKey: 1,
        noteContent: `<p>Old</p><img src="${pngDataUrl}"><img alt="x" src='${gifDataUrl}'>`,
      },
      { ...versionOneNote, id: "broken-image", sortKey: 2, noteContent: withImage("Bad", "data:image/png;base64,%%") },
      { id: "unreadable", noteContent: 42, extra: "attachment:kept-by-damaged" },
    ];
    await browser.evaluate(
      page,
      `
      const opening = indexedDB.open('version-two', 2);
      opening.onupgradeneeded = () => {
        const db = opening.result;
        const store = db.createObjectStore('notes', { keyPath: 'id' });
        db.createObjectStore('migrations').put({ completedAt: 1 }, 'legacy-storage');
        for (const note of ${JSON.stringify(notes)}) store.put(note);
      };
      const db = await new Promise((resolve, reject) => {
        opening.onsuccess = () => resolve(opening.result);
        opening.onerror = () => reject(opening.error);
      });
      db.close();
    `,
    );

    const result = await browser.evaluate(
      page,
      `
      ${currentVersion("version-two")}
      ${readAttachments}
      const stored = await database.read(['notes', 'attachments', 'orphans'], async tx => ({
        notes: Object.fromEntries((await tx.objectStore('notes').getAll())
          .map(row => [row.id, { content: row.noteContent, images: row.attachmentIds }])),
        attachments: await tx.objectStore('attachments').getAll(),
        orphans: await tx.objectStore('orphans').count(),
      }));
      return { ...stored, attachments: await Promise.all(stored.attachments.map(describe)) };
    `,
    );

    expect(result).toEqual({
      notes: {
        json: { content: withImage("Receipt", "attachment:created-1"), images: ["created-1"] },
        html: {
          content: `<p>Old</p><img src="attachment:created-1"><img alt="x" src='attachment:created-2'>`,
          images: ["created-1", "created-2"],
        },
        "broken-image": { content: withImage("Bad", "data:image/png;base64,%%"), images: [] },
        unreadable: { content: 42, images: ["kept-by-damaged"] },
      },
      attachments: [
        { id: "created-1", type: "image/png", size: 4, createdAt: 1_800_000_000_000, bytes: [137, 80, 78, 71] },
        { id: "created-2", type: "image/gif", size: 4, createdAt: 1_800_000_000_000, bytes: [71, 73, 70, 56] },
      ],
      orphans: 0,
    });
    expect(browser.failures).toEqual([]);
  });

  it("adds folders to a version-three database without rewriting its notes", async () => {
    const rows = [
      { ...versionOneNote, sortKey: 0, attachmentIds: [] },
      { ...versionOneNote, id: "b", sortKey: 1, attachmentIds: ["image"] },
      { id: "unreadable", noteContent: 42 },
    ];
    await browser.evaluate(
      page,
      `
      const opening = indexedDB.open('version-three', 3);
      opening.onupgradeneeded = () => {
        const db = opening.result;
        const notes = db.createObjectStore('notes', { keyPath: 'id' });
        notes.createIndex('byAttachment', 'attachmentIds', { multiEntry: true });
        db.createObjectStore('migrations').put({ completedAt: 1 }, 'legacy-storage');
        db.createObjectStore('attachments', { keyPath: 'id' });
        db.createObjectStore('orphans');
        for (const row of ${JSON.stringify(rows)}) notes.put(row);
      };
      const db = await new Promise((resolve, reject) => {
        opening.onsuccess = () => resolve(opening.result);
        opening.onerror = () => reject(opening.error);
      });
      db.close();
    `,
    );

    const result = await browser.evaluate(
      page,
      `
      ${currentVersion("version-three")}
      const { createIndexedDbNotes } = globalThis.notesStorageUnderTest;
      const stored = await database.read(['notes', 'folders'], async tx => ({
        rows: await tx.objectStore('notes').getAll(),
        indexes: [...tx.objectStore('notes').indexNames],
        filed: await tx.objectStore('notes').index('byFolder').count(),
        folders: await tx.objectStore('folders').count(),
      }));
      const repository = createIndexedDbNotes(database, { environment, readLegacy: async () => ({}) });
      const list = await repository.list();
      return {
        ...stored,
        folderIds: list.notes.map(note => note.folderId),
        unreadable: list.unreadable,
      };
    `,
    );

    expect(result).toEqual({
      rows,
      indexes: ["byAttachment", "byFolder"],
      filed: 0,
      folders: 0,
      folderIds: [null, null],
      unreadable: ["unreadable"],
    });
    expect(browser.failures).toEqual([]);
  });

  it("moves notes and deletes folders through the folder index", async () => {
    const result = await browser.evaluate(
      page,
      `
      const { createDatabase } = globalThis.databaseUnderTest;
      const { createIndexedDbNotes, notesDatabaseVersion, upgradeNotesDatabase } = globalThis.notesStorageUnderTest;
      const { createNotesService } = globalThis.notesUnderTest;
      let sequence = 0;
      const environment = { createId: () => 'id-' + ++sequence, now: () => 1800000000000 };
      const database = createDatabase({
        name: 'folders', version: notesDatabaseVersion, upgrade: upgradeNotesDatabase(environment),
      });
      const repository = createIndexedDbNotes(database, { environment, readLegacy: async () => ({}) });
      const selectedNote = { get: async () => undefined, set: async () => undefined };
      const notes = createNotesService({ repository, selectedNote, environment });
      const notices = [];
      const channel = new BroadcastChannel('note-it:notes');
      channel.onmessage = (event) => notices.push(event.data);
      const settle = () => new Promise(resolve => setTimeout(resolve, 50));
      const filed = (folderId) =>
        database.read(['notes'], tx => tx.objectStore('notes').index('byFolder').getAllKeys(folderId));

      const a = await notes.createNote(${JSON.stringify(paragraph("A"))});
      const b = await notes.createNote(${JSON.stringify(paragraph("B"))});
      const c = await notes.createNote(${JSON.stringify(paragraph("C"))});
      const folder = await notes.folders.create('Work');
      await settle();
      notices.length = 0;

      let rejected;
      try { await notes.moveNotes([a.id], 'missing'); } catch (error) { rejected = error.message; }
      await notes.moveNotes([a.id, b.id], folder.id);
      const inFolder = await filed(folder.id);
      const moved = (await notes.list()).notes.map(note => [note.id, note.folderId, note.revision]);
      await settle();
      const moveNotices = notices.splice(0);

      await notes.folders.remove(folder.id);
      await settle();
      const afterRemove = {
        inFolder: await filed(folder.id),
        folders: (await notes.list()).folders,
        folderIds: (await notes.list()).notes.map(note => note.folderId),
        notices: notices.splice(0),
      };
      channel.close();
      return { rejected, inFolder, moved, moveNotices, afterRemove, c: c.id };
    `,
    );

    expect(result).toEqual({
      rejected: "This folder no longer exists.",
      inFolder: ["id-1", "id-2"],
      moved: [
        ["id-1", "id-4", 0],
        ["id-2", "id-4", 0],
        ["id-3", null, 0],
      ],
      moveNotices: [{ kind: "notes", ids: ["id-1", "id-2"], folders: false }],
      afterRemove: {
        inFolder: [],
        folders: [],
        folderIds: [null, null, null],
        notices: [{ kind: "notes", ids: ["id-1", "id-2"], folders: true }],
      },
      c: "id-3",
    });
    expect(browser.failures).toEqual([]);
  });

  it("finds the notes that use an image through the index when it cleans up", async () => {
    const result = await browser.evaluate(
      page,
      `
      const { createDatabase } = globalThis.databaseUnderTest;
      const { createIndexedDbNotes, notesDatabaseVersion, upgradeNotesDatabase } = globalThis.notesStorageUnderTest;
      const { attachmentGracePeriod, createNotesService } = globalThis.notesUnderTest;
      let sequence = 0;
      let clock = 1800000000000;
      const environment = { createId: () => 'id-' + ++sequence, now: () => clock };
      const database = createDatabase({
        name: 'image-index', version: notesDatabaseVersion, upgrade: upgradeNotesDatabase(environment),
      });
      const repository = createIndexedDbNotes(database, { environment, readLegacy: async () => ({}) });
      const selectedNote = { get: async () => undefined, set: async () => undefined };
      const notes = createNotesService({ repository, selectedNote, environment });
      const png = () => new Blob([new Uint8Array([1])], { type: 'image/png' });
      const withImages = (...sources) => ({
        type: 'doc',
        content: [
          { type: 'paragraph', content: [{ type: 'text', text: 'Note' }] },
          ...sources.map(src => ({ type: 'image', attrs: { src } })),
        ],
      });
      const stored = () => database.read(['attachments', 'notes'], async tx => ({
        attachments: (await tx.objectStore('attachments').getAllKeys()).toSorted(),
        users: await tx.objectStore('notes').index('byAttachment').getAllKeys('id-1'),
      }));

      const shared = await notes.attachments.add(png());
      const removed = await notes.attachments.add(png());
      const original = await notes.createNote(withImages(shared, removed));
      const copy = await notes.createNote(withImages(shared));
      const indexed = await stored();
      await notes.deleteNote(original.id, original.revision);
      const afterDelete = await stored();
      await notes.attachments.add(png());
      clock += attachmentGracePeriod;
      await repository.collectAttachments();
      const afterCleanup = await stored();
      return { indexed, afterDelete, afterCleanup, copy: copy.id };
    `,
    );

    expect(result).toEqual({
      indexed: { attachments: ["id-1", "id-2"], users: ["id-3", "id-4"] },
      afterDelete: { attachments: ["id-1"], users: ["id-4"] },
      afterCleanup: { attachments: ["id-1"], users: ["id-4"] },
      copy: "id-4",
    });
    expect(browser.failures).toEqual([]);
  });

  it("does not import extension storage when cleanup runs before the first view opens", async () => {
    const result = await browser.evaluate(
      page,
      `
      const { createDatabase } = globalThis.databaseUnderTest;
      const { createIndexedDbNotes, notesDatabaseVersion, upgradeNotesDatabase } = globalThis.notesStorageUnderTest;
      const environment = { createId: () => 'id', now: () => 1800000000000 };
      const database = createDatabase({
        name: 'cleanup-first', version: notesDatabaseVersion, upgrade: upgradeNotesDatabase(environment),
      });
      let reads = 0;
      const readLegacy = async () => { reads++; return {}; };
      const repository = createIndexedDbNotes(database, { environment, readLegacy });

      await repository.collectAttachments();
      const imported = await database.read(['migrations'], tx => tx.objectStore('migrations').count());
      return { reads, imported };
    `,
    );

    expect(result).toEqual({ reads: 0, imported: 0 });
    expect(browser.failures).toEqual([]);
  });

  it("stores pasted images separately and deletes them with their note", async () => {
    const result = await browser.evaluate(
      page,
      `
      const { createDatabase } = globalThis.databaseUnderTest;
      const { createIndexedDbNotes, notesDatabaseVersion, upgradeNotesDatabase } = globalThis.notesStorageUnderTest;
      const { createNotesService } = globalThis.notesUnderTest;
      let sequence = 0;
      const environment = { createId: () => 'id-' + ++sequence, now: () => 1800000000000 };
      const database = createDatabase({
        name: 'attachments', version: notesDatabaseVersion, upgrade: upgradeNotesDatabase(environment),
      });
      const repository = createIndexedDbNotes(database, { environment, readLegacy: async () => ({}) });
      const selectedNote = { get: async () => undefined, set: async () => undefined };
      const notes = createNotesService({ repository, selectedNote, environment });
      const count = () => database.read(['attachments', 'orphans'], async tx => ({
        attachments: await tx.objectStore('attachments').count(),
        orphans: await tx.objectStore('orphans').count(),
      }));

      const src = await notes.attachments.add(new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' }));
      const pasted = await count();
      const doc = ${JSON.stringify(withImage("Receipt", "SRC"))};
      doc.content[1].attrs.src = src;
      const target = await notes.edit({ noteId: null, revision: 0 }).update(doc);
      const saved = await count();
      const image = await notes.attachments.read(src);
      const bytes = [...new Uint8Array(await image.arrayBuffer())];
      await notes.deleteNote(target.noteId, target.revision);
      const deleted = await count();
      return { src, pasted, saved, bytes, type: image.type, deleted };
    `,
    );

    expect(result).toEqual({
      src: "attachment:id-1",
      pasted: { attachments: 1, orphans: 1 },
      saved: { attachments: 1, orphans: 0 },
      bytes: [1, 2, 3],
      type: "image/png",
      deleted: { attachments: 0, orphans: 0 },
    });
    expect(browser.failures).toEqual([]);
  });

  it("moves the inline images of notes imported from extension storage to attachments", async () => {
    const legacy = {
      "noteIt.notes": {
        schemaVersion: 1,
        revision: 1,
        draft: {
          id: "draft",
          revision: 0,
          noteId: null,
          baseRevision: null,
          noteContent: { type: "doc", content: [{ type: "paragraph" }] },
        },
        notes: [{ ...versionOneNote, noteContent: withImage("Old", pngDataUrl) }],
      },
    };
    const result = await browser.evaluate(
      page,
      `
      const { createDatabase } = globalThis.databaseUnderTest;
      const { createIndexedDbNotes, notesDatabaseVersion, upgradeNotesDatabase } = globalThis.notesStorageUnderTest;
      let sequence = 0;
      const environment = { createId: () => 'id-' + ++sequence, now: () => 1800000000000 };
      const database = createDatabase({
        name: 'legacy-images', version: notesDatabaseVersion, upgrade: upgradeNotesDatabase(environment),
      });
      const legacy = ${JSON.stringify(legacy)};
      const repository = createIndexedDbNotes(database, { environment, readLegacy: async () => legacy });
      ${readAttachments}
      const { notes } = await repository.list();
      const rows = await database.read(['attachments'], tx => tx.objectStore('attachments').getAll());
      return { content: notes[0].noteContent, attachments: await Promise.all(rows.map(describe)) };
    `,
    );

    expect(result).toEqual({
      content: withImage("Old", "attachment:id-1"),
      attachments: [{ id: "id-1", type: "image/png", size: 4, createdAt: 1_800_000_000_000, bytes: [137, 80, 78, 71] }],
    });
    expect(browser.failures).toEqual([]);
  });

  it("edits through the public factories with an injected database and keeps another schema contribution", async () => {
    const result = await browser.evaluate(
      page,
      `
      const { createDatabase } = globalThis.databaseUnderTest;
      const { createIndexedDbNotes, upgradeNotesDatabase } = globalThis.notesStorageUnderTest;
      const { createNotesService } = globalThis.notesUnderTest;
      let sequence = 0;
      const environment = { createId: () => 'id-' + ++sequence, now: () => 1800000000000 };
      const notesDatabase = createDatabase({
        name: 'composed-state', version: 2,
        upgrade: (db, previousVersion, tx) => {
          const migrated = upgradeNotesDatabase(environment)(db, previousVersion, tx);
          db.createObjectStore('collection-fixture');
          return migrated;
        }
      });
      const repository = createIndexedDbNotes(notesDatabase, { environment, readLegacy: async () => ({}) });
      await notesDatabase.write(['collection-fixture'], tx =>
        tx.objectStore('collection-fixture').put({ title: 'Keep this collection' }, 'one'));
      let selected;
      const selectedNote = { get: async () => selected, set: async (noteId) => { selected = noteId; } };
      const notes = createNotesService({ repository, selectedNote, environment });

      const session = notes.edit({ noteId: null, revision: 0 });
      const created = await session.update(${JSON.stringify(paragraph("Local edit"))});
      const edited = await session.update(${JSON.stringify(paragraph("Edited"))});
      const saved = await notes.list();
      await notes.setFavorite(created.noteId, true);
      const favorite = (await notes.list()).notes[0];
      const collection = await notesDatabase.read(['collection-fixture'], tx =>
        tx.objectStore('collection-fixture').get('one'));
      return { created, edited, selected, saved: saved.notes, favorite, collection };
    `,
    );

    expect(result).toEqual({
      created: { noteId: "id-1", revision: 0 },
      edited: { noteId: "id-1", revision: 1 },
      selected: "id-1",
      saved: [
        {
          id: "id-1",
          title: "Edited",
          isFavorite: false,
          noteContent: paragraph("Edited"),
          revision: 1,
          sortKey: 1_800_000_000_000,
          createdAt: 1_800_000_000_000,
          updatedAt: 1_800_000_000_000,
          folderId: null,
        },
      ],
      favorite: expect.objectContaining({ id: "id-1", isFavorite: true, revision: 1 }),
      collection: { title: "Keep this collection" },
    });
    expect(browser.failures).toEqual([]);
  });
});
