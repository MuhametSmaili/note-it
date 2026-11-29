import { pathToFileURL } from "node:url";
import { compareChromeVersions, releaseVersion } from "./release-version.mts";

const itemId = "gkfjolpbhbinhoaehiejoglclongclld";
const completedSubmissions = new Set(["REJECTED", "CANCELLED"]);

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Set ${name} before checking the Chrome Web Store.`);
  return value;
}

function jsonObject(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("Expected a JSON object from Google.");
  }
  return { ...value };
}

async function fetchStoreStatus(publisherId: string): Promise<Record<string, unknown>> {
  const token = requiredEnv("CHROME_WEB_STORE_ACCESS_TOKEN");
  const resource = `publishers/${encodeURIComponent(publisherId)}/items/${itemId}`;
  const response = await fetch(`https://chromewebstore.googleapis.com/v2/${resource}:fetchStatus`, {
    method: "GET",
    headers: { Authorization: `Bearer ${token}` },
    redirect: "error",
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`Chrome Web Store status check failed (HTTP ${response.status}).`);
  return jsonObject(await response.json());
}

function revisionVersions(revision: unknown): string[] {
  const { distributionChannels } = jsonObject(revision);
  if (!Array.isArray(distributionChannels) || distributionChannels.length === 0) {
    throw new Error("The Chrome Web Store did not report a version for the revision.");
  }
  return distributionChannels.map((channel: unknown) => {
    const { crxVersion } = jsonObject(channel);
    if (typeof crxVersion !== "string") throw new Error("The Chrome Web Store did not report a package version.");
    return crxVersion;
  });
}

export async function checkChromeRelease(tag: string) {
  const version = releaseVersion(tag);
  const status = await fetchStoreStatus(requiredEnv("CHROME_WEB_STORE_PUBLISHER_ID"));
  const { itemId: receivedItemId, takenDown, lastAsyncUploadState } = status;
  if (receivedItemId !== itemId) throw new Error("The Chrome Web Store response is for a different item.");
  if (takenDown === true) throw new Error("The Chrome Web Store listing has been taken down. Check the dashboard.");
  if (lastAsyncUploadState === "IN_PROGRESS") throw new Error("A Chrome Web Store upload is still processing.");

  const publishedVersions = revisionVersions(status.publishedItemRevisionStatus);
  const submittedRevision = status.submittedItemRevisionStatus;
  const submittedVersions = submittedRevision === undefined ? [] : revisionVersions(submittedRevision);
  if (submittedRevision !== undefined) {
    const { state } = jsonObject(submittedRevision);
    if (typeof state !== "string" || !completedSubmissions.has(state)) {
      throw new Error("The Chrome Web Store has an outstanding submission. Check the dashboard before releasing.");
    }
  }
  for (const current of [...publishedVersions, ...submittedVersions]) {
    if (compareChromeVersions(version, current) <= 0) {
      throw new Error(`Release version ${version} must be greater than Store version ${current}.`);
    }
  }

  return { version, publishedVersions: [...new Set(publishedVersions)], warned: status.warned === true };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { version, publishedVersions, warned } = await checkChromeRelease(requiredEnv("EXTENSION_RELEASE_TAG"));
  process.stdout.write(`Store access confirmed. Published: ${publishedVersions.join(", ")}. Next: ${version}.\n`);
  if (warned) console.warn("The Store listing has a warning. Check the Developer Dashboard before submitting.");
}
