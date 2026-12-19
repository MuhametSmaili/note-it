import { createEditorExtensions } from "@modules/rich-text";
import { waitFor } from "@testing-library/react";
import { Editor } from "@tiptap/react";
import { createAttachmentImages } from "../attachment-images";

const png = new Blob([new Uint8Array([137, 80, 78, 71])], { type: "image/png" });
const pngDataUrl = "data:image/png;base64,iVBORw==";
const image = (src: string) => ({ type: "image", attrs: { src } });
const doc = (...content: object[]) => ({ type: "doc", content });

let editors: Editor[];
const read = vi.fn<(src: string) => Promise<Blob | undefined>>();
const createObjectURL = vi.fn<(blob: Blob) => string>();
const revokeObjectURL = vi.fn<(url: string) => void>();

beforeEach(() => {
  editors = [];
  read.mockImplementation(async (src) => (src === "attachment:a" ? png : undefined));
  let next = 0;
  createObjectURL.mockImplementation(() => `blob:test/${++next}`);
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL, revokeObjectURL }));
});

afterEach(() => {
  editors.forEach((editor) => editor.destroy());
});

function show(images: ReturnType<typeof createAttachmentImages>, content: object) {
  const editor = new Editor({ extensions: createEditorExtensions({ imageView: images.imageView }), content });
  editors.push(editor);
  return editor;
}

const sources = (editor: Editor) => Array.from(editor.view.dom.querySelectorAll("img"), (element) => element.src);

it("shows a stored image with a temporary URL and keeps the reference in the document", async () => {
  const images = createAttachmentImages(read);

  const editor = show(images, doc(image("attachment:a")));

  await waitFor(() => expect(sources(editor)).toEqual(["blob:test/1"]));
  expect(editor.getJSON().content?.[0]?.attrs?.src).toBe("attachment:a");
});

it("releases the temporary URL when the image leaves the view", async () => {
  const images = createAttachmentImages(read);
  const editor = show(images, doc(image("attachment:a")));
  await waitFor(() => expect(sources(editor)).toEqual(["blob:test/1"]));

  editor.commands.clearContent();

  expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith("blob:test/1");
});

it("marks a stored image that no longer exists", async () => {
  const images = createAttachmentImages(read);

  const editor = show(images, doc(image("attachment:gone")));

  await waitFor(() => expect(editor.view.dom.querySelector("img")?.dataset.missing).toBe("true"));
  expect(createObjectURL).not.toHaveBeenCalled();
});

it("embeds the image data in exported HTML", async () => {
  const images = createAttachmentImages(read);

  const html = await images.embedImages('<p>x</p><img src="attachment:a"><img src="attachment:gone">');

  expect(html).toBe(`<p>x</p><img src="${pngDataUrl}"><img src="attachment:gone">`);
});
