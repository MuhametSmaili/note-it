import { useEffect, useState } from "react";
import clsx from "clsx";

const restingTime = 2000;

export const ExitFocusButton = ({ onExit }: { onExit: () => void }) => {
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    let timer = window.setTimeout(() => setHidden(true), restingTime);
    const handleMouseMove = () => {
      setHidden(false);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setHidden(true), restingTime);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      window.clearTimeout(timer);
      setHidden(true);
    };
    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("keydown", handleKeyDown);
    };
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
