declare global {
  var noteItTestStorage: {
    /** The stored note records, in collection order. */
    notes: () => Promise<Array<Record<string, unknown>>>;
    reset: () => Promise<void>;
  };
}

/** Add storage probes to the browser. The Chrome and Firefox drivers use the same probes. */
export function installNotesStorage() {
  // oxlint-disable-next-line unicorn/consistent-function-scoping -- The browser drivers serialize this function with its helpers.
  const result = <T,>(request: EventTarget & { readonly result: T; readonly error: DOMException | null }) =>
    new Promise<T>((resolve, reject) => {
      request.addEventListener("success", () => resolve(request.result), {
        once: true,
      });
      request.addEventListener("error", () => reject(request.error ?? new Error("Storage probe failed.")), {
        once: true,
      });
    });
  const open = () => result(indexedDB.open("note-it"));
  globalThis.noteItTestStorage = {
    notes: async () => {
      const db = await open();
      try {
        if (!db.objectStoreNames.contains("notes")) return [];
        const values: unknown = await result<unknown>(db.transaction("notes").objectStore("notes").getAll());
        if (!Array.isArray(values)) throw new Error("Invalid notes.");
        const records = values.filter(
          (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null,
        );
        // oxlint-disable-next-line unicorn/consistent-function-scoping -- The browser drivers serialize this function with its helpers.
        const order = (value: Record<string, unknown>) => (typeof value.sortKey === "number" ? value.sortKey : 0);
        return records.toSorted((a, b) => order(a) - order(b));
      } finally {
        db.close();
      }
    },
    reset: async () => {
      await result(indexedDB.deleteDatabase("note-it"));
      const channel = new BroadcastChannel("note-it:notes");
      // oxlint-disable-next-line unicorn/require-post-message-target-origin -- BroadcastChannel has no targetOrigin argument.
      channel.postMessage({ kind: "all" });
      channel.close();
    },
  };
}
