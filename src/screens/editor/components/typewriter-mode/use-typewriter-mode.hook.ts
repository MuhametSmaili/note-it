import { flushSync } from "react-dom";
import type { Editor } from "@tiptap/react";
import { useStorage } from "@hooks/use-storage.hook";
import type { LocalSettings } from "@utils/storage";
import { useShortcut } from "../../hooks/use-shortcut.hook";
import { typewriterModeShortcut } from "../../utils/shortcut";

export type TypewriterMode = { readonly on: boolean; readonly toggle: () => void };

const toggleTypewriterSetting = (settings: LocalSettings): LocalSettings => ({
  ...settings,
  typewriterMode: settings.typewriterMode !== true,
});

export function useTypewriterMode(editor: Editor | null, shortcutEnabled: boolean) {
  const [settings, setSettings] = useStorage("settings");

  const toggle = () => {
    flushSync(() => {
      setSettings(toggleTypewriterSetting).catch((error: unknown) => {
        console.error("Cannot save typewriter mode:", error);
      });
    });
    editor?.chain().focus().scrollIntoView().run();
  };

  useShortcut(typewriterModeShortcut, toggle, shortcutEnabled);

  return { on: settings.typewriterMode === true, toggle } satisfies TypewriterMode;
}
