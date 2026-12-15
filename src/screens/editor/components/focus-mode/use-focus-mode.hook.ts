import { flushSync } from "react-dom";
import type { Editor } from "@tiptap/react";
import { useTab } from "@app/providers/active-tab.provider";
import { useKeyDown } from "../../hooks/use-key-down.hook";
import { useShortcut } from "../../hooks/use-shortcut.hook";
import type { Shortcut } from "../../utils/shortcut";
import { isSlashMenuOpen } from "../slash-command/slash-command";

export const focusModeShortcut: Shortcut = { letter: "F", shift: true };

export function useFocusMode(editor: Editor | null) {
  const {
    dispatch,
    state: { focusMode },
  } = useTab();

  const setFocusMode = (on: boolean) => {
    flushSync(() => dispatch({ type: "FOCUS_MODE", payload: on }));
    editor?.chain().focus().scrollIntoView().run();
  };

  useShortcut(focusModeShortcut, () => setFocusMode(!focusMode));
  useKeyDown((event) => {
    if (!focusMode || event.key !== "Escape" || event.isComposing) return;
    if (!(editor && isSlashMenuOpen(editor))) setFocusMode(false);
  });

  return setFocusMode;
}
