import { Button, ConfirmNoteDeletion } from "@components";
import { notes } from "@app/notes";
import type { Draft, NotesState } from "@modules/notes";
import { createEditorExtensions, hasNoteContent } from "@modules/rich-text";
import type { Editor, JSONContent } from "@tiptap/react";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import { useEffect, useRef, useState } from "react";
import { useTab } from "@app/providers/active-tab.provider";
import { useEditorStyle } from "@hooks/use-editor-appearance.hook";
import { ExitFocusButton } from "./components/focus-mode/exit-focus-button";
import { useFocusMode } from "./components/focus-mode/use-focus-mode.hook";
import { MenuBar } from "./components/menu-bar/menu-bar";
import { SlashCommands } from "./components/slash-command/slash-command";
import { centerCaretInTypewriterMode } from "./components/typewriter-mode/center-caret";
import { useTypewriterMode } from "./components/typewriter-mode/use-typewriter-mode.hook";
import { paste } from "./utils/paste-handler";

const titleOf = (editor: Editor) => editor.getText().trim().split("\n")[0] || "Image note";

type DraftEditorProps = {
  readonly draft: Draft;
  readonly autofocus: boolean;
  readonly onDeleted: (state: NotesState) => void;
};

function DraftEditor({ draft, autofocus, onDeleted }: DraftEditorProps) {
  const [session] = useState(() => notes.edit(draft));
  const [content] = useState(() => draft.noteContent);
  const latestOperation = useRef(0);
  const [feedback, setFeedback] = useState<{ kind: "error" | "success"; message: string } | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const {
    dispatch,
    state: { focusMode },
  } = useTab();
  const editorStyle = useEditorStyle();

  const observe = (
    operation: Promise<unknown>,
    message = "",
    callbacks?: { onSuccess?: () => void; onFailure?: () => void },
  ) => {
    const request = ++latestOperation.current;
    setFeedback(null);
    operation.then(
      () => {
        if (request === latestOperation.current) setFeedback(message ? { kind: "success", message } : null);
        callbacks?.onSuccess?.();
      },
      (error: unknown) => {
        if (request === latestOperation.current)
          setFeedback({
            kind: "error",
            message: error instanceof Error ? error.message : "Cannot save this content.",
          });
        callbacks?.onFailure?.();
      },
    );
  };
  const persistDraft = (document: JSONContent) => observe(session.update(document));

  const caretGap = focusMode ? 40 : 16;
  const editor = useEditor({
    extensions: [...createEditorExtensions(), SlashCommands],
    shouldRerenderOnTransaction: true,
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
    onUpdate: ({ editor: updatedEditor }) => persistDraft(updatedEditor.getJSON()),
  });

  const save = () => {
    if (!editor || !editor.isEditable || !hasNoteContent(editor.getJSON())) return;
    editor.setEditable(false, false);
    observe(session.save(editor.getJSON(), titleOf(editor)), "Note saved", {
      onSuccess: () => {
        if (!editor.isDestroyed) dispatch({ type: "TAB_HANDLER", payload: 1 });
      },
      onFailure: () => {
        if (!editor.isDestroyed) editor.setEditable(true, false);
      },
    });
  };

  const shortcutsEnabled = !confirmingDelete;
  const setFocusMode = useFocusMode(editor, shortcutsEnabled);
  const typewriterMode = useTypewriterMode(editor, shortcutsEnabled);

  const isEmpty = useEditorState({ editor, selector: ({ editor: current }) => current?.isEmpty ?? true });

  const discard = async (document: JSONContent) => {
    const target = await session.update(document);
    if (draft.noteId === null || draft.baseRevision === null) return notes.startDraft(target);
    const { draft: detached } = await notes.deleteNote(draft.noteId, draft.baseRevision);
    return notes.startDraft({ id: target.id, revision: detached.revision });
  };

  const deleteOpenNote = () => {
    setConfirmingDelete(false);
    if (!editor || !editor.isEditable) return;
    editor.setEditable(false, false);
    observe(discard(editor.getJSON()).then(onDeleted), "", {
      onFailure: () => {
        if (!editor.isDestroyed) editor.setEditable(true, false);
      },
    });
  };

  const saveCopy = () => {
    if (!editor || !hasNoteContent(editor.getJSON())) return;
    observe(notes.createNote(editor.getJSON(), titleOf(editor)), "Saved a copy to Collections");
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
          onSave={save}
          onDelete={() => setConfirmingDelete(true)}
          onEnterFocusMode={() => setFocusMode(true)}
          typewriterMode={typewriterMode}
          canDelete={draft.noteId !== null || !isEmpty}
        />
      )}
      {feedback?.kind === "error" ? (
        <div role="alert">
          {feedback.message}
          <Button onClick={() => editor && persistDraft(editor.getJSON())}>Retry draft save</Button>
          <Button onClick={saveCopy}>Save a copy</Button>
        </div>
      ) : null}
      {feedback?.kind === "success" ? <output>{feedback.message}</output> : null}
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

const NoteEditor = () => {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [replaced, setReplaced] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    notes.read().then(
      (state) => {
        if (active) setDraft(state.draft);
      },
      (error_: unknown) => {
        if (active) setError(error_ instanceof Error ? error_.message : "Cannot load the draft.");
      },
    );
    return () => {
      active = false;
    };
  }, []);
  if (error) return <div role="alert">{error}</div>;
  if (!draft) return <output>Loading notes…</output>;
  return (
    <DraftEditor
      key={draft.id}
      draft={draft}
      autofocus={replaced}
      onDeleted={(state) => {
        setReplaced(true);
        setDraft(state.draft);
      }}
    />
  );
};
export default NoteEditor;
