import { Button, ConfirmNoteDeletion } from "@components";
import { useNoteImages } from "@app/hooks/use-note-images.hook";
import { useNotesService } from "@app/providers/notes.provider";
import type { Note } from "@modules/notes";
import { createEditorExtensions, hasNoteContent } from "@modules/rich-text";
import type { JSONContent } from "@tiptap/react";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import { useEffect, useState } from "react";
import { useTab } from "@app/providers/active-tab.provider";
import { useEditorStyle } from "@hooks/use-editor-appearance.hook";
import { ExitFocusButton } from "./components/focus-mode/exit-focus-button";
import { useFocusMode } from "./components/focus-mode/use-focus-mode.hook";
import { MenuBar } from "./components/menu-bar/menu-bar";
import { SlashCommands } from "./components/slash-command/slash-command";
import { centerCaretInTypewriterMode } from "./components/typewriter-mode/center-caret";
import { useTypewriterMode } from "./components/typewriter-mode/use-typewriter-mode.hook";
import { useNoteEditing } from "./hooks/use-note-editing.hook";
import { createPasteHandler } from "./utils/paste-handler";

const emptyDocument: JSONContent = { type: "doc", content: [{ type: "paragraph" }] };

type NoteEditorViewProps = {
  /** The note to edit. `undefined` means a new note. The first edit creates it. */
  readonly note: Note | undefined;
  readonly autofocus: boolean;
  readonly onDeleted: () => void;
};

function NoteEditorView({ note, autofocus, onDeleted }: NoteEditorViewProps) {
  const editing = useNoteEditing(note);
  const notes = useNotesService();
  const images = useNoteImages();
  const [paste] = useState(() => createPasteHandler(notes.attachments.add));
  const [content] = useState(() => note?.noteContent ?? emptyDocument);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const {
    state: { focusMode },
  } = useTab();
  const editorStyle = useEditorStyle();

  const caretGap = focusMode ? 40 : 16;
  const editor = useEditor({
    extensions: [...createEditorExtensions({ imageView: images.imageView }), SlashCommands],
    content,
    autofocus,
    editorProps: {
      handleDOMEvents: {
        paste,
      },
      scrollMargin: caretGap,
      scrollThreshold: caretGap,
      handleScrollToSelection: centerCaretInTypewriterMode,
    },
    onUpdate: ({ editor: updatedEditor }) => editing.save(updatedEditor.getJSON()),
  });

  const shortcutsEnabled = !confirmingDelete;
  const setFocusMode = useFocusMode(editor, shortcutsEnabled);
  const typewriterMode = useTypewriterMode(editor, shortcutsEnabled);

  const isEmpty = useEditorState({ editor, selector: ({ editor: current }) => current?.isEmpty ?? true });

  const deleteOpenNote = () => {
    setConfirmingDelete(false);
    if (!editor || !editor.isEditable) return;
    editor.setEditable(false, false);
    editing.remove(editor.getJSON(), {
      onSuccess: onDeleted,
      onFailure: () => {
        if (!editor.isDestroyed) editor.setEditable(true, false);
      },
    });
  };

  const saveCopy = () => {
    if (!editor || !hasNoteContent(editor.getJSON())) return;
    editing.saveCopy(editor.getJSON());
  };

  return (
    <div className="flex h-full flex-col">
      {confirmingDelete ? (
        <ConfirmNoteDeletion
          onConfirmHandler={deleteOpenNote}
          onDeclineHandler={() => {
            setConfirmingDelete(false);
            editor?.commands.focus();
          }}
        />
      ) : null}
      {editor && !focusMode && (
        <MenuBar
          editor={editor}
          onDelete={() => setConfirmingDelete(true)}
          onEnterFocusMode={() => setFocusMode(true)}
          typewriterMode={typewriterMode}
          canDelete={editing.noteId !== null || !isEmpty}
          embedImages={images.embedImages}
          readImage={notes.attachments.read}
        />
      )}
      {editing.feedback?.kind === "error" ? (
        <div role="alert">
          {editing.feedback.message}
          <Button onClick={() => editor && editing.save(editor.getJSON())}>Retry save</Button>
          <Button onClick={saveCopy}>Save a copy</Button>
        </div>
      ) : null}
      {editing.feedback?.kind === "success" ? <output>{editing.feedback.message}</output> : null}
      <EditorContent
        editor={editor}
        className="note-editor text-body"
        data-typewriter={typewriterMode.on || undefined}
        style={editorStyle}
      />
      {focusMode ? <ExitFocusButton onExit={() => setFocusMode(false)} /> : null}
    </div>
  );
}

type Opened = { readonly note: Note | undefined; readonly generation: number };

const NoteEditor = () => {
  const notes = useNotesService();
  const [opened, setOpened] = useState<Opened | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    notes.noteToOpen().then(
      (note) => {
        if (active) setOpened({ note, generation: 0 });
      },
      (error_: unknown) => {
        if (active) setError(error_ instanceof Error ? error_.message : "Cannot load notes.");
      },
    );
    return () => {
      active = false;
    };
  }, [notes]);
  if (error) return <div role="alert">{error}</div>;
  if (!opened) return <output>Loading notes…</output>;
  return (
    <NoteEditorView
      key={opened.note?.id ?? `new-${opened.generation}`}
      note={opened.note}
      autofocus={opened.generation > 0}
      onDeleted={() => setOpened((current) => ({ note: undefined, generation: (current?.generation ?? 0) + 1 }))}
    />
  );
};
export default NoteEditor;
