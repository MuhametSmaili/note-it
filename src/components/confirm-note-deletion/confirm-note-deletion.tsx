import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import { useEffect, useId, useRef } from "react";
import { Button } from "../button/button";

type ConfirmDeleteProps = {
  onConfirmHandler: () => void;
  onDeclineHandler: () => void;
};

export const ConfirmNoteDeletion = ({ onConfirmHandler, onDeclineHandler }: ConfirmDeleteProps) => {
  const headingId = useId();
  const declineRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    declineRef.current?.focus();
  }, []);

  useEffect(() => {
    const declineOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onDeclineHandler();
    };
    window.addEventListener("keydown", declineOnEscape);
    return () => window.removeEventListener("keydown", declineOnEscape);
  }, [onDeclineHandler]);

  const keepTabInsideHandler = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== "Tab") return;
    event.preventDefault();
    const other = event.currentTarget === declineRef.current ? confirmRef : declineRef;
    other.current?.focus();
  };

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby={headingId}
      className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-primary"
    >
      <h2 id={headingId} className="mb-5 text-center text-xl">
        Are you sure you want to delete this note?
      </h2>
      <div className="flex w-full justify-center">
        <Button ref={declineRef} variant="primary" onClick={onDeclineHandler} onKeyDown={keepTabInsideHandler}>
          No
        </Button>
        <Button ref={confirmRef} variant="inverse" onClick={onConfirmHandler} onKeyDown={keepTabInsideHandler}>
          Yes
        </Button>
      </div>
    </div>
  );
};
