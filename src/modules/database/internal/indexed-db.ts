import { deleteDB, openDB } from "idb";
import type { DBSchema, IDBPDatabase, IDBPTransaction, StoreNames } from "idb";

export type { DBSchema, IDBPDatabase, StoreNames };

/** A transaction on the stores `N`. A read-only transaction has no write methods. */
export type Transaction<
  S extends DBSchema,
  N extends StoreNames<S>,
  M extends "readonly" | "readwrite" | "versionchange",
> = IDBPTransaction<S, N[], M>;

export type UpgradeTransaction<S extends DBSchema> = Transaction<S, StoreNames<S>, "versionchange">;

export type DatabaseDefinition<S extends DBSchema> = {
  readonly name: string;
  readonly version: number;
  /**
   * Change the schema in the upgrade transaction. Await only requests of `transaction`.
   * An error or a rejected promise cancels the upgrade.
   */
  readonly upgrade: (
    database: IDBPDatabase<S>,
    previousVersion: number,
    transaction: UpgradeTransaction<S>,
  ) => void | Promise<void>;
};

type Operation<S extends DBSchema, N extends StoreNames<S>, M extends "readonly" | "readwrite", T> = (
  transaction: Transaction<S, N, M>,
) => Promise<T>;

export type Database<S extends DBSchema> = {
  /** Resolves after the transaction completes. In the operation, await only database requests. */
  read: <N extends StoreNames<S>, T>(names: readonly N[], operation: Operation<S, N, "readonly", T>) => Promise<T>;
  /** Resolves after the commit and rejects after a rollback. In the operation, await only database requests. */
  write: <N extends StoreNames<S>, T>(names: readonly N[], operation: Operation<S, N, "readwrite", T>) => Promise<T>;
};

/** Abort the transaction. If it is already complete, do nothing: its own error shows the failure. */
function abort(transaction: { abort: () => void }) {
  try {
    transaction.abort();
  } catch {
    return;
  }
}

async function open<S extends DBSchema>(definition: DatabaseDefinition<S>) {
  let failure: unknown;
  try {
    return await openDB<S>(definition.name, definition.version, {
      upgrade: (...[database, previousVersion, , transaction]) => {
        transaction.done.catch(() => undefined);
        try {
          const upgrading = definition.upgrade(database, previousVersion, transaction);
          upgrading?.catch((error: unknown) => {
            failure = error;
            abort(transaction);
          });
        } catch (error) {
          failure = error;
          throw error;
        }
      },
    });
  } catch (error) {
    throw failure instanceof Error ? failure : error;
  }
}

async function transact<S extends DBSchema, N extends StoreNames<S>, M extends "readonly" | "readwrite", T>(
  definition: DatabaseDefinition<S>,
  request: { readonly names: readonly N[]; readonly mode: M },
  operation: Operation<S, N, M, T>,
) {
  const database = await open(definition);
  try {
    const transaction = database.transaction([...request.names], request.mode, { durability: "strict" });
    const run = async () => operation(transaction);
    const result = run().catch((error: unknown) => {
      abort(transaction);
      throw error;
    });
    const [value] = await Promise.all([result, transaction.done]);
    return value;
  } finally {
    database.close();
  }
}

/**
 * Create a database handle. Each transaction opens and closes its own connection.
 * Thus, no open connection blocks an upgrade.
 * If an upgrade fails, the previous version stays, and the transaction rejects with the upgrade error.
 */
export function createDatabase<S extends DBSchema>(definition: DatabaseDefinition<S>): Database<S> {
  return {
    read: (names, operation) => transact(definition, { names, mode: "readonly" }, operation),
    write: (names, operation) => transact(definition, { names, mode: "readwrite" }, operation),
  };
}

type UpgradingDatabase = {
  readonly objectStoreNames: DOMStringList;
  deleteObjectStore(name: string): void;
};

/**
 * Delete the object stores that the schema does not use now. Use only in an upgrade.
 * Stores that do not exist are ignored.
 */
export function deleteStores(database: UpgradingDatabase, names: readonly string[]) {
  for (const name of names) if (database.objectStoreNames.contains(name)) database.deleteObjectStore(name);
}

/** Delete a database. If the database does not exist, the promise resolves immediately. */
export const deleteDatabase = (name: string) => deleteDB(name);
