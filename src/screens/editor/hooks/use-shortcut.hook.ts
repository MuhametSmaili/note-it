import type { Shortcut } from "../utils/shortcut";
import { matchesShortcut } from "../utils/shortcut";
import { useKeyDown } from "./use-key-down.hook";

export function useShortcut(shortcut: Shortcut, onPress: () => void) {
  useKeyDown((event) => {
    if (!matchesShortcut(event, shortcut)) return;
    event.preventDefault();
    if (!event.repeat) onPress();
  });
}
