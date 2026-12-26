import { createServer } from "node:http";
import { once } from "node:events";
import { readFile, readdir, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { strFromU8, unzipSync } from "fflate";
import { getDocument, OPS } from "pdfjs-dist/legacy/build/pdf.mjs";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, onTestFinished } from "vitest";
import { richNote } from "../../test/fixtures/rich-note";
import { launchChromiumDriver } from "../drivers/chromium.mts";
import { launchFirefoxDriver } from "../drivers/firefox.mts";
import type { ExtensionDriver } from "../drivers/driver.mts";
import { installNotesStorage } from "../fixtures/notes.mts";

const content = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

/** The stored form of imported content: its inline images become attachment references. */
const withStoredImages = (value: unknown): unknown =>
  JSON.parse(JSON.stringify(value).replaceAll(/data:image\/[^"]+/g, "attachment:ID"));

describe.each([
  { name: "Chrome", launch: launchChromiumDriver },
  { name: "Firefox", launch: launchFirefoxDriver },
])("$name", ({ launch }) => {
  let browser: ExtensionDriver;
  let control: string;
  let page: string;
  let siteUrl: string;
  const server = createServer((_request, response) => {
    response.writeHead(200, { "Content-Type": "text/html" });
    response.end("<!doctype html><html><body><h1>NOTE IT CAPTURE TEST</h1></body></html>");
  });

  const waitFor = async (context: string, expression: string) => {
    await expect
      .poll(() => browser.evaluate(context, `return Boolean(${expression});`), { timeout: 20_000 })
      .toBe(true);
  };
  const click = (context: string, selector: string) =>
    browser.evaluate(context, `document.querySelector(${JSON.stringify(selector)}).click();`);
  const chooseFromMore = async (context: string, label: string) => {
    await click(context, '[aria-label="More"]');
    const item = `[...document.querySelectorAll('[role="menuitem"]')].find((item) => item.textContent === ${JSON.stringify(label)})`;
    await waitFor(context, item);
    await browser.evaluate(context, `${item}.click();`);
  };
  const enterText = async (context: string, text: string) => {
    await browser.activate(context);
    await browser.evaluate(context, `document.querySelector('[contenteditable="true"]').focus();`);
    await waitFor(context, "document.activeElement === document.querySelector('[contenteditable=\"true\"]')");
    await browser.evaluate(
      context,
      `
      document.execCommand('selectAll');
      document.execCommand('insertText', false, ${JSON.stringify(text)});
    `,
    );
    await waitFor(
      context,
      `document.querySelector('[contenteditable="true"]').textContent === ${JSON.stringify(text)}`,
    );
  };
  const openEditor = async (values: object = {}) => {
    await browser.evaluate(control, `await extension.storage.local.set(${JSON.stringify(values)});`);
    await browser.navigate(page, `${browser.origin}/popup.html`);
    await browser.activate(page);
    await waitFor(page, "document.querySelector('[contenteditable=\"true\"]')");
  };
  const openExtraPage = async (url: string) => {
    const other = await browser.page(url);
    onTestFinished(() => browser.closePage(other));
    return other;
  };
  const waitForDownload = async (name: string, isComplete: (contents: Buffer) => boolean) => {
    const file = path.join(browser.downloads, name);
    await expect
      .poll(
        async () => {
          try {
            return isComplete(await readFile(file));
          } catch {
            return false;
          }
        },
        { timeout: 20_000 },
      )
      .toBe(true);
    return readFile(file);
  };
  const findMarkdownArchive = async () =>
    (await readdir(browser.downloads)).find((name) => /^noteit-\d{4}(?:-\d{2}){4}\.zip$/.test(name));
  const readNotes = () => browser.evaluate(control, "return noteItTestStorage.notes();");
  const readStoredNotes = async () =>
    JSON.parse(JSON.stringify(await readNotes()).replaceAll(/attachment:[\w-]+/g, "attachment:ID")) as unknown;
  const waitForNote = async (text: string) => {
    await expect.poll(readNotes, { timeout: 20_000 }).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          noteContent: expect.objectContaining({
            content: expect.arrayContaining([
              expect.objectContaining({ content: [expect.objectContaining({ text })] }),
            ]),
          }),
        }),
      ]),
    );
  };
  const editorText = (context: string) =>
    browser.evaluate(context, "return document.querySelector('[contenteditable=\"true\"]').textContent;");
  const openStaleEditor = async () => {
    await openEditor({ currentNote: richNote, notes: [richNote] });
    const other = await openExtraPage(`${browser.origin}/popup.html`);
    await waitFor(other, "document.querySelector('[contenteditable=\"true\"] h2')");
    await enterText(page, "First view");
    await waitForNote("First view");
    return other;
  };
  const createImage = async () => {
    const image = await browser.evaluate(
      control,
      `
      const canvas = document.createElement('canvas');
      canvas.width = 900; canvas.height = 180;
      const drawing = canvas.getContext('2d');
      drawing.fillStyle = 'white'; drawing.fillRect(0, 0, 900, 180);
      drawing.fillStyle = 'black'; drawing.font = '48px Arial';
      drawing.fillText('NOTE IT OCR TEST', 40, 100);
      return canvas.toDataURL('image/png');
    `,
    );
    if (typeof image !== "string") throw new Error("Could not create the image fixture.");
    return image;
  };
  const openScreenshot = async () => {
    const image = await createImage();
    await browser.evaluate(
      control,
      `
      await extension.storage.local.set({ screenshot: {
        capturedImage: ${JSON.stringify(image)},
        cropArea: { x:0, y:0, width:900, height:180 }
      } });
    `,
    );
    await browser.navigate(page, `${browser.origin}/frame-content.html`);
    await browser.activate(page);
    await waitFor(page, 'document.querySelector("img")?.naturalWidth === 900');
    await browser.evaluate(page, 'await navigator.clipboard.writeText("");');
  };

  beforeAll(async () => {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Missing test server address.");
    siteUrl = `http://127.0.0.1:${address.port}/`;
    browser = await launch();
    const require = createRequire(import.meta.url);
    await browser.interceptLanguage(
      await readFile(require.resolve("@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz")),
    );
    control = await browser.page(`${browser.origin}/frame-content.html`);
    await browser.evaluate(control, `(${installNotesStorage.toString()})();`);
    page = await browser.page("about:blank");
  });

  afterAll(async () => {
    await browser?.close();
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  });

  beforeEach(async () => {
    await browser.navigate(page, "about:blank");
    await Promise.all((await readdir(browser.downloads)).map((file) => rm(path.join(browser.downloads, file))));
    await browser.evaluate(
      control,
      `
      await extension.storage.local.clear();
      await noteItTestStorage.reset();
      await extension.storage.local.set({ settings: { theme: 'white', windowType: 'window' } });
    `,
    );
  });

  afterEach(() => {
    if (browser.failures.length) throw new AggregateError(browser.failures, "Browser harness failed.");
  });

  it("opens a rich-text note and reopens it from Collections", async () => {
    await openEditor({ currentNote: richNote, notes: [richNote] });
    await waitFor(page, 'document.querySelector(\'[contenteditable="true"] h2\')?.textContent === "Legacy heading"');

    await click(page, '[aria-label="Collections"]');
    await waitFor(page, "document.querySelector('[aria-label=\"select-note\"]')");
    await click(page, '[aria-label="select-note"]');

    await waitFor(page, 'document.querySelector(\'[contenteditable="true"] h2\')?.textContent === "Legacy heading"');
    expect(
      await browser.evaluate(page, "return document.querySelector('[contenteditable=\"true\"] u').textContent;"),
    ).toBe("Styled text");
    expect(await readStoredNotes()).toMatchObject([
      {
        id: String(richNote.id),
        noteContent: withStoredImages(richNote.noteContent),
        attachmentIds: [expect.any(String)],
      },
    ]);
  });

  it("imports a version-one collection and keeps unsaved draft text as its own note", async () => {
    const note = { ...richNote, id: String(richNote.id), revision: 0, createdAt: null, updatedAt: null };
    const draft = {
      id: "migrated-draft",
      revision: 0,
      noteId: note.id,
      baseRevision: 0,
      noteContent: note.noteContent,
    };
    const collection = { schemaVersion: 1, revision: 0, notes: [note], draft };
    const checkpoint = {
      schemaVersion: 1,
      revision: 3,
      draft: { ...draft, revision: 3, noteContent: content("Unsaved") },
    };
    const source = { "noteIt.notes": collection, "noteIt.draft": checkpoint };

    await openEditor(source);

    expect(await editorText(page)).toBe("Unsaved");
    expect(await readStoredNotes()).toMatchObject([
      { ...note, noteContent: withStoredImages(note.noteContent), sortKey: 0 },
      { id: "migrated-draft", title: "Unsaved", noteContent: content("Unsaved"), revision: 0 },
    ]);
    expect(
      await browser.evaluate(control, 'return extension.storage.local.get(["noteIt.notes", "noteIt.draft"]);'),
    ).toEqual(source);
  });

  it("rejects a conflicting edit without replacing local text or the stored note", async () => {
    const other = await openStaleEditor();
    const stored = await readNotes();

    await enterText(other, "Second view");

    await waitFor(other, 'document.querySelector(\'[role="alert"]\')?.textContent.includes("changed in another view")');
    expect(await editorText(other)).toBe("Second view");
    expect(await readNotes()).toEqual(stored);
  });

  it("saves a recovery copy without replacing the note edited in the other view", async () => {
    const other = await openStaleEditor();
    await enterText(other, "Second view");
    await waitFor(other, 'document.querySelector(\'[role="alert"]\')?.textContent.includes("changed in another view")');

    await browser.evaluate(
      other,
      `
      Array.from(document.querySelectorAll('button')).find(button => button.textContent === 'Save a copy').click();
    `,
    );

    await waitFor(other, 'document.querySelector("output")?.textContent === "Saved a copy to Collections"');
    expect(await readNotes()).toMatchObject([
      { id: String(richNote.id), title: "First view" },
      { title: "Second view" },
    ]);
  });

  it("captures a page through the background and opens the styled crop preview iframe", async () => {
    const site = await openExtraPage(siteUrl);
    await browser.activate(site);

    const response = await browser.evaluate(
      control,
      `
        const tab = (await extension.tabs.query({})).find(tab => tab.url === ${JSON.stringify(siteUrl)});
        return extension.runtime.sendMessage({ message: 0, tab });
      `,
    );
    expect(response).toEqual({ ok: true });
    await waitFor(site, "document.querySelector('img[alt=\"frozen screen to take screenshot\"]')?.naturalWidth > 0");
    for (const [type, x, y] of [
      ["mousedown", 10, 10],
      ["mousemove", 350, 150],
      ["mouseup", 350, 150],
    ]) {
      await browser.evaluate(
        site,
        `
          document.querySelector('[role="presentation"]').dispatchEvent(
            new MouseEvent(${JSON.stringify(type)}, { bubbles:true, clientX:${x}, clientY:${y} }));
        `,
      );
      if (type === "mousemove") {
        await waitFor(
          site,
          String.raw`document.querySelector("[role=\"presentation\"] .crop-area-shadow")?.style.width === "340px"`,
        );
      }
    }
    await waitFor(site, 'document.querySelector("#OCRFrame")');
    const frame = await browser.frame(site);

    await waitFor(frame, 'document.querySelector("img")?.naturalWidth > 0');
    expect(
      await browser.evaluate(
        frame,
        `return {
        storage: typeof extension.storage.local.get,
        headingSize: getComputedStyle(document.querySelector('h3')).fontSize,
        width: document.querySelector('img').naturalWidth / devicePixelRatio
      };`,
      ),
    ).toEqual({ storage: "function", headingSize: "20px", width: 340 });
  });

  it("recognizes screenshot text and writes it to the clipboard", async () => {
    await openScreenshot();

    await click(page, '[title="Convert to text "]');

    await waitFor(page, 'document.body.textContent.includes("Text copied")');
    expect(await browser.evaluate(page, "return navigator.clipboard.readText();")).toMatch(/NOTE IT OCR TEST/);
  });

  it("copies the screenshot as PNG clipboard data", async () => {
    await openScreenshot();

    await click(page, '[title="Copy Image "]');

    await waitFor(page, 'document.body.textContent.includes("Image copied")');
    expect(
      await browser.evaluate(page, "return (await navigator.clipboard.read()).flatMap(item => item.types);"),
    ).toContain("image/png");
  });

  it("downloads the screenshot as a PNG file", async () => {
    await openScreenshot();

    await click(page, '[title="Download image"]');

    const png = await waitForDownload("cropped-image.png", (contents) => contents.subarray(1, 4).toString() === "PNG");
    expect(png.subarray(1, 4).toString()).toBe("PNG");
  });

  it("recognizes a clipboard image and replaces it with the extracted text", async () => {
    const image = await createImage();
    await openEditor();
    await browser.evaluate(page, "document.querySelector('[aria-label=\"OCR\"]').click();");
    await waitFor(page, "document.querySelector('[name=\"paste-from-clipboard\"]')?.disabled === false");
    await browser.evaluate(
      page,
      `
      const blob = await (await fetch(${JSON.stringify(image)})).blob();
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    `,
    );

    await click(page, '[name="paste-from-clipboard"]');

    await expect
      .poll(() => browser.evaluate(page, "return navigator.clipboard.readText();"), { timeout: 20_000 })
      .toMatch(/NOTE IT OCR TEST/);
  });

  it("downloads a text PDF from the shared editor", async () => {
    await openEditor();
    await enterText(page, "Shared PDF export");

    await chooseFromMore(page, "Download note as PDF");

    const document = await waitForDownload(
      "note-it.pdf",
      (contents) => contents.subarray(0, 5).toString() === "%PDF-" && contents.includes("%%EOF"),
    );
    expect(document.subarray(0, 5).toString()).toBe("%PDF-");
  });

  it("downloads a PDF with a PNG image under the extension CSP", async () => {
    await openEditor({ currentNote: richNote });
    await waitFor(page, "document.querySelector('[contenteditable=\"true\"] h2')");

    await chooseFromMore(page, "Download note as PDF");

    const document = await waitForDownload(
      "note-it.pdf",
      (contents) => contents.subarray(0, 5).toString() === "%PDF-" && contents.includes("%%EOF"),
    );
    const loading = getDocument({ data: new Uint8Array(document) });
    try {
      const pdf = await loading.promise;
      const firstPage = await pdf.getPage(1);
      const operations = await firstPage.getOperatorList();
      expect(document.subarray(0, 5).toString()).toBe("%PDF-");
      expect(operations.fnArray).toContain(OPS.paintImageXObject);
    } finally {
      await loading.destroy();
    }
  });

  it("downloads a Markdown ZIP with the note images", async () => {
    await openEditor({ currentNote: richNote, notes: [richNote] });
    await waitFor(page, "document.querySelector('[contenteditable=\"true\"] h2')");

    await chooseFromMore(page, "Download note as Markdown");

    await expect.poll(findMarkdownArchive, { timeout: 20_000 }).toBeDefined();
    const archiveName = (await findMarkdownArchive()) ?? "";

    const archive = await waitForDownload(archiveName, (contents) => contents.includes("PK\u0003\u0004"));
    const entries = unzipSync(new Uint8Array(archive));
    const markdown = entries["Legacy heading.md"];
    if (!markdown) throw new Error("Missing Markdown entry.");
    const text = strFromU8(markdown);
    const images = Object.keys(entries).filter((name) => name.startsWith("assets/"));
    expect(images).toHaveLength(1);
    const imageName = images[0];
    if (!imageName) throw new Error("Missing image entry.");
    expect(imageName).toMatch(/^assets\/[\w-]+\.png$/);
    expect(text).toContain("## Legacy heading");
    expect(text).toContain("<u>***Styled text***</u>");
    expect(text).toContain("[a link](https://example.com/)");
    expect(text).toContain("const saved = true;");
    expect(text).toContain(`![Saved image](${imageName})`);
    expect(entries[imageName]?.subarray(0, 8)).toEqual(new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]));
  });
});
