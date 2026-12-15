import type { Middleware } from "@floating-ui/dom";
import { flip, shift, size } from "@floating-ui/dom";
import type { Editor } from "@tiptap/core";
import { Extension } from "@tiptap/core";
import { PluginKey } from "@tiptap/pm/state";
import { ReactRenderer } from "@tiptap/react";
import type { SuggestionKeyDownProps, SuggestionProps } from "@tiptap/suggestion";
import Suggestion, { exitSuggestion } from "@tiptap/suggestion";
import type { SlashCommand } from "./commands";
import { filterSlashCommands } from "./commands";
import type { SlashMenuProps } from "./slash-menu";
import { SlashMenu } from "./slash-menu";

type MenuSuggestion = SuggestionProps<SlashCommand, SlashCommand>;

const spaceVariable = "--slash-menu-space";
const slashMenuKey = new PluginKey<{ active: boolean }>("slashCommands");

const measureFullHeight: Middleware = {
  name: "measureFullHeight",
  fn: ({ elements, middlewareData }) => {
    if (middlewareData.measureFullHeight) return {};
    elements.floating.style.removeProperty(spaceVariable);
    return { data: { measured: true }, reset: { rects: true } };
  },
};

const fitToSpace = size({
  padding: 8,
  apply: ({ availableHeight, elements }) =>
    elements.floating.style.setProperty(spaceVariable, `${Math.max(0, availableHeight)}px`),
});

type SelectionMove = { selected: number; step: number; count: number; held: boolean };

export const nextSelection = ({ selected, step, count, held }: SelectionMove) => {
  const next = selected + step;
  if (held && (next < 0 || next >= count)) return selected;
  return (next + count) % count;
};

const renderSlashMenu = () => {
  let menu: ReactRenderer<unknown, SlashMenuProps> | undefined;
  let unmount: (() => void) | undefined;
  let props: SlashMenuProps = { items: [], selected: 0, onHover: () => {}, onChoose: () => {} };

  const show = (next: Partial<SlashMenuProps>) => {
    props = { ...props, ...next };
    menu?.updateProps(props);
  };

  const moveSelection = (step: number, held: boolean) => {
    if (props.items.length === 0) return false;
    show({ selected: nextSelection({ selected: props.selected, step, count: props.items.length, held }) });
    return true;
  };

  return {
    onStart: ({ editor, query, command, mount }: MenuSuggestion) => {
      props = {
        items: filterSlashCommands(query),
        selected: 0,
        onHover: (selected) => show({ selected }),
        onChoose: command,
      };
      menu = new ReactRenderer(SlashMenu, { editor, props, className: "fixed top-0 left-0 z-20" });
      const closeOnClick = () => exitSuggestion(editor.view, slashMenuKey);
      editor.view.dom.addEventListener("mousedown", closeOnClick);
      const unmountMenu = mount(menu.element);
      unmount = () => {
        editor.view.dom.removeEventListener("mousedown", closeOnClick);
        unmountMenu();
      };
    },
    onUpdate: ({ query, command }: MenuSuggestion) =>
      show({ items: filterSlashCommands(query), selected: 0, onChoose: command }),
    onKeyDown: ({ event }: SuggestionKeyDownProps) => {
      if (event.key === "ArrowDown") return moveSelection(1, event.repeat);
      if (event.key === "ArrowUp") return moveSelection(-1, event.repeat);
      const item = props.items[props.selected];
      if (event.key !== "Enter" || !item) return false;
      props.onChoose(item);
      return true;
    },
    onExit: () => {
      unmount?.();
      menu?.destroy();
    },
  };
};

export const isSlashMenuOpen = (editor: Editor) => slashMenuKey.getState(editor.state)?.active === true;

export const SlashCommands = Extension.create({
  name: "slashCommands",
  addProseMirrorPlugins() {
    return [
      Suggestion<SlashCommand, SlashCommand>({
        editor: this.editor,
        pluginKey: slashMenuKey,
        char: "/",
        decorationContent: "Type to search",
        flip: false,
        floatingUi: {
          strategy: "fixed",
          middleware: [measureFullHeight, flip(), shift({ padding: 8 }), fitToSpace],
        },
        allow: ({ state, range }) => {
          const code = state.schema.marks.code;
          const inCode = code !== undefined && state.doc.rangeHasMark(range.from, range.to, code);
          return !inCode && state.doc.resolve(range.from).parent.type.name !== "codeBlock";
        },
        command: ({ editor, range, props }) => props.apply(editor.chain().focus().deleteRange(range)).run(),
        render: renderSlashMenu,
      }),
    ];
  },
});
