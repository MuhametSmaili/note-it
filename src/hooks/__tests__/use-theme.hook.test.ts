import { act, renderHook } from "@testing-library/react";
import { resolveTheme, usePrefersDark } from "../use-theme.hook";

test.each([
  ["sepia", true, "sepia"],
  ["midnight", false, "midnight"],
  ["system", true, "midnight"],
  ["system", false, "white"],
  ["dark", true, "midnight"],
  ["dim", false, "white"],
  ["Midnight", false, "white"],
  [undefined, true, "midnight"],
])("resolves %s with a dark system %s to %s", (theme, systemIsDark, applied) => {
  expect(resolveTheme(theme, systemIsDark)).toBe(applied);
});

test("follows changes to the system colour scheme", () => {
  const listeners = new Set<() => void>();
  let matches = false;
  vi.stubGlobal("matchMedia", (query: string) => ({
    get matches() {
      return matches;
    },
    media: query,
    addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
  }));
  const { result, unmount } = renderHook(() => usePrefersDark());
  expect(result.current).toBe(false);

  act(() => {
    matches = true;
    listeners.forEach((listener) => listener());
  });

  expect(result.current).toBe(true);
  unmount();
  expect(listeners.size).toBe(0);
  vi.unstubAllGlobals();
});
