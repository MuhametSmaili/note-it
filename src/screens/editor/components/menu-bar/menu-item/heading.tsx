import type { Editor } from "@tiptap/react";
import { useEditorState } from "@tiptap/react";
import CaretDown from "@icons/arrow-down.svg";
import TextAa from "@icons/text-aa.svg";
import { Menu } from "../menu";

type TextStyle = { label: string; level?: 1 | 2 | 3 };

const text: TextStyle = { label: "Text" };
const textStyles: TextStyle[] = [
  text,
  { label: "Heading 1", level: 1 },
  { label: "Heading 2", level: 2 },
  { label: "Heading 3", level: 3 },
];

export const Heading = ({ editor }: { editor: Editor }) => {
  const current = useEditorState({
    editor,
    selector: ({ editor: state }) =>
      textStyles.find(({ level }) => level && state.isActive("heading", { level })) ?? text,
  });

  return (
    <Menu
      label={`Text style: ${current.label}`}
      title="Text style"
      align="left"
      className="gap-0.5 px-1.5"
      items={textStyles.map((style) => ({
        label: style.label,
        className: style.level ? "font-semibold" : "",
        separator: style.level === 1,
        checked: style === current,
        radio: true,
        onSelect: () => {
          const chain = editor.chain().focus();
          (style.level ? chain.setHeading({ level: style.level }) : chain.setParagraph()).run();
        },
      }))}
    >
      <TextAa aria-hidden="true" className="size-5" />
      <CaretDown aria-hidden="true" className="size-3" />
    </Menu>
  );
};
