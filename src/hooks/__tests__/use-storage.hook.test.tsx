import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import type { LocalStorage, LocalSettings } from "@utils/storage";
import type { useStorage as UseStorage } from "../use-storage.hook";
import type { StorageChanges } from "@platform/extension";

type ChangeListener = (changes: StorageChanges, area: string) => void;
const listeners = new Set<ChangeListener>();
const get = vi.fn<(key: keyof LocalStorage) => Promise<Partial<LocalStorage>>>();
const set = vi.fn<(values: Partial<LocalStorage>) => Promise<void>>();
const remove = vi.fn<(key: string) => Promise<void>>();
let useStorage: typeof UseStorage;
const settings: LocalSettings = { theme: "midnight", windowType: "window" };

vi.mock("@platform/extension", () => ({
  platform: {
    storage: {
      read: get,
      write: set,
      remove,
      subscribe: (listener: ChangeListener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    },
  },
}));

beforeEach(async () => {
  vi.resetModules();
  get.mockReset().mockResolvedValue({});
  set.mockReset().mockResolvedValue(undefined);
  remove.mockReset().mockResolvedValue(undefined);
  listeners.clear();
  ({ useStorage } = await import("../use-storage.hook"));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("publishes the initial read and releases StrictMode subscriptions", async () => {
  get.mockResolvedValue({ settings });

  const { result, unmount } = renderHook(() => useStorage("settings"), { wrapper: StrictMode });

  await waitFor(() => expect(result.current[0]).toEqual(settings));
  expect(listeners.size).toBe(1);
  unmount();
  expect(listeners.size).toBe(0);
});

it("provides default settings when storage is empty", async () => {
  const { result } = renderHook(() => useStorage("settings"));

  await waitFor(() => expect(get).toHaveBeenCalled());
  expect(result.current[0]).toEqual({ theme: "system", windowType: "popup" });
});

it("ignores changes from other storage areas", async () => {
  get.mockResolvedValue({ settings });
  const { result } = renderHook(() => useStorage("settings"));
  await waitFor(() => expect(result.current[0]).toEqual(settings));
  get.mockClear();

  act(() => listeners.forEach((listener) => listener({ settings: { newValue: {} } }, "sync")));

  expect(get).not.toHaveBeenCalled();
  expect(result.current[0]).toEqual(settings);
});

it("keeps a newer local change when the initial read resolves late", async () => {
  const initial = Promise.withResolvers<Partial<LocalStorage>>();
  get.mockReturnValueOnce(initial.promise);
  const { result } = renderHook(() => useStorage("settings"));
  get.mockResolvedValue({ settings });

  await act(async () => {
    listeners.forEach((listener) => listener({ settings: { newValue: settings } }, "local"));
  });
  await act(async () => initial.resolve({ settings: { theme: "dusk" } }));

  expect(result.current[0]).toEqual(settings);
});

it("shows a write to all subscribers before storage finishes", async () => {
  const pending = Promise.withResolvers<void>();
  set.mockReturnValue(pending.promise);
  const { result } = renderHook(() => [useStorage("settings"), useStorage("settings")] as const);

  let writing = Promise.resolve();
  act(() => {
    writing = result.current[0][1](settings);
  });
  expect(result.current[0][0]).toEqual(settings);
  expect(result.current[1][0]).toEqual(settings);

  await act(async () => {
    pending.resolve();
    await writing;
  });
  expect(result.current[0][0]).toEqual(settings);
});

it("keeps both changes when the second starts before the first write finishes", async () => {
  get.mockResolvedValue({ settings });
  const first = Promise.withResolvers<void>();
  set.mockReturnValueOnce(first.promise);
  const { result } = renderHook(() => useStorage("settings"));
  await waitFor(() => expect(result.current[0]).toEqual(settings));

  let writes: Promise<void>[] = [];
  act(() => {
    writes = [
      result.current[1]((current) => ({ ...current, editorFontSize: 17 })),
      result.current[1]((current) => ({ ...current, editorFont: "serif" })),
    ];
  });
  expect(result.current[0]).toEqual({ ...settings, editorFontSize: 17, editorFont: "serif" });
  await act(async () => {});
  expect(set).toHaveBeenCalledTimes(1);

  await act(async () => {
    first.resolve();
    await Promise.all(writes);
  });

  expect(set).toHaveBeenLastCalledWith({ settings: { ...settings, editorFontSize: 17, editorFont: "serif" } });
  expect(result.current[0]).toEqual({ ...settings, editorFontSize: 17, editorFont: "serif" });
});

it("propagates write failures and preserves the stored snapshot", async () => {
  get.mockResolvedValue({ settings });
  const failure = new Error("Storage quota exceeded");
  set.mockRejectedValue(failure);
  const { result } = renderHook(() => useStorage("settings"));
  await waitFor(() => expect(result.current[0]).toEqual(settings));

  await act(async () => {
    await expect(result.current[1]({ theme: "dusk" })).rejects.toThrow(failure);
  });
  expect(result.current[0]).toEqual(settings);
});

it("goes back to the last change that saved when two quick changes after it fail", async () => {
  get.mockResolvedValue({ settings });
  const { result } = renderHook(() => useStorage("settings"));
  await waitFor(() => expect(result.current[0]).toEqual(settings));
  await act(() => result.current[1]((current) => ({ ...current, editorFontSize: 17 })));
  set.mockRejectedValue(new Error("Storage quota exceeded"));

  await act(async () => {
    await Promise.allSettled([
      result.current[1]((current) => ({ ...current, editorFont: "serif" })),
      result.current[1]((current) => ({ ...current, lineSpacing: 2 })),
    ]);
  });

  expect(result.current[0]).toEqual({ ...settings, editorFontSize: 17 });
});

it("reports initial read failures without an unhandled rejection", async () => {
  const failure = new Error("Storage unavailable");
  get.mockRejectedValue(failure);
  const report = vi.spyOn(console, "error").mockImplementation(() => {});

  renderHook(() => useStorage("settings"));

  await waitFor(() => expect(report).toHaveBeenCalledWith("Cannot load stored value:", failure));
});
