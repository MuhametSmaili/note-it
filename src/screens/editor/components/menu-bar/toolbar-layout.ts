import { useEffect, useLayoutEffect, useRef, useState } from "react";

export const toolGroups = [
  ["undo", "redo"],
  ["bold", "italic", "underline"],
  ["textStyle", "bulletList", "orderedList", "blockquote", "codeBlock"],
  ["clear"],
] as const;

export type ToolId = Exclude<(typeof toolGroups)[number][number], "textStyle">;

const overflowOrder: readonly ToolId[] = [
  "clear",
  "codeBlock",
  "blockquote",
  "redo",
  "undo",
  "underline",
  "orderedList",
  "bulletList",
];

export const lastLayoutStep = overflowOrder.length + 1;

export const toolbarLayout = (step: number) => ({
  screenshotInMenu: step >= 1,
  hidden: overflowOrder.slice(0, Math.max(0, step - 1)),
});

export const useToolbarLayout = () => {
  const rowRef = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState({ step: 0 });

  useLayoutEffect(() => {
    const row = rowRef.current;
    const last = row?.lastElementChild;
    if (!row || !last || fit.step >= lastLayoutStep) return;
    if (last.getBoundingClientRect().right > row.getBoundingClientRect().right) setFit({ step: fit.step + 1 });
  }, [fit]);

  useEffect(() => {
    const observer = new ResizeObserver(() => setFit({ step: 0 }));
    if (rowRef.current) observer.observe(rowRef.current);
    return () => observer.disconnect();
  }, []);

  return { rowRef, layout: toolbarLayout(fit.step) };
};
