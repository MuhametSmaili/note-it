import { render, screen } from "@testing-library/react";
import type { Note } from "@modules/notes";
import { SingleNoteFooter } from "../note-header";

vi.mock("@app/notes", () => ({ notes: {} }));
vi.mock("@app/use-notes.hook", () => ({ useNotes: () => ({ state: null, error: null }) }));
vi.mock("@icons/star.svg", () => ({ default: () => <svg data-testid="star" /> }));
vi.mock("@icons/star-filled.svg", () => ({ default: () => <svg data-testid="star-filled" /> }));

const note = (isFavorite: boolean): Note => ({
  id: "1",
  revision: 0,
  title: "Note",
  isFavorite,
  noteContent: "",
  createdAt: null,
  updatedAt: null,
});

const renderFooter = (isFavorite: boolean) =>
  render(
    <SingleNoteFooter
      note={note(isFavorite)}
      onDeleteNote={vi.fn<() => void>()}
      onError={vi.fn<(error: unknown) => void>()}
    />,
  );

it.each([
  { isFavorite: true, icon: "star-filled" },
  { isFavorite: false, icon: "star" },
])("shows $icon when isFavorite is $isFavorite", ({ isFavorite, icon }) => {
  renderFooter(isFavorite);

  expect(screen.getByTestId(icon)).toBeInTheDocument();
});
