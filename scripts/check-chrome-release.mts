import { pathToFileURL } from "node:url";
import { compareChromeVersions, releaseVersion } from "./release-version.mts";

const itemId = "gkfjolpbhbinhoaehiejoglclongclld";
const completedSubmissions = new Set(["REJECTED", "CANCELLED"]);
const publishScope = "https://www.googleapis.com/auth/chromewebstore";

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Set ${name} before checking the Chrome Web Store.`);
  if (/[\s"]/.test(value)) throw new Error(`${name} contains whitespace or quotes. Paste only the value.`);
  return value;
}

function jsonObject(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("Expected a JSON object from Google.");
  }
  return { ...value };
}

async function googleRequest(action: string, url: string, request: RequestInit): Promise<Record<string, unknown>> {
  const response = await fetch(url, { ...request, redirect: "error", signal: AbortSignal.timeout(30_000) });
  if (!response.ok) {
    const result: unknown = await response.json().catch(() => null);
    const reason = result && typeof result === "object" && "error" in result ? result.error : undefined;
    const code = typeof reason === "string" && /^[a-z_]+$/.test(reason) ? `: ${reason}` : "";
    throw new Error(`${action} failed (HTTP ${response.status}${code}).`);
  }
  return jsonObject(await response.json());
}

async function fetchStoreStatus(publisherId: string): Promise<Record<string, unknown>> {
  const credentials = new URLSearchParams({
    client_id: requiredEnv("GOOGLE_CLIENT_ID"),
    client_secret: requiredEnv("GOOGLE_CLIENT_SECRET"),
    refresh_token: requiredEnv("GOOGLE_REFRESH_TOKEN"),
    grant_type: "refresh_token",
  });
  const token = await googleRequest("Google token exchange", "https://oauth2.googleapis.com/token", {
    method: "POST",
    body: credentials,
  });
  if (typeof token.access_token !== "string" || !token.access_token) {
    throw new Error("Google did not return an access token.");
  }
  if (typeof token.scope !== "string" || !token.scope.split(/\s+/).includes(publishScope)) {
    throw new Error("The Google refresh token must grant the Chrome Web Store publishing scope.");
  }
  return googleRequest(
    "Chrome Web Store status check",
    `https://chromewebstore.googleapis.com/v2/publishers/${encodeURIComponent(publisherId)}/items/${itemId}:fetchStatus`,
    { headers: { Authorization: `Bearer ${token.access_token}` } },
  );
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
