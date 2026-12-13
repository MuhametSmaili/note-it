import clsx from "clsx";
import { Fragment, useCallback, useState } from "react";
import type { SlashCommand } from "./commands";

export type SlashMenuProps = {
  items: readonly SlashCommand[];
  selected: number;
  onHover: (index: number) => void;
  onChoose: (item: SlashCommand) => void;
};

const hiddenEdges = (list: HTMLElement) => ({
  above: list.scrollTop > 1,
  below: list.scrollHeight - list.scrollTop - list.clientHeight > 1,
});

export const SlashMenu = ({ items, selected, onHover, onChoose }: SlashMenuProps) => {
  const [edges, setEdges] = useState({ above: false, below: false });
  const updateEdges = useCallback((list: HTMLElement) => {
    const next = hiddenEdges(list);
    setEdges((current) => (current.above === next.above && current.below === next.below ? current : next));
  }, []);
  const watchEdges = useCallback(
    (list: HTMLDivElement) => {
      const observer = new ResizeObserver(() => updateEdges(list));
      observer.observe(list);
      return () => observer.disconnect();
    },
    [updateEdges],
  );

  return (
    <div
      role="menu"
      aria-label="Commands"
      tabIndex={-1}
      onMouseDown={(event) => event.preventDefault()}
      className="flex max-h-(--slash-menu-space) w-56 flex-col rounded-sm border border-primary bg-primary shadow-md select-none"
    >
      <div
        ref={watchEdges}
        onScroll={(event) => updateEdges(event.currentTarget)}
        className={clsx(
          "flex max-h-71 min-h-0 [scrollbar-width:none] flex-col overflow-y-auto p-1",
          edges.above && "mask-t-from-[calc(100%-1.5rem)]",
          edges.below && "mask-b-from-[calc(100%-1.5rem)]",
        )}
      >
        {items.length === 0 ? (
          <p className="flex h-8 items-center px-2 text-md text-light2">No matching commands</p>
        ) : (
          items.map((item, index) => (
            <Fragment key={item.label}>
              {index > 0 && items[index - 1]?.group !== item.group ? <hr className="mx-2 my-1 border-primary" /> : null}
              <button
                ref={(element) => {
                  if (index === selected) element?.scrollIntoView({ block: "nearest" });
                }}
                type="button"
                role="menuitem"
                tabIndex={-1}
                aria-current={index === selected}
                onMouseMove={() => onHover(index)}
                onClick={() => onChoose(item)}
                className={clsx(
                  "flex h-8 shrink-0 scroll-my-1 items-center gap-3 rounded-xs px-2 text-left text-md text-body outline-hidden",
                  index === selected && "bg-light",
                )}
              >
                <item.icon aria-hidden="true" className="size-4.5 shrink-0 text-primary" />
                <span className="grow">{item.label}</span>
                {item.shortcut ? (
                  <span aria-hidden="true" className="text-md tracking-wider text-light2">
                    {item.shortcut}
                  </span>
                ) : null}
              </button>
            </Fragment>
          ))
        )}
      </div>
    </div>
  );
};
