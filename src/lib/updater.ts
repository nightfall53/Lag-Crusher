export type UpdateInfo = {
  version: string;
  url: string;
  downloadUrl?: string;
};

const RELEASES_API = "https://api.github.com/repos/nightfall53/Lag-Crusher/releases/latest";

/** True when `candidate` is a strictly greater semver than `current`. */
export function isNewerVersion(candidate: string, current: string): boolean {
  const parse = (v: string) =>
    v
      .trim()
      .replace(/^v/i, "")
      .split(".")
      .map((part) => {
        const n = parseInt(part, 10);
        return Number.isNaN(n) ? 0 : n;
      });
  const a = parse(candidate);
  const b = parse(current);
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0);
    if (diff !== 0) return diff > 0;
  }
  return false;
}

/**
 * Checks GitHub for the latest release. Returns info about the new
 * version only when it is strictly newer than `currentVersion`.
 * Any failure (offline, rate-limited, malformed response) yields null.
 */
export async function checkForUpdate(currentVersion: string): Promise<UpdateInfo | null> {
  try {
    const res = await fetch(RELEASES_API, {
      headers: { Accept: "application/vnd.github+json" },
    });
    if (!res.ok) return null;
    const data: unknown = await res.json();
    if (!data || typeof data !== "object") return null;

    const record = data as Record<string, unknown>;
    const tag = typeof record.tag_name === "string" ? record.tag_name.replace(/^v/i, "") : "";
    if (!tag || !isNewerVersion(tag, currentVersion)) return null;

    const assets = Array.isArray(record.assets) ? record.assets : [];
    const apk = assets.find(
      (a) =>
        a &&
        typeof a === "object" &&
        typeof (a as Record<string, unknown>).name === "string" &&
        ((a as Record<string, unknown>).name as string).toLowerCase().endsWith(".apk"),
    ) as Record<string, unknown> | undefined;

    return {
      version: tag,
      url: typeof record.html_url === "string" ? record.html_url : "",
      downloadUrl: typeof apk?.browser_download_url === "string" ? apk.browser_download_url : undefined,
    };
  } catch {
    return null;
  }
}
