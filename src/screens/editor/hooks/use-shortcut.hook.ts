import type { Shortcut } from "../utils/shortcut";
import { matchesShortcut } from "../utils/shortcut";
import { useKeyDown } from "./use-key-down.hook";

export function useShortcut(shortcut: Shortcut, onPress: () => void, enabled = true) {
  useKeyDown((event) => {
    if (!enabled || !matchesShortcut(event, shortcut)) return;
    event.preventDefault();
    if (!event.repeat) onPress();
  });
}
