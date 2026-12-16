import { act, fireEvent, render, screen } from "@testing-library/react";
import type { ImageLike } from "tesseract.js";
import Ocr from "../ocr";

const { worker, clipboard } = vi.hoisted(() => ({
  worker: {
    recognize: vi.fn<(image: ImageLike) => Promise<{ data: { text: string } }>>(),
    terminate: vi.fn<() => Promise<void>>(),
  },
  clipboard: {
    readClipboardImage: vi.fn<() => Promise<Blob>>(),
    writeClipboardText: vi.fn<(text: string) => Promise<void>>(),
  },
}));

vi.mock("tesseract.js", () => ({ default: { createWorker: () => Promise.resolve(worker), OEM: { LSTM_ONLY: 1 } } }));
vi.mock("@platform/clipboard", () => clipboard);
vi.mock("@platform/extension", () => ({ platform: { runtime: { url: (path: string) => path } } }));
vi.mock("@hooks/use-storage.hook", () => ({ useStorage: () => [{ windowType: "window" }] }));

beforeEach(() => {
  worker.recognize.mockReset().mockResolvedValue({ data: { text: "Recognized note" } });
  worker.terminate.mockReset().mockResolvedValue(undefined);
  clipboard.readClipboardImage.mockReset().mockResolvedValue(new Blob(["image"], { type: "image/png" }));
  clipboard.writeClipboardText.mockReset().mockResolvedValue(undefined);
  vi.stubGlobal("URL", { createObjectURL: () => "blob:preview", revokeObjectURL: vi.fn<(url: string) => void>() });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("keeps the clipboard and reports an error when an uploaded image cannot be read", async () => {
  worker.recognize.mockRejectedValue(new Error("Invalid image"));
  render(<Ocr />);
  await act(async () => {
    fireEvent.change(screen.getByLabelText("Choose an image"), {
      target: { files: [new File(["image"], "note.png", { type: "image/png" })] },
    });
  });

  fireEvent.click(screen.getByRole("button", { name: "Convert" }));

  expect(await screen.findByText("Cannot convert image")).toBeVisible();
  expect(clipboard.writeClipboardText).not.toHaveBeenCalled();
});

it("confirms that the text of a pasted image was copied", async () => {
  render(<Ocr />);

  fireEvent.click(screen.getByRole("button", { name: "Paste image from clipboard" }));

  expect(await screen.findByText("✅ Text copied")).toBeVisible();
  expect(clipboard.writeClipboardText).toHaveBeenCalledExactlyOnceWith("Recognized note");
});
