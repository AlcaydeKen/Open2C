function triggerBlobDownload(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/** Starts a local file download from text. No network call is made. */
export function downloadTextFile(
  filename: string,
  text: string,
  mimeType = 'application/json',
): void {
  triggerBlobDownload(filename, new Blob([text], { type: mimeType }));
}

/** Starts a local binary file download. No network call is made. */
export function downloadBytesFile(
  filename: string,
  bytes: Uint8Array,
  mimeType = 'application/octet-stream',
): void {
  const copy = new Uint8Array(bytes);
  triggerBlobDownload(filename, new Blob([copy.buffer], { type: mimeType }));
}
