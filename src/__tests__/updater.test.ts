import { describe, it, expect, vi, afterEach } from "vitest";
import { isNewerVersion, checkForUpdate } from "@/lib/updater";

describe("isNewerVersion", () => {
  it("detects a newer minor version", () => {
    expect(isNewerVersion("1.4.0", "1.3.0")).toBe(true);
  });

  it("detects a newer patch version", () => {
    expect(isNewerVersion("1.3.1", "1.3.0")).toBe(true);
  });

  it("is false for the same version", () => {
    expect(isNewerVersion("1.3.0", "1.3.0")).toBe(false);
  });

  it("is false for older versions", () => {
    expect(isNewerVersion("1.2.9", "1.3.0")).toBe(false);
  });

  it("handles a leading v and missing parts", () => {
    expect(isNewerVersion("v1.4", "1.3.0")).toBe(true);
    expect(isNewerVersion("1.3", "1.3.0")).toBe(false);
  });
});

describe("checkForUpdate", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const releasePayload = {
    tag_name: "1.4.0",
    html_url: "https://github.com/nightfall53/Lag-Crusher/releases/tag/1.4.0",
    assets: [
      { name: "LagCrusher.aab", browser_download_url: "https://example.com/app.aab" },
      { name: "LagCrusher.apk", browser_download_url: "https://example.com/app.apk" },
    ],
  };

  it("returns update info with the APK download URL when newer exists", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(JSON.stringify(releasePayload), { status: 200 })),
    );
    const info = await checkForUpdate("1.3.0");
    expect(info).toEqual({
      version: "1.4.0",
      url: "https://github.com/nightfall53/Lag-Crusher/releases/tag/1.4.0",
      downloadUrl: "https://example.com/app.apk",
    });
  });

  it("returns null when already on the latest version", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(JSON.stringify(releasePayload), { status: 200 })),
    );
    expect(await checkForUpdate("1.4.0")).toBeNull();
  });

  it("returns null on HTTP error and on network failure", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("nope", { status: 403 })));
    expect(await checkForUpdate("1.3.0")).toBeNull();

    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    expect(await checkForUpdate("1.3.0")).toBeNull();
  });
});
