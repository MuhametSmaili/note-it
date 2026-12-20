import { render, screen, waitFor } from "@testing-library/react";
import { ActiveTabProvider } from "@app/providers/active-tab.provider";
import { NotesProvider } from "@app/providers/notes.provider";
import type { Note, NotesService } from "@modules/notes";
import { fakeNotesService } from "../../../../../../test/fixtures/notes-service";
import { storedRichNote } from "../../../../../../test/fixtures/rich-note";
import NoteContent from "../note-content";

const png = new Blob([new Uint8Array([137, 80, 78, 71])], { type: "image/png" });

function showCard(note: Note, service: NotesService = fakeNotesService()) {
  return render(
    <NotesProvider service={service}>
      <ActiveTabProvider>
        <NoteContent
          note={note}
          onDeleteNoteHandler={vi.fn<(id: string) => void>()}
          onError={vi.fn<(error: unknown) => void>()}
        />
      </ActiveTabProvider>
    </NotesProvider>,
  );
}

it("renders stored rich-text JSON in a read-only preview without an editor", async () => {
  const { container } = showCard(storedRichNote);

  expect(await screen.findByRole("heading", { name: "Legacy heading", level: 2 })).toBeVisible();
  expect(container.querySelector("[contenteditable]")).toBeNull();
  expect(container.querySelector("strong em u")).toHaveTextContent("Styled text");
  expect(screen.getByRole("link", { name: "a link" })).toHaveAttribute("href", "https://example.com/");
  expect(container.querySelector("ul li")).toHaveTextContent("Bullet item");
  expect(container.querySelector("ol")).toHaveAttribute("start", "3");
  expect(container.querySelector("blockquote")).toHaveTextContent("Quoted text");
  expect(container.querySelector("pre code")).toHaveTextContent("const saved = true;");
  expect(container.querySelector("hr")).toBeInTheDocument();
  expect(screen.getByRole("img", { name: "Saved image" })).toHaveAttribute(
    "src",
    expect.stringContaining("data:image/png;base64,"),
  );
});

it("shows a stored image with a temporary URL and releases it when the card closes", async () => {
  const createObjectURL = vi.fn<(blob: Blob) => string>(() => "blob:test/1");
  const revokeObjectURL = vi.fn<(url: string) => void>();
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL, revokeObjectURL }));
  const read = vi.fn<(src: string) => Promise<Blob | undefined>>(async () => png);
  const note = {
    ...storedRichNote,
    noteContent: { type: "doc", content: [{ type: "image", attrs: { src: "attachment:a", alt: "Stored" } }] },
  };
  const service = fakeNotesService();

  const { unmount } = showCard(note, { ...service, attachments: { ...service.attachments, read } });

  await waitFor(() => expect(screen.getByRole("img", { name: "Stored" })).toHaveAttribute("src", "blob:test/1"));
  expect(read).toHaveBeenCalledWith("attachment:a");
  unmount();
  expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith("blob:test/1");
});

it("shows legacy HTML through the editor schema, so it cannot run scripts", async () => {
  const { container } = showCard({
    ...storedRichNote,
    noteContent: '<p onclick="alert(1)">Old note</p><script>alert(2)</script><img src="x" onerror="alert(3)">',
  });

  expect(await screen.findByText("Old note")).toBeVisible();
  expect(container.querySelector("script")).toBeNull();
  expect(container.querySelector("[onclick], [onerror]")).toBeNull();
});
