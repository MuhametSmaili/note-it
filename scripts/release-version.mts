function chromeVersionParts(version: string): number[] {
  const parts = version.split(".").map(Number);
  if (
    !/^(?:0|[1-9]\d{0,4})(?:\.(?:0|[1-9]\d{0,4})){0,3}$/.test(version) ||
    parts.every((part) => part === 0) ||
    parts.some((part) => part > 65535)
  ) {
    throw new Error(`Invalid Chrome extension version: ${version}`);
  }
  return parts;
}

export function releaseVersion(tag: string): string {
  if (!/^v\d+\.\d+\.\d+$/.test(tag)) throw new Error("Use a stable release tag in the form vX.Y.Z.");
  const version = tag.slice(1);
  chromeVersionParts(version);
  return version;
}

export function compareChromeVersions(left: string, right: string): number {
  const leftParts = chromeVersionParts(left);
  const rightParts = chromeVersionParts(right);
  for (let index = 0; index < 4; index++) {
    const difference = (leftParts[index] ?? 0) - (rightParts[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}
