import type { Zippable } from "fflate";
import { strToU8, zipSync } from "fflate";
import { attachmentIdOf, inlineImageBlob, readNoteDocument } from "@modules/rich-text";
import { safeName, uniqueNames } from "./filename";
import { packagedImageSources, renderMarkdown } from "./markdown";
import type { ExportImageReader, MarkdownArchive, MarkdownArchiveOptions } from "./model";

const assetsFolder = "assets";
const imageExtensions = new Map([
  ["jpeg", "jpg"],
  ["svg+xml", "svg"],
  ["x-icon", "ico"],
  ["vnd.microsoft.icon", "ico"],
]);

function imageExtension(type: string): string {
  const subtype = /^image\/([\w.+-]+)/.exec(type.toLowerCase())?.[1] ?? "png";
  return imageExtensions.get(subtype) ?? subtype.replaceAll(/[^a-z0-9]+/g, "-");
}

const twoDigits = (value: number): string => String(value).padStart(2, "0");

/** Name the archive by its local date and time, as `noteit-2026-12-26-14-05.zip`, so several exports a day differ. */
function archiveFilename(date: Date): string {
  const day = [date.getMonth() + 1, date.getDate(), date.getHours(), date.getMinutes()].map(twoDigits).join("-");

  return `noteit-${date.getFullYear()}-${day}.zip`;
}

type ImageFile = { readonly path: string; readonly bytes: Uint8Array };

/**
 * Read each image one time. A missing image, or a stored image that cannot be read, gives `null`. An error of
 * `readImage` itself rejects the export.
 */
async function readImages(
  sources: ReadonlySet<string>,
  readImage: ExportImageReader,
): Promise<Map<string, ImageFile | null>> {
  const files = await Promise.all(
    [...sources].map(async (src, index): Promise<[string, ImageFile | null]> => {
      const id = attachmentIdOf(src);
      const blob = id === undefined ? inlineImageBlob(src) : await readImage(src);
      if (!blob) return [src, null];

      const bytes = await blob.arrayBuffer().then(
        (buffer) => new Uint8Array(buffer),
        (error: unknown) => {
          console.warn("Cannot read image for export:", src, error);
          return null;
        },
      );
      if (!bytes) return [src, null];

      const name = id ?? `inline-${index + 1}`;
      return [src, { path: `${assetsFolder}/${name}.${imageExtension(blob.type)}`, bytes }];
    }),
  );

  return new Map(files);
}

/**
 * Build one ZIP archive. The Markdown files are at the top level and all images are in `assets/`.
 * Notes that show the same image share one file. Images are stored as they are, because they are already compressed.
 */
export async function createMarkdownArchive({
  notes,
  readImage,
  date,
}: MarkdownArchiveOptions): Promise<MarkdownArchive> {
  if (notes.length === 0) throw new Error("Choose at least one note to export.");

  const documents = notes.map((note) => readNoteDocument(note.content));
  const names = uniqueNames(notes.map((note) => safeName(note.title)));
  const images = await readImages(new Set(documents.flatMap((item) => [...packagedImageSources(item)])), readImage);

  const files: Zippable = {};
  for (const [index, document] of documents.entries()) {
    const markdown = renderMarkdown(document, (src) => {
      const image = images.get(src);

      return image ? image.path : image;
    });
    files[`${names[index]}.md`] = strToU8(markdown);
  }

  for (const image of images.values()) if (image) files[image.path] = [image.bytes, { level: 0 }];

  return { filename: archiveFilename(date), blob: new Blob([zipSync(files)], { type: "application/zip" }) };
}
