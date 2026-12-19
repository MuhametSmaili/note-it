import { attachmentIds } from "../../rich-text";
import { isRecord } from "./codec";

/** One stored image. A note refers to it with the `src` `attachment:<id>`. */
export type Attachment = {
  readonly id: string;
  readonly type: string;
  readonly size: number;
  readonly createdAt: number;
  readonly blob: Blob;
};

/**
 * The time that an image stays after the last note stops using it. During this time, undo can show the image again.
 * After a note is deleted, its images do not wait.
 */
export const attachmentGracePeriod = 24 * 60 * 60 * 1000;

/** The attachments that a write starts to use and stops using. Values can be notes or records that are not valid. */
export function referenceChanges(previous: unknown, next: unknown) {
  const before = attachmentIds(previous);
  const after = attachmentIds(next);
  return {
    added: [...after].filter((id) => !before.has(id)),
    removed: [...before].filter((id) => !after.has(id)),
  };
}

/**
 * Sort the unused-attachment marks. `referenced` contains the attachments of all stored records.
 * An attachment that a record uses again only loses its mark. Other attachments are deleted after the grace period.
 */
export function collectAttachments(
  orphans: readonly (readonly [id: string, since: number])[],
  referenced: ReadonlySet<string>,
  now: number,
) {
  const used: string[] = [];
  const expired: string[] = [];
  for (const [id, since] of orphans) {
    if (referenced.has(id)) used.push(id);
    else if (now - since >= attachmentGracePeriod) expired.push(id);
  }
  return { used, expired };
}

/** The `since` value of an attachment that cleanup deletes on its next run. */
export const removeNow = Number.NEGATIVE_INFINITY;

/** Validate a stored attachment. Return `undefined` for a missing or damaged record. */
export function readAttachment(value: unknown): Attachment | undefined {
  if (!isRecord(value)) return undefined;
  const { id, type, size, createdAt, blob } = value;
  if (typeof id !== "string" || typeof type !== "string" || typeof size !== "number" || typeof createdAt !== "number")
    return undefined;
  return blob instanceof Blob ? { id, type, size, createdAt, blob } : undefined;
}

export function readAttachmentBlob(value: unknown): Blob {
  if (!(value instanceof Blob) || !value.type.startsWith("image/")) throw new Error("Only images can be attached.");
  return value;
}
