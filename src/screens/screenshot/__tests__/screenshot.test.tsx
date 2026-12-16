import { fireEvent, render, screen } from "@testing-library/react";
import type { CropArea } from "@utils/image";
import type { Screenshot } from "@utils/types/screenshot";
import { ScreenshotScreen } from "../screenshot";

const { image, clipboard, storage } = vi.hoisted(() => ({
  image: {
    imageToBlob: vi.fn<(imageUrl: string, cropArea: CropArea) => Promise<Blob>>(),
    blobToBase64: vi.fn<(blob: Blob) => Promise<string>>(),
    imageToText: vi.fn<(imageSrc: string, language: string) => Promise<string>>(),
  },
  clipboard: {
    writeClipboardImage: vi.fn<(blob: Blob) => Promise<void>>(),
    writeClipboardText: vi.fn<(text: string) => Promise<void>>(),
  },
  storage: { get: vi.fn<(key: "screenshot") => Promise<Screenshot | undefined>>() },
}));

vi.mock("@utils/image", () => image);
vi.mock("@platform/clipboard", () => clipboard);
vi.mock("@utils/storage", () => ({ localStorage: storage }));

const cropped = "data:image/png;base64,AAAA";

beforeEach(() => {
  image.imageToBlob.mockReset().mockResolvedValue(new Blob(["image"], { type: "image/png" }));
  image.blobToBase64.mockReset().mockResolvedValue(cropped);
  image.imageToText.mockReset().mockResolvedValue("Recognized note");
  clipboard.writeClipboardText.mockReset().mockResolvedValue(undefined);
  storage.get.mockReset().mockResolvedValue({
    capturedImage: "data:image/png;base64,BBBB",
    cropArea: { x: 0, y: 0, width: 10, height: 10 },
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

it("reports an error when the screenshot cannot be read as text", async () => {
  image.imageToText.mockRejectedValue(new Error("Invalid image"));
  render(<ScreenshotScreen />);
  await vi.waitFor(() => expect(screen.getByRole("img")).toHaveAttribute("src", cropped));

  fireEvent.click(screen.getByRole("button", { name: "Convert to text" }));

  expect(await screen.findByText("Cannot convert screenshot")).toBeVisible();
  expect(clipboard.writeClipboardText).not.toHaveBeenCalled();
});
