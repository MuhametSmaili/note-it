import { render, screen, waitFor } from "@testing-library/react";
import { NotesProvider } from "@app/providers/notes.provider";
import { fakeNotesService } from "../../../../../../test/fixtures/notes-service";
import { NotePreview } from "../note-preview";

const png = new Blob([new Uint8Array([137, 80, 78, 71])], { type: "image/png" });
const imageNote = (src: string, alt: string) => ({ type: "doc", content: [{ type: "image", attrs: { src, alt } }] });

it("draws new content and swaps its stored images without a new element", async () => {
  let next = 0;
  const revokeObjectURL = vi.fn<(url: string) => void>();
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => `blob:test/${++next}`, revokeObjectURL }));
  const service = fakeNotesService();
  const notes = { ...service, attachments: { ...service.attachments, read: async () => png } };
  const show = (content: object) => (
    <NotesProvider service={notes}>
      <NotePreview content={content} />
    </NotesProvider>
  );
  const { rerender } = render(show(imageNote("attachment:a", "First")));
  await waitFor(() => expect(screen.getByRole("img", { name: "First" })).toHaveAttribute("src", "blob:test/1"));

  rerender(show(imageNote("attachment:b", "Second")));

  await waitFor(() => expect(screen.getByRole("img", { name: "Second" })).toHaveAttribute("src", "blob:test/2"));
  expect(screen.queryByRole("img", { name: "First" })).toBeNull();
  expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith("blob:test/1");
});
