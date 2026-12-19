import Image from "@tiptap/extension-image";
import { Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { fireEvent, waitFor } from "@testing-library/react";
import { createPasteHandler } from "../paste-handler";

let editor: Editor;
let stored: Blob[];
const addImage = vi.fn<(image: Blob) => Promise<string>>();
const paste = createPasteHandler(addImage);

beforeEach(() => {
  stored = [];
  addImage.mockImplementation(async (image) => {
    stored.push(image);
    return `attachment:image-${stored.length}`;
  });
  editor = new Editor({ extensions: [StarterKit, Image] });
});

afterEach(() => {
  editor.destroy();
});

function dispatchPaste(files?: File[]) {
  const target = document.createElement("div");
  let handled: boolean | undefined;
  target.addEventListener("paste", (event) => {
    handled = paste(editor.view, event);
  });
  const notPrevented = fireEvent.paste(target, files ? { clipboardData: { files } } : {});
  return { handled, defaultPrevented: !notPrevented };
}

describe("image paste handler", () => {
  it("leaves a paste without clipboard data to the editor", () => {
    expect(dispatchPaste()).toEqual({ handled: false, defaultPrevented: false });
  });

  it("does not intercept non-image files", () => {
    const file = new File(["text"], "note.txt", { type: "text/plain" });
    expect(dispatchPaste([file])).toEqual({ handled: false, defaultPrevented: false });
  });

  it("stores a pasted image and inserts a reference to it", async () => {
    const file = new File(["image"], "note.png", { type: "image/png" });

    const result = dispatchPaste([file]);

    expect(result).toEqual({ handled: true, defaultPrevented: true });
    await waitFor(() => expect(editor.view.dom.querySelector("img")?.getAttribute("src")).toBe("attachment:image-1"));
    expect(stored).toEqual([file]);
  });

  it("stores each pasted image separately and keeps their order", async () => {
    const files = [
      new File(["first"], "first.png", { type: "image/png" }),
      new File(["second"], "second.jpg", { type: "image/jpeg" }),
    ];

    dispatchPaste(files);

    await waitFor(() =>
      expect(Array.from(editor.view.dom.querySelectorAll("img"), (image) => image.getAttribute("src"))).toEqual([
        "attachment:image-1",
        "attachment:image-2",
      ]),
    );
    expect(stored).toEqual(files);
  });

  it("inserts nothing when the image cannot be stored", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    addImage.mockRejectedValueOnce(new Error("Disk full"));
    const file = new File(["image"], "note.png", { type: "image/png" });

    dispatchPaste([file]);

    await waitFor(() => expect(error).toHaveBeenCalledWith("Could not paste images:", expect.any(Error)));
    expect(editor.view.dom.querySelector("img")).toBeNull();
  });

  it("replaces selected text with the pasted images", async () => {
    editor.commands.setContent("<p>Replace this</p>");
    editor.commands.selectAll();
    const file = new File(["image"], "note.png", { type: "image/png" });
    dispatchPaste([file]);

    await waitFor(() => {
      expect(editor.view.dom.querySelector("img")).not.toBeNull();
    });
    expect(editor.getText()).not.toContain("Replace this");
  });
});
