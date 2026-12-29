import { readFile } from "node:fs/promises";
import { setTimeout } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { compareChromeVersions, releaseVersion } from "./release-version.mts";

const itemId = "gkfjolpbhbinhoaehiejoglclongclld";
const completedSubmissions = new Set(["REJECTED", "CANCELLED"]);
const stagedSubmissionStates = new Set(["PENDING_REVIEW", "STAGED"]);

type Revision = { state: string; versions: string[] };
type StoreStatus = {
  published: Revision;
  submitted: Revision | null;
  uploadState: unknown;
  warned: boolean;
};

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Set ${name} before contacting the Chrome Web Store.`);
  return value;
}

function jsonObject(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("Expected a JSON object from Google.");
  }
  return { ...value };
}

async function storeErrorDetail(response: Response, token: string): Promise<string> {
  const body: unknown = await response.json().catch(() => null);
  if (typeof body !== "object" || body === null || !("error" in body)) return "";
  const error = body.error;
  if (typeof error !== "object" || error === null) return "";
  const detail = [
    "status" in error && typeof error.status === "string" ? error.status : "",
    "message" in error && typeof error.message === "string" ? error.message : "",
  ]
    .filter(Boolean)
    .join(": ")
    .replaceAll(token, "[redacted]")
    .replaceAll(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, " ")
    .trim()
    .slice(0, 500);

  if (!("details" in error) || !Array.isArray(error.details) || error.details.length === 0) return detail;
  const structured = JSON.stringify(error.details)
    .replaceAll(token, "[redacted]")
    .replaceAll(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, " ")
    .slice(0, 4_000);
  return [detail, `Details: ${structured}`].filter(Boolean).join(" ");
}

async function storeRequest(operation: "fetchStatus" | "upload" | "publish", body?: BodyInit) {
  const publisherId = requiredEnv("CHROME_WEB_STORE_PUBLISHER_ID");
  const token = requiredEnv("CHROME_WEB_STORE_ACCESS_TOKEN");
  const resource = `publishers/${encodeURIComponent(publisherId)}/items/${itemId}`;
  const endpoint = operation === "upload" ? "upload/v2" : "v2";
  const headers = new Headers({ Authorization: `Bearer ${token}` });
  if (operation === "upload") headers.set("Content-Type", "application/zip");
  if (operation === "publish") headers.set("Content-Type", "application/json");
  const response = await fetch(`https://chromewebstore.googleapis.com/${endpoint}/${resource}:${operation}`, {
    method: operation === "fetchStatus" ? "GET" : "POST",
    headers,
    body: body ?? null,
    redirect: "error",
    signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) {
    const detail = await storeErrorDetail(response, token);
    throw new Error(`Chrome Web Store ${operation} failed (HTTP ${response.status})${detail ? `: ${detail}` : "."}`);
  }
  return jsonObject(await response.json());
}

function readRevision(revision: unknown): Revision {
  const { distributionChannels, state } = jsonObject(revision);
  if (typeof state !== "string") throw new Error("The Chrome Web Store did not report a revision state.");
  if (!Array.isArray(distributionChannels) || distributionChannels.length === 0) {
    throw new Error("The Chrome Web Store did not report a version for the revision.");
  }
  const versions = distributionChannels.map((channel: unknown) => {
    const { crxVersion } = jsonObject(channel);
    if (typeof crxVersion !== "string") throw new Error("The Chrome Web Store did not report a package version.");
    return crxVersion;
  });
  return { state, versions };
}

async function fetchStoreStatus(): Promise<StoreStatus> {
  const status = await storeRequest("fetchStatus");
  const { takenDown, lastAsyncUploadState, submittedItemRevisionStatus } = status;
  if (status.itemId !== itemId) throw new Error("The Chrome Web Store response is for a different item.");
  if (takenDown === true) throw new Error("The Chrome Web Store listing has been taken down. Check the dashboard.");
  return {
    published: readRevision(status.publishedItemRevisionStatus),
    submitted: submittedItemRevisionStatus === undefined ? null : readRevision(submittedItemRevisionStatus),
    uploadState: lastAsyncUploadState,
    warned: status.warned === true,
  };
}

