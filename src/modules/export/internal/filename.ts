/** File systems reject control characters, and some reject these symbols. Spaces of all kinds become one space. */
const invalidCharacters = /[\p{Cc}\s<>:"/\\|?*]+/gu;
const reservedName = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?=\.|$)/i;
/** File systems allow 255 bytes. Keep space for a number and an extension. */
const maximumBytes = 200;
const fallbackName = "Untitled note";

const trimName = (name: string): string => name.replaceAll(/(?:^[.\s]+)|(?:[.\s]+$)/g, "");

function limitBytes(name: string): string {
  const bytes = new Uint8Array(maximumBytes);

  return name.slice(0, new TextEncoder().encodeInto(name, bytes).read);
}

/** Make a file name from a note title. Keep Unicode and remove characters that file systems reject. */
export function safeName(title: string): string {
  const cleaned = trimName(title.normalize("NFC").replaceAll(invalidCharacters, " "));
  const limited = trimName(limitBytes(Array.from(cleaned).slice(0, 80).join("")));

  return limited.replace(reservedName, "$&_") || fallbackName;
}

/** Add a number to repeated names. File systems often compare names without case. */
export function uniqueNames(names: readonly string[]): string[] {
  const used = new Set<string>();
  const lastNumbers = new Map<string, number>();

  return names.map((name) => {
    const key = name.toLowerCase();
    let number = lastNumbers.get(key) ?? 1;
    let candidate = number === 1 ? name : `${name} (${number})`;

    while (used.has(candidate.toLowerCase())) {
      number += 1;
      candidate = `${name} (${number})`;
    }

    lastNumbers.set(key, number);
    used.add(candidate.toLowerCase());

    return candidate;
  });
}
