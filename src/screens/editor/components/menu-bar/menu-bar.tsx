import { Button } from "@components";
import type { ExportImageReader } from "@modules/export";
import type { Editor } from "@tiptap/react";
import { useEditorState } from "@tiptap/react";
import type { ComponentType, SVGProps } from "react";
import { Fragment } from "react";
import type { MenuItem } from "./menu";
import { Menu } from "./menu";
import { Heading } from "./menu-item/heading";
import { ScreenshotArea, takeScreenshot } from "./menu-item/screenshot-area";
import { useDownloadMarkdown } from "./menu-item/use-download-markdown.hook";
import { useDownloadNote } from "./menu-item/use-download-note.hook";
import type { ToolId } from "./toolbar-layout";
import { toolGroups, useToolbarLayout } from "./toolbar-layout";
import type { TypewriterMode } from "../typewriter-mode/use-typewriter-mode.hook";
import { focusModeShortcut, shortcutLabel, typewriterModeShortcut } from "../../utils/shortcut";

import Bold from "@icons/bold.svg";
import BulletPoints from "@icons/bullet-points-dots.svg";
import ClearFormatting from "@icons/clear-formatting.svg";
import CodeArrows from "@icons/code-arrows.svg";
import DotsThree from "@icons/dots-three.svg";
import Italic from "@icons/italic.svg";
import ListNumbers from "@icons/list-numbers.svg";
import Quote from "@icons/quote.svg";
import Redo from "@icons/redo.svg";
import Underline from "@icons/underline.svg";
import Undo from "@icons/undo.svg";

type MenuBarProps = {
  editor: Editor;
  onDelete: () => void;
  onEnterFocusMode: () => void;
  typewriterMode: TypewriterMode;
  canDelete: boolean;
  /** Replaces stored image references with image data before the PDF export. */
  embedImages?: (html: string) => Promise<string>;
  /** Reads stored images for the Markdown export. */
  readImage: ExportImageReader;
};

type Tool = {
  label: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  run: () => void;
};

const Separator = () => <span aria-hidden="true" className="mx-1 h-5 shrink-0 border-l border-primary" />;

const ToolButton = ({ tool: { label, icon: Icon, run }, pressed }: { tool: Tool; pressed: boolean | undefined }) => (
  <Button
    variant="inverse"
    size="sm"
    aria-label={label}
    title={label}
    aria-pressed={pressed}
    active={pressed ?? false}
    onClick={run}
  >
    <Icon />
  </Button>
);

export const MenuBar = ({
  editor,
  onDelete,
  onEnterFocusMode,
  typewriterMode,
  canDelete,
  embedImages,
  readImage,
}: MenuBarProps) => {
  const active = useEditorState({
    editor,
    selector: ({ editor: current }): Partial<Record<ToolId, boolean>> => ({
      bold: current.isActive("bold"),
      italic: current.isActive("italic"),
      underline: current.isActive("underline"),
      bulletList: current.isActive("bulletList"),
      orderedList: current.isActive("orderedList"),
      blockquote: current.isActive("blockquote"),
      codeBlock: current.isActive("codeBlock"),
    }),
  });
  const { rowRef, layout } = useToolbarLayout();
  const pdf = useDownloadNote(editor, embedImages);
  const markdown = useDownloadMarkdown(editor, readImage);

  const chain = () => editor.chain().focus();
  const tools: Record<ToolId, Tool> = {
    undo: { label: "Undo", icon: Undo, run: () => chain().undo().run() },
    redo: { label: "Redo", icon: Redo, run: () => chain().redo().run() },
    bold: { label: "Bold", icon: Bold, run: () => chain().toggleBold().run() },
    italic: { label: "Italic", icon: Italic, run: () => chain().toggleItalic().run() },
    underline: { label: "Underline", icon: Underline, run: () => chain().toggleUnderline().run() },
    bulletList: { label: "Bullet list", icon: BulletPoints, run: () => chain().toggleBulletList().run() },
    orderedList: { label: "Numbered list", icon: ListNumbers, run: () => chain().toggleOrderedList().run() },
    blockquote: { label: "Blockquote", icon: Quote, run: () => chain().toggleBlockquote().run() },
    codeBlock: { label: "Code block", icon: CodeArrows, run: () => chain().toggleCodeBlock().run() },
    clear: { label: "Clear formatting", icon: ClearFormatting, run: () => chain().clearNodes().unsetAllMarks().run() },
  };

  const sections = toolGroups
    .map((group) => group.filter((id) => id === "textStyle" || !layout.hidden.includes(id)))
    .filter((group) => group.length > 0);
  const hiddenTools = toolGroups.flat().filter((id): id is ToolId => id !== "textStyle" && layout.hidden.includes(id));

  const moreItems: MenuItem[] = [
    ...hiddenTools.map((id) => ({ label: tools[id].label, onSelect: tools[id].run, checked: active[id] })),
    ...(layout.screenshotInMenu
      ? [{ label: "Take screenshot", onSelect: takeScreenshot, separator: hiddenTools.length > 0 }]
      : []),
    {
      label: "Focus mode",
      onSelect: onEnterFocusMode,
      shortcut: shortcutLabel(focusModeShortcut),
      separator: hiddenTools.length > 0 || layout.screenshotInMenu,
    },
    {
      label: "Typewriter mode",
      onSelect: typewriterMode.toggle,
      checked: typewriterMode.on,
      shortcut: shortcutLabel(typewriterModeShortcut),
    },
    { label: "Download note as PDF", onSelect: pdf.download, disabled: pdf.isDownloading },
    { label: "Download note as Markdown", onSelect: markdown.download, disabled: markdown.isDownloading },
    { label: "Delete note", onSelect: onDelete, disabled: !canDelete, danger: true, separator: true },
  ];

  return (
    <>
      <div ref={rowRef} className="flex flex-row items-center text-primary">
        {sections.map((group, index) => (
          <Fragment key={group[0]}>
            {index > 0 ? <Separator /> : null}
            {group.map((id) =>
              id === "textStyle" ? (
                <Heading key={id} editor={editor} />
              ) : (
                <ToolButton key={id} tool={tools[id]} pressed={active[id]} />
              ),
            )}
          </Fragment>
        ))}
        <div className="min-w-2 grow" />
        {layout.screenshotInMenu ? null : <ScreenshotArea />}
        <Menu
          label="More"
          title="More"
          align="right"
          items={moreItems}
          className="min-w-8 justify-center [&_svg]:size-5"
        >
          <DotsThree aria-hidden="true" />
        </Menu>
      </div>
      <div className="mt-2 block w-full border-b border-primary" />
    </>
  );
};
