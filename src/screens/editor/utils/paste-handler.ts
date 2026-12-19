import type { EditorView } from "@tiptap/pm/view";
import { Fragment, Slice } from "@tiptap/pm/model";

/**
 * Create the paste handler. It stores pasted image files with `addImage` and inserts references to them.
 * The handler returns true if the clipboard contains image files. Otherwise, the editor processes the data.
 */
export function createPasteHandler(addImage: (image: Blob) => Promise<string>) {
  return (view: EditorView, event: ClipboardEvent): boolean => {
    const images = Array.from(event.clipboardData?.files ?? []).filter((file) => file.type.startsWith("image/"));
    const image = view.state.schema.nodes.image;
    if (images.length === 0 || !image) return false;

    event.preventDefault();
    Promise.all(images.map(addImage))
      .then((sources) => {
        if (view.isDestroyed) return;
        const nodes = sources.map((src) => image.create({ src }));
        view.dispatch(view.state.tr.replaceSelection(new Slice(Fragment.fromArray(nodes), 0, 0)));
      })
      .catch((error: unknown) => console.error("Could not paste images:", error));

    return true;
  };
}
