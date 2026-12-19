import type { EditorAppearance } from "./editor-appearance";
import type { Screenshot } from "./types/screenshot";
import { platform } from "@platform/extension";

export const themes = ["white", "sepia", "dusk", "midnight", "black", "system"] as const;

export type Theme = (typeof themes)[number];

export function isTheme(value: unknown): value is Theme {
  return themes.some((theme) => theme === value);
}

export type LocalSettings = Partial<EditorAppearance> & {
  theme: Theme;
  windowType?: "popup" | "window";
  typewriterMode?: boolean;
};

/** The note that the editor opens next on this device. `noteId: null` means a new, empty note. */
export type LastOpenedNote = { readonly noteId: string | null };

export interface LocalStorage {
  screenshot?: Screenshot;
  settings: LocalSettings;
  activeWindow?: Array<{ windowId: number }>;
  lastOpenedNote?: LastOpenedNote;
}

export const defaultSettings: LocalSettings = { theme: "system", windowType: "popup" };

export class Storage<T extends object> {
  constructor(
    private readonly storageArea: Pick<typeof platform.storage, "read" | "write" | "remove">,
    private readonly defaults: T,
  ) {}

  async set<K extends keyof T>(key: K, value: T[K]): Promise<void> {
    if (value === undefined) {
      await this.remove(key);
    } else {
      await this.storageArea.write({ [key]: value });
    }
  }

  async get<K extends keyof T>(key: K): Promise<T[K]> {
    const result = await this.storageArea.read<Partial<T>>(key);
    return result[key] ?? this.defaults[key];
  }

  async remove(key: keyof T): Promise<void> {
    await this.storageArea.remove(String(key));
  }
}

export const localStorage = new Storage<LocalStorage>(platform.storage, {
  settings: defaultSettings,
});

export async function setSettings(newSettings: Partial<LocalSettings>): Promise<void> {
  const currentSettings = await localStorage.get("settings");
  await localStorage.set("settings", { ...currentSettings, ...newSettings });
}
