import { useEffect, useId, useRef } from "react";
import { Button } from "../button/button";

type ConfirmDeleteProps = {
  onConfirmHandler: () => void;
  onDeclineHandler: () => void;
};

export const ConfirmNoteDeletion = ({ onConfirmHandler, onDeclineHandler }: ConfirmDeleteProps) => {
  const headingId = useId();
  const declineRef = useRef<HTMLButtonElement>(null);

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
        <Button ref={declineRef} variant="primary" onClick={onDeclineHandler}>
          No
        </Button>
        <Button variant="inverse" onClick={onConfirmHandler}>
          Yes
        </Button>
      </div>
    </div>
  );
};
