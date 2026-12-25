import type { NoteContent } from "@modules/rich-text";

/** A note to render as Markdown. The title names its Markdown file in the archive. */
export type MarkdownExportNote = {
  readonly title: string;
  readonly content: NoteContent;
};

/** Read the image of a stored image source. Resolve `undefined` when the image is missing. */
export type ExportImageReader = (src: string) => Promise<Blob | undefined>;

export type MarkdownArchive = {
  /** The archive file name, including `.zip`. */
  readonly filename: string;
  readonly blob: Blob;
};

export type MarkdownArchiveOptions = {
  readonly notes: readonly MarkdownExportNote[];
  readonly readImage: ExportImageReader;
  /** The archive name without `.zip`. Defaults to the note title, or `notes` for several notes. */
  readonly name?: string;
};
