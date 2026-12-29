import type { LocalStorage } from "@utils/storage";
import { defaultSettings, localStorage } from "@utils/storage";
import { useCallback, useSyncExternalStore } from "react";
import { platform } from "@platform/extension";

type StorageChange<T> = T | ((current: T) => T);

const cache: LocalStorage = { settings: defaultSettings };
const saved: LocalStorage = { settings: defaultSettings };
const listeners = new Map<keyof LocalStorage, Set<() => void>>();
const revisions = new Map<keyof LocalStorage, number>();
const writes = new Map<keyof LocalStorage, Promise<void>>();

const publish = <K extends keyof LocalStorage>(key: K, value: LocalStorage[K]) => {
  revisions.set(key, (revisions.get(key) ?? 0) + 1);
  cache[key] = value;
  listeners.get(key)?.forEach((listener) => listener());
};

const publishSaved = <K extends keyof LocalStorage>(key: K, value: LocalStorage[K]) => {
  saved[key] = value;
  publish(key, value);
};

const refresh = async (key: keyof LocalStorage, isActive: () => boolean) => {
  const revision = revisions.get(key);
  const value = await localStorage.get(key);
  if (isActive() && revisions.get(key) === revision && !writes.has(key)) publishSaved(key, value);
};

const write = <K extends keyof LocalStorage>(key: K, value: LocalStorage[K]) => {
  const writing = (writes.get(key) ?? Promise.resolve())
    .catch(() => undefined)
    .then(() => localStorage.set(key, value));
  writes.set(key, writing);
  return writing.finally(() => {
    if (writes.get(key) === writing) writes.delete(key);
  });
};

const subscribeToStorage = (key: keyof LocalStorage, callback: () => void) => {
  const subscribers = listeners.get(key) ?? new Set<() => void>();
  subscribers.add(callback);
  listeners.set(key, subscribers);
  let active = true;
  const reload = () => {
    refresh(key, () => active).catch((error: unknown) => console.error("Cannot load stored value:", error));
  };
  const unsubscribe = platform.storage.subscribe((changes, area) => {
    if (area === "local" && key in changes) {
      revisions.set(key, (revisions.get(key) ?? 0) + 1);
      reload();
    }
  });
  reload();
  return () => {
    active = false;
    subscribers.delete(callback);
    if (subscribers.size === 0) listeners.delete(key);
    unsubscribe();
  };
};

export function useStorage<K extends keyof LocalStorage>(
  key: K,
  defaultValue?: LocalStorage[K],
): [LocalStorage[K], (change: StorageChange<LocalStorage[K]>) => Promise<void>] {
  const subscribe = useCallback((callback: () => void) => subscribeToStorage(key, callback), [key]);
  const getSnapshot = useCallback(() => cache[key] ?? defaultValue ?? cache[key], [key, defaultValue]);
  const value = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const setValue = useCallback(
    async (change: StorageChange<LocalStorage[K]>) => {
      const next = typeof change === "function" ? change(cache[key]) : change;
      publish(key, next);
      try {
        await write(key, next);
        saved[key] = next;
      } catch (error) {
        if (cache[key] === next) publish(key, saved[key]);
        throw error;
      }
    },
    [key],
  );

  return [value, setValue];
}

export async function preloadSettings(): Promise<void> {
  try {
    publishSaved("settings", await localStorage.get("settings"));
  } catch (error) {
    console.error("Cannot load settings:", error);
  }
}