function requireNewVersion(version: string, status: StoreStatus) {
  if (status.uploadState === "IN_PROGRESS") throw new Error("A Chrome Web Store upload is still processing.");
  if (status.submitted && !completedSubmissions.has(status.submitted.state)) {
    throw new Error("The Chrome Web Store has an outstanding submission. Check the dashboard before releasing.");
  }
  for (const current of [...status.published.versions, ...(status.submitted?.versions ?? [])]) {
    if (compareChromeVersions(version, current) <= 0) {
      throw new Error(`Release version ${version} must be greater than Store version ${current}.`);
    }
  }
}

export async function checkChromeRelease(tag: string) {
  const version = releaseVersion(tag);
  const status = await fetchStoreStatus();
  requireNewVersion(version, status);
  return { version, publishedVersions: [...new Set(status.published.versions)], warned: status.warned };
}

function hasVersion(revision: Revision, version: string): boolean {
  return revision.versions.some((current) => compareChromeVersions(current, version) === 0);
}

function stagedVersion(status: StoreStatus, version: string): string | undefined {
  const submitted = status.submitted;
  if (submitted && stagedSubmissionStates.has(submitted.state) && hasVersion(submitted, version)) {
    return submitted.state;
  }
  return undefined;
}

async function waitForStoreStatus(check: (status: StoreStatus) => boolean, timeoutMessage: string) {
  for (let attempt = 0; attempt < 24; attempt++) {
    const status = await fetchStoreStatus();
    if (check(status)) return status;
    await setTimeout(5_000);
  }
  throw new Error(timeoutMessage);
}

async function uploadPackage(version: string, archive: Uint8Array<ArrayBuffer>) {
  const upload = await storeRequest("upload", archive);
  if (upload.uploadState === "SUCCEEDED" && upload.crxVersion === version) return;
  if (upload.uploadState !== "IN_PROGRESS") throw new Error(`The Store did not verify the ${version} upload.`);
  await waitForStoreStatus(({ uploadState }) => {
    if (uploadState === "FAILED") throw new Error("Chrome Web Store package processing failed.");
    return uploadState === "SUCCEEDED";
  }, "The Chrome Web Store upload is still processing. Check the dashboard before retrying.");
}

export async function stageChromeRelease(tag: string, archive: Uint8Array<ArrayBuffer>) {
  const version = releaseVersion(tag);
  const status = await fetchStoreStatus();
  if (hasVersion(status.published, version)) return { version, state: status.published.state };
  const staged = stagedVersion(status, version);
  if (staged) return { version, state: staged };

  requireNewVersion(version, status);
  await uploadPackage(version, archive);
  requireNewVersion(version, await fetchStoreStatus());
  const submission = await storeRequest("publish", JSON.stringify({ publishType: "STAGED_PUBLISH" }));
  if (typeof submission.state !== "string" || !stagedSubmissionStates.has(submission.state)) {
    throw new Error(`The Store did not confirm a staged submission for ${version}. Check the dashboard.`);
  }
  const verified = await waitForStoreStatus(
    (current) => stagedVersion(current, version) !== undefined,
    `The Store did not confirm the submitted version ${version}. Check the dashboard before retrying.`,
  );
  return { version, state: stagedVersion(verified, version) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , action, archive] = process.argv;
  const tag = requiredEnv("EXTENSION_RELEASE_TAG");
  if (action === "check") {
    const { version, publishedVersions, warned } = await checkChromeRelease(tag);
    process.stdout.write(`Store access confirmed. Published: ${publishedVersions.join(", ")}. Next: ${version}.\n`);
    if (warned) console.warn("The Store listing has a warning. Check the Developer Dashboard before submitting.");
  } else if (action === "stage" && archive) {
    const { version, state } = await stageChromeRelease(tag, await readFile(archive));
    process.stdout.write(`Chrome Web Store ${version}: ${state}.\n`);
  } else {
    throw new Error("Use chrome-web-store.mts check or chrome-web-store.mts stage <zip>.");
  }
}
