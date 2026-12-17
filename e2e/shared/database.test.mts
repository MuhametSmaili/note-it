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

const versionTwo = (name: string) => `
  const { createDatabase } = globalThis.databaseUnderTest;
  const { upgradeNotesDatabase } = globalThis.notesStorageUnderTest;
  const environment = { createId: () => 'created-id', now: () => 1800000000000 };
  const database = createDatabase({ name: ${JSON.stringify(name)}, version: 2, upgrade: upgradeNotesDatabase(environment) });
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
      ${versionTwo("version-one")}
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
        { ...versionOneNote, sortKey: 0 },
        { ...versionOneNote, id: "b", title: "Other", isFavorite: false, sortKey: 1 },
        {
          id: "draft",
          title: "Unsaved",
          isFavorite: false,
          noteContent: paragraph("Unsaved"),
          revision: 0,
          sortKey: 1_800_000_000_000,
          createdAt: 1_800_000_000_000,
          updatedAt: 1_800_000_000_000,
        },
      ],
      state: envelope,
      stores: ["migrations", "notes", "state"],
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
      ${versionTwo("version-one-invalid")}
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
        },
      ],
      favorite: expect.objectContaining({ id: "id-1", isFavorite: true, revision: 1 }),
      collection: { title: "Keep this collection" },
    });
    expect(browser.failures).toEqual([]);
  });
});
