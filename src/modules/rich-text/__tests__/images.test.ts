import {
  attachmentIdOf,
  attachmentIds,
  attachmentSource,
  inlineImageBlob,
  isInlineImage,
  replaceImageSources,
} from "../index";

const image = (src: string) => ({ type: "image", attrs: { src } });
const doc = (...content: object[]) => ({ type: "doc", content });

it("makes and reads attachment sources", () => {
  const src = attachmentSource("a1-b2");

  const id = attachmentIdOf(src);

  expect(src).toBe("attachment:a1-b2");
  expect(id).toBe("a1-b2");
});

it.each(["data:image/png;base64,AA==", "attachment:", "attachment:../x", 42])(
  "reads no attachment ID from %s",
  (src) => {
    const id = attachmentIdOf(src);

    expect(id).toBeUndefined();
  },
);

it("finds attachment references in documents, legacy HTML and damaged records", () => {
  const value = {
    content: doc(image("attachment:one"), { type: "paragraph", content: [image("attachment:two")] }),
    html: '<p>x</p><img src="attachment:three"><img src="data:image/png;base64,AA==">',
    broken: [{ deep: "attachment:four" }],
  };

  const ids = attachmentIds(value);

  expect([...ids].toSorted()).toEqual(["four", "one", "three", "two"]);
});

it("replaces image sources in a document without changing the input", () => {
  const input = doc({ type: "paragraph", content: [image("old")] }, image("keep"));

  const output = replaceImageSources(input, (src) => (src === "old" ? "new" : undefined));

  expect(output).toEqual(doc({ type: "paragraph", content: [image("new")] }, image("keep")));
  expect(input).toEqual(doc({ type: "paragraph", content: [image("old")] }, image("keep")));
});

it("returns the same document when no source changes", () => {
  const input = doc(image("keep"));

  const output = replaceImageSources(input, () => undefined);

  expect(output).toBe(input);
});

it("replaces image sources in legacy HTML with either quote", () => {
  const html = `<p>a</p><img class="x" src="old"><img src='old' alt="b">`;

  const output = replaceImageSources(html, (src) => (src === "old" ? "attachment:n" : undefined));

  expect(output).toBe(`<p>a</p><img class="x" src="attachment:n"><img src='attachment:n' alt="b">`);
});

it("decodes a base64 image data URL", async () => {
  const src = "data:image/PNG;base64,iVBORw==";

  const blob = inlineImageBlob(src);

  expect(isInlineImage(src)).toBe(true);
  expect(blob?.type).toBe("image/png");
  expect([...new Uint8Array((await blob?.arrayBuffer()) ?? new ArrayBuffer(0))]).toEqual([137, 80, 78, 71]);
});

it.each(["data:text/plain;base64,AA==", "data:image/svg+xml,<svg/>", "data:image/png;base64,%%%", "https://x/y.png"])(
  "does not decode %s",
  (src) => {
    const blob = inlineImageBlob(src);

    expect(blob).toBeUndefined();
  },
);
