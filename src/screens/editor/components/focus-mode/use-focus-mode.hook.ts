import { flushSync } from "react-dom";
import type { Editor } from "@tiptap/react";
import { useTab } from "@app/providers/active-tab.provider";
import { useKeyDown } from "../../hooks/use-key-down.hook";
import { useShortcut } from "../../hooks/use-shortcut.hook";
import { focusModeShortcut } from "../../utils/shortcut";
import { isSlashMenuOpen } from "../slash-command/slash-command";

export function useFocusMode(editor: Editor | null, shortcutEnabled: boolean) {
  const {
    dispatch,
    state: { focusMode },
  } = useTab();

  const setFocusMode = (on: boolean) => {
    flushSync(() => dispatch({ type: "FOCUS_MODE", payload: on }));
    editor?.chain().focus().scrollIntoView().run();
  };

  useShortcut(focusModeShortcut, () => setFocusMode(!focusMode), shortcutEnabled);
  useKeyDown((event) => {
    if (!focusMode || event.key !== "Escape" || event.isComposing) return;
    if (!(editor && isSlashMenuOpen(editor))) setFocusMode(false);
  });

  return setFocusMode;
}
