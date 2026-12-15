export const onMac = /Mac|iPhone|iPad/.test(navigator.userAgent);

export type Shortcut = { readonly letter: string; readonly shift?: boolean; readonly alt?: boolean };

export const focusModeShortcut: Shortcut = { letter: "F", shift: true };

export const shortcutLabel = ({ letter, shift = false, alt = false }: Shortcut) =>
  onMac
    ? `${alt ? "⌥" : ""}${shift ? "⇧" : ""}⌘${letter}`
    : `Ctrl+${shift ? "Shift+" : ""}${alt ? "Alt+" : ""}${letter}`;

export const matchesShortcut = (event: KeyboardEvent, { letter, shift = false, alt = false }: Shortcut) =>
  (onMac ? event.metaKey : event.ctrlKey) &&
  event.shiftKey === shift &&
  event.altKey === alt &&
  event.code === `Key${letter}`;
