/**
 * Download a blob as a file with the given name. Firefox reads the URL only after the user selects a location, which
 * can take any time, so the URL stays until the page goes away.
 */
export function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);

  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = "none";

  document.body.append(anchor);
  anchor.click();
  anchor.remove();

  window.addEventListener("pagehide", () => URL.revokeObjectURL(url), { once: true });
}
