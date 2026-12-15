import { useEffect, useState } from "react";
import clsx from "clsx";
import { useKeyDown } from "../../hooks/use-key-down.hook";

export const ExitFocusButton = ({ onExit }: { onExit: () => void }) => {
  const [hidden, setHidden] = useState(false);

  useKeyDown((event) => {
    if (!event.ctrlKey && !event.metaKey && !event.altKey) setHidden(true);
  });

  useEffect(() => {
    const show = () => setHidden(false);
    window.addEventListener("mousemove", show);
    return () => window.removeEventListener("mousemove", show);
  }, []);

  return (
    <button
      type="button"
      onClick={onExit}
      className={clsx(
        "fixed bottom-[calc((var(--focus-margin)-1.75rem)/2)] left-[calc(var(--focus-margin)-8px)] flex h-7 items-center rounded-sm bg-primary px-2 text-md text-light2 outline-hidden transition-opacity duration-300 hover:bg-light hover:text-body focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-primary motion-reduce:transition-none",
        hidden && "pointer-events-none opacity-0",
      )}
    >
      Exit focus · Esc
    </button>
  );
};
