import { attachmentGracePeriod } from "../index";
import { document, memoryStorage, savedNote } from "./memory";

const png = () => new Blob([new Uint8Array([137, 80, 78, 71])], { type: "image/png" });

const withImage = (text: string, src: string) => ({
  type: "doc",
  content: [...document(text).content, { type: "image", attrs: { src } }],
});

async function noteWithImage() {
  const storage = memoryStorage();
  const notes = storage.connect();
  const src = await notes.attachments.add(png());
  const session = notes.edit({ noteId: null, revision: 0 });
  const target = await session.update(withImage("Receipt", src));
  return { storage, notes, src, session, target };
}

it("stores an image and returns a reference to it", async () => {
  const storage = memoryStorage();
  const notes = storage.connect();
  const image = png();

  const src = await notes.attachments.add(image);

  expect(src).toBe("attachment:new-1");
  expect(await notes.attachments.read(src)).toBe(image);
});

it("rejects a file that is not an image", async () => {
  const notes = memoryStorage().connect();

  const result = notes.attachments.add(new Blob(["text"], { type: "text/plain" }));

  await expect(result).rejects.toThrow("Only images can be attached.");
});

it("reads nothing for a source that is not an attachment", async () => {
  const notes = memoryStorage().connect();

  const image = await notes.attachments.read("data:image/png;base64,AA==");

  expect(image).toBeUndefined();
});

it("keeps a pasted image that is not saved yet during the grace period", async () => {
  const storage = memoryStorage();
  const notes = storage.connect();
  await notes.attachments.add(png());
  storage.advance(attachmentGracePeriod - 1);

  await storage.repository().collectAttachments();

  expect(storage.attachments()).toEqual(["new-1"]);
});

it("deletes a pasted image that no note saved after the grace period", async () => {
  const storage = memoryStorage();
  const notes = storage.connect();
  await notes.attachments.add(png());
  storage.advance(attachmentGracePeriod);

  await storage.repository().collectAttachments();

  expect(storage.attachments()).toEqual([]);
  expect(storage.orphans().size).toBe(0);
});

it("keeps an image that a saved note uses", async () => {
  const { storage } = await noteWithImage();
  storage.advance(attachmentGracePeriod * 2);

  await storage.repository().collectAttachments();

  expect(storage.attachments()).toEqual(["new-1"]);
  expect(storage.orphans().size).toBe(0);
});

it("keeps an image that an edit removed during the grace period", async () => {
  const { storage, session } = await noteWithImage();
  await session.update(document("Receipt"));
  storage.advance(attachmentGracePeriod - 1);

  await storage.repository().collectAttachments();

  expect(storage.attachments()).toEqual(["new-1"]);
});

it("keeps an image that undo adds back after the edit removed it", async () => {
  const { storage, session, src } = await noteWithImage();
  await session.update(document("Receipt"));
  await session.update(withImage("Receipt", src));
  storage.advance(attachmentGracePeriod);

  await storage.repository().collectAttachments();

  expect(storage.attachments()).toEqual(["new-1"]);
  expect(storage.orphans().size).toBe(0);
});

it("deletes an image that an edit removed after the grace period", async () => {
  const { storage, session } = await noteWithImage();
  await session.update(document("Receipt"));
  storage.advance(attachmentGracePeriod);

  await storage.repository().collectAttachments();

  expect(storage.attachments()).toEqual([]);
});

it("deletes the images of a deleted note immediately", async () => {
  const { storage, notes, target } = await noteWithImage();

  await notes.deleteNote(target.noteId ?? "", target.revision);

  expect(storage.attachments()).toEqual([]);
  expect(storage.orphans().size).toBe(0);
});

it("keeps the images that a copy of a deleted note uses", async () => {
  const { storage, notes, src, target } = await noteWithImage();
  await notes.createNote(withImage("Receipt copy", src));

  await notes.deleteNote(target.noteId ?? "", target.revision);

  expect(storage.attachments()).toEqual(["new-1"]);
  expect(storage.orphans().size).toBe(0);
});

it("keeps an image that an unreadable record refers to", async () => {
  const storage = memoryStorage([{ id: "damaged", noteContent: { content: "attachment:new-1" } }]);
  const notes = storage.connect();
  await notes.attachments.add(png());
  storage.advance(attachmentGracePeriod);

  await storage.repository().collectAttachments();

  expect(storage.attachments()).toEqual(["new-1"]);
});

it("does not mark images when only the favorite flag changes", async () => {
  const storage = memoryStorage([savedNote({ noteContent: withImage("Saved", "attachment:kept") })]);
  const notes = storage.connect();

  await notes.setFavorite("note-1", true);

  expect(storage.orphans().size).toBe(0);
});
