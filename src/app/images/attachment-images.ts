import type { NodeViewRenderer } from "@tiptap/core";
import type { Node as DocumentNode } from "@tiptap/pm/model";
import { attachmentIdOf, attachmentIds, attachmentSource, replaceImageSources } from "@modules/rich-text";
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

/**
 * Show stored images in editors and previews. The document keeps the `attachment:<id>` source.
 * Each shown image gets a temporary `blob:` URL. The URL is released when the image leaves the view.
 */
export function createAttachmentImages(read: (src: string) => Promise<Blob | undefined>) {
  const imageView: NodeViewRenderer = ({ node, HTMLAttributes }) => {
    const image = document.createElement("img");
    const src = typeof node.attrs.src === "string" ? node.attrs.src : "";
    let url: string | undefined;
    let destroyed = false;
    for (const [name, value] of Object.entries(HTMLAttributes))
      if (value !== null && value !== undefined && name !== "src") image.setAttribute(name, String(value));

    if (attachmentIdOf(src) === undefined) {
      if (src) image.src = src;
    } else {
      read(src).then(
        (blob) => {
          if (destroyed) return;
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
    }

    return {
      dom: image,
      update: (updated: DocumentNode) => updated.type === node.type && sameAttributes(updated.attrs, node.attrs),
      destroy: () => {
        destroyed = true;
        if (url) URL.revokeObjectURL(url);
      },
    };
  };

  return { imageView, embedImages: (html: string) => embedImages(html, read) };
}

export type AttachmentImages = ReturnType<typeof createAttachmentImages>;
