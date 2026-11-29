import { useStorage } from "@hooks/use-storage.hook";
import { defaultSettings, isTheme } from "@utils/storage";
import type { Theme } from "@utils/storage";
import { useSyncExternalStore } from "react";

export type AppliedTheme = Exclude<Theme, "system">;

const darkQuery = "(prefers-color-scheme: dark)";

const subscribeToColorScheme = (callback: () => void) => {
  const media = window.matchMedia(darkQuery);
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
};

const getPrefersDark = () => window.matchMedia(darkQuery).matches;

export function usePrefersDark(): boolean {
  return useSyncExternalStore(subscribeToColorScheme, getPrefersDark);
}

export function chosenTheme(theme: unknown): Theme {
  return isTheme(theme) ? theme : defaultSettings.theme;
}

export function resolveTheme(theme: unknown, systemIsDark: boolean): AppliedTheme {
  const chosen = chosenTheme(theme);
  if (chosen === "system") return systemIsDark ? "midnight" : "white";
  return chosen;
}

export function useTheme(): AppliedTheme {
  const [settings] = useStorage("settings");
  return resolveTheme(settings.theme, usePrefersDark());
}
