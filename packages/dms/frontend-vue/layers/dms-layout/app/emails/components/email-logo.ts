const ROOT_PATH = "/";
const WEB_PROTOCOLS = ["http:", "https:"];
const SVG_PATH = /\.svg(?:[?#]|$)/i;
const LOCAL_HOSTS = ["localhost", "0.0.0.0", "[::]", "[::1]"];
const INLINE_RASTER =
  /^data:image\/(?:png|jpeg|gif|webp);base64,[a-z0-9+/]+=*$/i;
const LOCAL_SUFFIXES = [".localhost", ".local", ".internal"];
const PRIVATE_ADDRESSES = [
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^169\.254\./,
  /^\[f[cd][0-9a-f]{0,2}:/i,
  /^\[fe[89ab][0-9a-f]:/i,
];

function absoluteUrl(path: string, clientBaseUrl: string): URL | null {
  const source = path.startsWith(ROOT_PATH) ? `${clientBaseUrl}${path}` : path;
  try {
    return new URL(source);
  } catch {
    return null;
  }
}

/** Whether a mail client out on the internet can reach `hostname`. */
export function isPublicEmailHost(hostname: string): boolean {
  const name = hostname.toLowerCase();
  if (LOCAL_HOSTS.includes(name)) return false;
  if (LOCAL_SUFFIXES.some((suffix) => name.endsWith(suffix))) return false;
  return !PRIVATE_ADDRESSES.some((pattern) => pattern.test(name));
}

/**
 * Which logo URL an email may carry. A recipient's mail client fetches the
 * image from the internet, so it needs an absolute public http(s) URL; Gmail
 * and Outlook also refuse SVG. A logo that fails either test is left out
 * rather than drawn as a broken image.
 *
 * The logo URL an email may use: `logoPath` made absolute against
 * `clientBaseUrl` when it starts with `/`, or `""` when it is an SVG, not
 * http(s), or served from a host a mail client cannot reach (localhost, a
 * private address).
 *
 * In a `preview` (the design system's local development build), the author
 * reads the e-mail on this machine: a logo on a private host, and an inlined
 * PNG, JPEG, GIF or WebP, are kept. SVG stays out, as mail clients refuse it.
 */
export function emailLogoUrl(
  logoPath: string | undefined,
  clientBaseUrl: string,
  preview = false,
): string {
  if (!logoPath || SVG_PATH.test(logoPath)) return "";
  if (preview && INLINE_RASTER.test(logoPath)) return logoPath;
  const url = absoluteUrl(logoPath, clientBaseUrl);
  if (!url || !WEB_PROTOCOLS.includes(url.protocol)) return "";
  return preview || isPublicEmailHost(url.hostname) ? url.href : "";
}
