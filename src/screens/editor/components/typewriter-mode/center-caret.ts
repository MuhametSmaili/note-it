import type { EditorView } from "@tiptap/pm/view";

export const centerCaretInTypewriterMode = (view: EditorView) => {
  if (!view.dom.closest("[data-typewriter]")) return false;
  const note = view.dom.getBoundingClientRect();
  const caret = view.coordsAtPos(view.state.selection.head);
  view.dom.scrollTop += (caret.top + caret.bottom - note.top - note.bottom) / 2;
  return true;
};
