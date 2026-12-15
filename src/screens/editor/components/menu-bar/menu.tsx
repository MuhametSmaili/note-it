import type { FocusEvent, KeyboardEvent, ReactNode } from "react";
import { Fragment, useRef, useState } from "react";
import clsx from "clsx";
import Check from "@icons/check.svg";

export type MenuItem = {
  label: string;
  onSelect: () => void;
  checked?: boolean | undefined;
  radio?: boolean;
  disabled?: boolean;
  danger?: boolean;
  separator?: boolean;
  shortcut?: string;
  className?: string;
};

type MenuProps = {
  label: string;
  title: string;
  items: readonly MenuItem[];
  align: "left" | "right";
  className: string;
  children: ReactNode;
};

const roleOf = (item: MenuItem) => {
  if (item.checked === undefined) return "menuitem";
  return item.radio ? "menuitemradio" : "menuitemcheckbox";
};

export const Menu = ({ label, title, items, align, className, children }: MenuProps) => {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const enabled = items.flatMap((item, index) => (item.disabled ? [] : [index]));
  const chosen = items.findIndex((item) => item.radio && item.checked);
  const start = chosen === -1 ? enabled[0] : chosen;

  const close = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  const closeWhenFocusLeaves = (event: FocusEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  };

  const onListKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape" || event.key === "Tab") {
      event.preventDefault();
      close();
      return;
    }
    const position = enabled.indexOf(itemRefs.current.findIndex((item) => item === event.target));
    const next = {
      ArrowDown: enabled[(position + 1) % enabled.length],
      ArrowUp: enabled.at(position - 1),
      Home: enabled[0],
      End: enabled.at(-1),
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    itemRefs.current[next]?.focus();
  };

  return (
    <div className="relative shrink-0" onBlur={closeWhenFocusLeaves}>
      <button
        ref={triggerRef}
        type="button"
        aria-label={label}
        title={title}
        aria-haspopup="menu"
        aria-expanded={open}
        className={clsx(
          "flex h-8 items-center rounded-sm text-primary outline-hidden focus-visible:ring-2 focus-visible:ring-primary active:bg-highlight",
          className,
        )}
        onMouseDown={(event) => {
          if (open) event.preventDefault();
        }}
        onClick={() => (open ? close() : setOpen(true))}
        onKeyDown={(event) => {
          if (event.key !== "ArrowDown" || open) return;
          event.preventDefault();
          setOpen(true);
        }}
      >
        {children}
      </button>
      {open ? (
        <div
          role="menu"
          aria-label={title}
          tabIndex={-1}
          onKeyDown={onListKeyDown}
          className={clsx(
            "absolute top-full z-20 mt-1 flex w-max max-w-60 flex-col rounded-sm border border-primary bg-primary p-1 shadow-md",
            align === "right" ? "right-0" : "left-0",
          )}
        >
          {items.map((item, index) => (
            <Fragment key={item.label}>
              {item.separator ? <hr className="mx-2 my-1 border-primary" /> : null}
              <button
                ref={(element) => {
                  itemRefs.current[index] = element;
                }}
                type="button"
                role={roleOf(item)}
                aria-checked={item.checked}
                tabIndex={-1}
                autoFocus={index === start}
                disabled={item.disabled}
                onClick={() => {
                  close();
                  item.onSelect();
                }}
                className={clsx(
                  "flex items-center gap-3 rounded-xs px-2 py-1.5 text-left text-md outline-hidden hover:bg-light focus-visible:bg-light disabled:cursor-not-allowed disabled:opacity-50",
                  item.danger && "text-danger",
                  !item.danger && (item.radio && item.checked ? "text-brand" : "text-body"),
                )}
              >
                <span className={clsx("leading-tight", item.className)}>{item.label}</span>
                {item.shortcut ? (
                  <span aria-hidden="true" className="ml-auto tracking-wider text-light2">
                    {item.shortcut}
                  </span>
                ) : null}
                {item.checked && !item.radio ? (
                  <Check aria-hidden="true" className="ml-auto size-3 shrink-0 text-brand" />
                ) : null}
              </button>
            </Fragment>
          ))}
        </div>
      ) : null}
    </div>
  );
};
