import { fireEvent, render, screen } from "@testing-library/react";
import { ConfirmNoteDeletion } from "../confirm-note-deletion";

it("starts on No so Enter does not delete by accident", () => {
  render(<ConfirmNoteDeletion onConfirmHandler={vi.fn<() => void>()} onDeclineHandler={vi.fn<() => void>()} />);

  expect(screen.getByRole("alertdialog", { name: "Are you sure you want to delete this note?" })).toBeVisible();
  expect(screen.getByRole("button", { name: "No" })).toHaveFocus();
});

it("declines on Escape", () => {
  const onConfirm = vi.fn<() => void>();
  const onDecline = vi.fn<() => void>();
  render(<ConfirmNoteDeletion onConfirmHandler={onConfirm} onDeclineHandler={onDecline} />);

  fireEvent.keyDown(screen.getByRole("button", { name: "No" }), { key: "Escape" });

  expect(onDecline).toHaveBeenCalledOnce();
  expect(onConfirm).not.toHaveBeenCalled();
});
