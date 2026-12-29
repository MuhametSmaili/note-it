import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { checkChromeRelease, stageChromeRelease } from "../chrome-web-store.mts";
import { releaseVersion } from "../release-version.mts";

const publisher = "test-publisher";
const item = "gkfjolpbhbinhoaehiejoglclongclld";
const resource = `publishers/${publisher}/items/${item}`;
const archive = Uint8Array.from([0x50, 0x4b, 3, 4]);
const published = {
  itemId: item,
  publishedItemRevisionStatus: {
    state: "PUBLISHED",
    distributionChannels: [{ crxVersion: "1.3.0", deployPercentage: 100 }],
  },
};

function submission(state: string, crxVersion = "1.4.0") {
  return { ...published, submittedItemRevisionStatus: { state, distributionChannels: [{ crxVersion }] } };
}

beforeEach(() => {
  vi.stubEnv("CHROME_WEB_STORE_PUBLISHER_ID", publisher);
  vi.stubEnv("CHROME_WEB_STORE_ACCESS_TOKEN", "test-token");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it("only reads the item's status with the service account access token", async () => {
  const google = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(Response.json(published));

  await expect(checkChromeRelease("v1.4.0")).resolves.toMatchObject({
    version: "1.4.0",
    publishedVersions: ["1.3.0"],
  });
  expect(google).toHaveBeenCalledTimes(1);
  expect(google).toHaveBeenCalledWith(
    `https://chromewebstore.googleapis.com/v2/${resource}:fetchStatus`,
    expect.objectContaining({ method: "GET", headers: new Headers({ Authorization: "Bearer test-token" }) }),
  );
});

it("reports when the service account cannot access the Store listing", async () => {
  vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(Response.json({}, { status: 403 }));

  await expect(checkChromeRelease("v1.4.0")).rejects.toThrow("Chrome Web Store fetchStatus failed (HTTP 403)");
});

it("reports Google's upload rejection without exposing the access token or control characters", async () => {
  const google = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(Response.json(published))
    .mockResolvedValueOnce(
      Response.json(
        {
          error: {
            status: "INVALID_ARGUMENT",
            message: "Invalid package.\nCheck the additional details.",
            details: [
              {
                "@type": "type.googleapis.com/google.rpc.BadRequest",
                fieldViolations: [
                  { field: "manifest", description: "Invalid manifest field.\nRequest token: test-token" },
                ],
              },
            ],
          },
        },
        { status: 400 },
      ),
    );

  await expect(stageChromeRelease("v1.4.0", archive)).rejects.toHaveProperty(
    "message",
    "Chrome Web Store upload failed (HTTP 400): INVALID_ARGUMENT: Invalid package. Check the additional details. " +
      'Details: [{"@type":"type.googleapis.com/google.rpc.BadRequest",' +
      String.raw`"fieldViolations":[{"field":"manifest","description":"Invalid manifest field.\nRequest token: [redacted]"}]}]`,
  );
  expect(google).toHaveBeenCalledTimes(2);
});

it("rejects a release that does not increase the Store version", async () => {
  vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(Response.json(published));

  await expect(checkChromeRelease("v1.3.0")).rejects.toThrow("must be greater than Store version 1.3.0");
});

it("rejects a release while a Chrome submission is in review", async () => {
  vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(Response.json(submission("PENDING_REVIEW", "1.3.1")));

  await expect(checkChromeRelease("v1.4.0")).rejects.toThrow("has an outstanding submission");
});

it("uploads the tested ZIP and requests staged publication", async () => {
  const google = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(Response.json(published))
    .mockResolvedValueOnce(Response.json({ uploadState: "SUCCEEDED", crxVersion: "1.4.0" }))
    .mockResolvedValueOnce(Response.json(published))
    .mockResolvedValueOnce(Response.json({ state: "PENDING_REVIEW" }))
    .mockResolvedValueOnce(Response.json(submission("PENDING_REVIEW")));

  await expect(stageChromeRelease("v1.4.0", archive)).resolves.toEqual({ version: "1.4.0", state: "PENDING_REVIEW" });
  expect(google).toHaveBeenNthCalledWith(
    2,
    `https://chromewebstore.googleapis.com/upload/v2/${resource}:upload`,
    expect.objectContaining({ method: "POST", body: archive }),
  );
  expect(google).toHaveBeenNthCalledWith(
    4,
    `https://chromewebstore.googleapis.com/v2/${resource}:publish`,
    expect.objectContaining({ method: "POST", body: JSON.stringify({ publishType: "STAGED_PUBLISH" }) }),
  );
});

it("waits for package processing before it submits the revision", async () => {
  const processed = { ...published, lastAsyncUploadState: "SUCCEEDED" };
  const google = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(Response.json(published))
    .mockResolvedValueOnce(Response.json({ uploadState: "IN_PROGRESS" }))
    .mockResolvedValueOnce(Response.json(processed))
    .mockResolvedValueOnce(Response.json(processed))
    .mockResolvedValueOnce(Response.json({ state: "PENDING_REVIEW" }))
    .mockResolvedValueOnce(Response.json(submission("PENDING_REVIEW")));

  await expect(stageChromeRelease("v1.4.0", archive)).resolves.toMatchObject({ state: "PENDING_REVIEW" });
  expect(google).toHaveBeenNthCalledWith(
    5,
    `https://chromewebstore.googleapis.com/v2/${resource}:publish`,
    expect.objectContaining({ method: "POST" }),
  );
});

it.each(["PENDING_REVIEW", "STAGED"])("makes no changes when the requested version is already %s", async (state) => {
  const google = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(Response.json(submission(state)));

  await expect(stageChromeRelease("v1.4.0", archive)).resolves.toEqual({ version: "1.4.0", state });
  expect(google).toHaveBeenCalledTimes(1);
});

it("does not submit if another revision enters review during the upload", async () => {
  const google = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(Response.json(published))
    .mockResolvedValueOnce(Response.json({ uploadState: "SUCCEEDED", crxVersion: "1.4.0" }))
    .mockResolvedValueOnce(Response.json(submission("PENDING_REVIEW", "1.3.1")));

  await expect(stageChromeRelease("v1.4.0", archive)).rejects.toThrow("has an outstanding submission");
  expect(google).toHaveBeenCalledTimes(3);
});

it.each(["v1.4", "v1.4.0-beta.1", "v01.4.0", "v0.0.0", "v65536.1.0"])("rejects invalid tag %s", (tag) => {
  expect(() => releaseVersion(tag)).toThrow(/Use a stable release tag|Invalid Chrome extension version/);
});
