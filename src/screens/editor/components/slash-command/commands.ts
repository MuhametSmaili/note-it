import type { ChainedCommands } from "@tiptap/react";
import type { ComponentType, SVGProps } from "react";
import { onMac } from "../../utils/shortcut";

import Bold from "@icons/bold.svg";
import BulletPoints from "@icons/bullet-points-dots.svg";
import CodeArrows from "@icons/code-arrows.svg";
import Divider from "@icons/divider.svg";
import HeadingOne from "@icons/heading-one.svg";
import HeadingThree from "@icons/heading-three.svg";
import HeadingTwo from "@icons/heading-two.svg";
import Italic from "@icons/italic.svg";
import ListNumbers from "@icons/list-numbers.svg";
import Quote from "@icons/quote.svg";
import TextT from "@icons/text-t.svg";
import Underline from "@icons/underline.svg";

export type SlashCommand = {
  label: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  group: "text" | "block" | "style";
  shortcut?: string;
  keywords: readonly string[];
  apply: (chain: ChainedCommands) => ChainedCommands;
};

type Apply = SlashCommand["apply"];

const unlessAlready =
  (node: string, apply: Apply, attributes: Record<string, unknown> = {}): Apply =>
  (chain) =>
    chain.command(({ editor, chain: next }) => editor.isActive(node, attributes) || apply(next()).run());

const heading = (level: 1 | 2 | 3) => unlessAlready("heading", (chain) => chain.setHeading({ level }), { level });

const modifier = onMac ? "⌘" : "Ctrl+";

export const slashCommands: readonly SlashCommand[] = [
  {
    label: "Text",
    icon: TextT,
    group: "text",
    keywords: ["paragraph", "plain"],
    apply: (chain) => chain.setParagraph(),
  },
  {
    label: "Heading 1",
    icon: HeadingOne,
    group: "text",
    shortcut: "#",
    keywords: ["h1", "title"],
    apply: heading(1),
  },
  {
    label: "Heading 2",
    icon: HeadingTwo,
    group: "text",
    shortcut: "##",
    keywords: ["h2", "subtitle"],
    apply: heading(2),
  },
  {
    label: "Heading 3",
    icon: HeadingThree,
    group: "text",
    shortcut: "###",
    keywords: ["h3"],
    apply: heading(3),
  },
  {
    label: "Bullet list",
    icon: BulletPoints,
    group: "block",
    shortcut: "-",
    keywords: ["ul", "unordered"],
    apply: unlessAlready("bulletList", (chain) => chain.toggleBulletList()),
  },
  {
    label: "Numbered list",
    icon: ListNumbers,
    group: "block",
    shortcut: "1.",
    keywords: ["ol", "ordered"],
    apply: unlessAlready("orderedList", (chain) => chain.toggleOrderedList()),
  },
  {
    label: "Blockquote",
    icon: Quote,
    group: "block",
    shortcut: ">",
    keywords: ["citation"],
    apply: unlessAlready("blockquote", (chain) => chain.clearNodes().setBlockquote()),
  },
  {
    label: "Code block",
    icon: CodeArrows,
    group: "block",
    shortcut: "```",
    keywords: ["pre", "snippet"],
    apply: unlessAlready("codeBlock", (chain) => chain.toggleCodeBlock()),
  },
  {
    label: "Divider",
    icon: Divider,
    group: "block",
    shortcut: "---",
    keywords: ["hr", "line", "separator"],
    apply: (chain) => chain.setHorizontalRule(),
  },
  {
    label: "Bold",
    icon: Bold,
    group: "style",
    shortcut: `${modifier}B`,
    keywords: ["strong"],
    apply: (chain) => chain.toggleBold(),
  },
  {
    label: "Italic",
    icon: Italic,
    group: "style",
    shortcut: `${modifier}I`,
    keywords: ["em"],
    apply: (chain) => chain.toggleItalic(),
  },
  {
    label: "Underline",
    icon: Underline,
    group: "style",
    shortcut: `${modifier}U`,
    keywords: ["u"],
    apply: (chain) => chain.toggleUnderline(),
  },
];

export const filterSlashCommands = (query: string) => {
  const search = query.trim().toLowerCase();
  return slashCommands.filter(
    ({ label, keywords }) =>
      label.toLowerCase().includes(search) || keywords.some((keyword) => keyword.startsWith(search)),
  );
};
