import type { KeyboardEvent, ReactNode } from "react";
import { Fragment, useEffect, useRef, useState } from "react";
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
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return undefined;
    const list = listRef.current;
    const start =
      list?.querySelector<HTMLElement>('[role="menuitemradio"][aria-checked="true"]') ??
      list?.querySelector<HTMLElement>("button:not(:disabled)");
    start?.focus();

    const closeOnOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutside);
    return () => document.removeEventListener("pointerdown", closeOnOutside);
  }, [open]);

  const close = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  const moveFocus = (event: KeyboardEvent) => {
    const options = [...(listRef.current?.querySelectorAll<HTMLElement>("button:not(:disabled)") ?? [])];
    const current = options.findIndex((option) => option === document.activeElement);
    const next = {
      ArrowDown: (current + 1) % options.length,
      ArrowUp: (current - 1 + options.length) % options.length,
      Home: 0,
      End: options.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    options[next]?.focus();
  };

  const onListKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape" || event.key === "Tab") {
      event.preventDefault();
      close();
      return;
    }
    moveFocus(event);
  };

  return (
    <div ref={rootRef} className="relative shrink-0">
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
        onClick={() => setOpen((state) => !state)}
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
          ref={listRef}
          role="menu"
          aria-label={title}
          tabIndex={-1}
          onKeyDown={onListKeyDown}
          className={clsx(
            "absolute top-full z-20 mt-1 flex w-max max-w-60 flex-col rounded-sm border border-primary bg-primary p-1 shadow-md",
            align === "right" ? "right-0" : "left-0",
          )}
        >
          {items.map((item) => (
            <Fragment key={item.label}>
              {item.separator ? <hr className="mx-2 my-1 border-primary" /> : null}
              <button
                type="button"
                role={roleOf(item)}
                aria-checked={item.checked}
                tabIndex={-1}
                disabled={item.disabled}
                onClick={() => {
                  close();
                  item.onSelect();
                }}
                className={clsx(
                  "flex items-center gap-3 rounded-sm px-2 py-1.5 text-left text-md outline-hidden hover:bg-light focus-visible:bg-light disabled:cursor-not-allowed disabled:opacity-50",
                  item.danger && "text-danger",
                  !item.danger && (item.radio && item.checked ? "text-brand" : "text-body"),
                )}
              >
                <span className={clsx("leading-tight", item.className)}>{item.label}</span>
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
