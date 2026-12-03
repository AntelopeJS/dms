const HOST = /^(?:[\w-]+(?:\.[\w-]+)*|\[[\da-f:.]+\])$/i;

function httpOrigin(entry: string): string | undefined {
  if (!URL.canParse(entry)) return undefined;
  const url = new URL(entry);
  const isOrigin = url.origin === entry.replace(/\/$/, "");
  return /^https?:$/.test(url.protocol) && isOrigin && HOST.test(url.hostname)
    ? url.origin
    : undefined;
}

/**
 * The `frame-ancestors` policy of `/dms-preview`: the dashboard itself, plus
 * each http origin `allowed` lists (separated by spaces or commas). Anything
 * else in it, a wildcard, a keyword, a path, is left out.
 */
export function previewFrameAncestors(allowed: string | undefined): string {
  const origins = (allowed ?? "")
    .split(/[\s,]+/)
    .flatMap((entry) => httpOrigin(entry) ?? []);
  return ["frame-ancestors", "'self'", ...new Set(origins)].join(" ");
}
