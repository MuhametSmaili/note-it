import { flushSync } from "react-dom";
import type { Editor } from "@tiptap/react";
import { useStorage } from "@hooks/use-storage.hook";
import type { LocalSettings } from "@utils/storage";
import { useShortcut } from "../../hooks/use-shortcut.hook";
import type { Shortcut } from "../../utils/shortcut";

export const typewriterModeShortcut: Shortcut = { letter: "T", alt: true };

export type TypewriterMode = { readonly on: boolean; readonly toggle: () => void };

const toggleTypewriterSetting = (settings: LocalSettings): LocalSettings => ({
  ...settings,
  typewriterMode: settings.typewriterMode !== true,
});

export function useTypewriterMode(editor: Editor | null) {
  const [settings, setSettings] = useStorage("settings");

  const toggle = () => {
    flushSync(() => {
      setSettings(toggleTypewriterSetting).catch((error: unknown) => {
        console.error("Cannot save typewriter mode:", error);
      });
    });
    editor?.chain().focus().scrollIntoView().run();
  };

  useShortcut(typewriterModeShortcut, toggle);

  return { on: settings.typewriterMode === true, toggle } satisfies TypewriterMode;
}
