import type { NodeViewRenderer } from "@tiptap/core";
import type { Node as DocumentNode } from "@tiptap/pm/model";
import {
  attachmentIdOf,
  attachmentIds,
  attachmentSource,
  previewAttachmentAttribute,
  replaceImageSources,
} from "@modules/rich-text";
import { blobToBase64 } from "@utils/image";

type Attributes = Record<string, unknown>;

const sameAttributes = (left: Attributes, right: Attributes) =>
  Object.keys({ ...left, ...right }).every((key) => left[key] === right[key]);

/** Replace the attachment sources in HTML with the image data. Use it before HTML leaves the extension. */
async function embedImages(html: string, read: (src: string) => Promise<Blob | undefined>) {
  const sources = [...attachmentIds(html)].map(attachmentSource);
  const blobs = await Promise.all(sources.map(read));
  const dataUrls = await Promise.all(blobs.map((blob) => (blob ? blobToBase64(blob) : Promise.resolve(undefined))));
  const bySource = new Map(sources.map((src, index) => [src, dataUrls[index]]));
  return replaceImageSources(html, (src) => bySource.get(src));
}

type ReadImage = (src: string) => Promise<Blob | undefined>;

/** Load a stored image into `image` with a temporary `blob:` URL. The returned function releases the URL. */
function showStoredImage(image: HTMLImageElement, src: string, read: ReadImage) {
  let url: string | undefined;
  let released = false;
  read(src).then(
    (blob) => {
      if (released) return;
      if (!blob) {
        image.dataset.missing = "true";
        return;
      }
      url = URL.createObjectURL(blob);
      image.src = url;
    },
    (error: unknown) => {
      image.dataset.missing = "true";
      console.error("Cannot load the image:", error);
    },
  );
  return () => {
    released = true;
    if (url) URL.revokeObjectURL(url);
  };
}

const nothingToRelease = () => undefined;

/** Show an image that is not stored in the extension, such as a data URL. There is nothing to release. */
function showSource(image: HTMLImageElement, src: string) {
  if (src) image.src = src;
  return nothingToRelease;
}

/** Load the stored images of a preview from `renderNoteContent`. The returned function releases their URLs. */
function showPreviewImages(root: ParentNode, read: ReadImage) {
  const releases = Array.from(root.querySelectorAll<HTMLImageElement>(`img[${previewAttachmentAttribute}]`), (image) =>
    showStoredImage(image, image.getAttribute(previewAttachmentAttribute) ?? "", read),
  );
  return () => releases.forEach((release) => release());
}

/**
 * Show stored images in editors and previews. The document keeps the `attachment:<id>` source.
 * Each shown image gets a temporary `blob:` URL. The URL is released when the image leaves the view.
 */
export function createAttachmentImages(read: ReadImage) {
  const imageView: NodeViewRenderer = ({ node, HTMLAttributes }) => {
    const image = document.createElement("img");
    const src = typeof node.attrs.src === "string" ? node.attrs.src : "";
    for (const [name, value] of Object.entries(HTMLAttributes))
      if (value !== null && value !== undefined && name !== "src") image.setAttribute(name, String(value));

    const release = attachmentIdOf(src) === undefined ? showSource(image, src) : showStoredImage(image, src, read);

    return {
      dom: image,
      update: (updated: DocumentNode) => updated.type === node.type && sameAttributes(updated.attrs, node.attrs),
      destroy: () => release(),
    };
  };

  return {
    imageView,
    showPreviewImages: (root: ParentNode) => showPreviewImages(root, read),
    embedImages: (html: string) => embedImages(html, read),
  };
}

export type AttachmentImages = ReturnType<typeof createAttachmentImages>;
