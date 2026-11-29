import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { checkChromeRelease } from "../check-chrome-release.mts";
import { releaseVersion } from "../release-version.mts";

const publisher = "test-publisher";
const item = "gkfjolpbhbinhoaehiejoglclongclld";
const scope = "https://www.googleapis.com/auth/chromewebstore";
const published = {
  itemId: item,
  publishedItemRevisionStatus: {
    state: "PUBLISHED",
    distributionChannels: [{ crxVersion: "1.3.0", deployPercentage: 100 }],
  },
};

beforeEach(() => {
  vi.stubEnv("CHROME_WEB_STORE_PUBLISHER_ID", publisher);
  vi.stubEnv("GOOGLE_CLIENT_ID", "test-client");
  vi.stubEnv("GOOGLE_CLIENT_SECRET", "test-secret");
  vi.stubEnv("GOOGLE_REFRESH_TOKEN", "test-refresh-token");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it("exchanges the refresh token and only reads the item's status", async () => {
  const google = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(Response.json({ access_token: "test-token", scope }))
    .mockResolvedValueOnce(Response.json(published));

  await expect(checkChromeRelease("v1.4.0")).resolves.toMatchObject({
    version: "1.4.0",
    publishedVersions: ["1.3.0"],
  });
  expect(google).toHaveBeenCalledTimes(2);
  expect(google).toHaveBeenNthCalledWith(
    2,
    `https://chromewebstore.googleapis.com/v2/publishers/${publisher}/items/${item}:fetchStatus`,
    expect.objectContaining({ headers: { Authorization: "Bearer test-token" } }),
  );
});

it("rejects a refresh token with read-only access", async () => {
  vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
    Response.json({ access_token: "test-token", scope: `${scope}.readonly` }),
  );

  await expect(checkChromeRelease("v1.4.0")).rejects.toThrow("must grant the Chrome Web Store publishing scope");
});

it("rejects a release that does not increase the Store version", async () => {
  vi.spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(Response.json({ access_token: "test-token", scope }))
    .mockResolvedValueOnce(Response.json(published));

  await expect(checkChromeRelease("v1.3.0")).rejects.toThrow("must be greater than Store version 1.3.0");
});

it("rejects a release while a Chrome submission is in review", async () => {
  vi.spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(Response.json({ access_token: "test-token", scope }))
    .mockResolvedValueOnce(
      Response.json({
        ...published,
        submittedItemRevisionStatus: { state: "PENDING_REVIEW", distributionChannels: [{ crxVersion: "1.3.1" }] },
      }),
    );

  await expect(checkChromeRelease("v1.4.0")).rejects.toThrow("has an outstanding submission");
});

it.each(["v1.4", "v1.4.0-beta.1", "v01.4.0", "v0.0.0", "v65536.1.0"])("rejects invalid tag %s", (tag) => {
  expect(() => releaseVersion(tag)).toThrow(/Use a stable release tag|Invalid Chrome extension version/);
});
