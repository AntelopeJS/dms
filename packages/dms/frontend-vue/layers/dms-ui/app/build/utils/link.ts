import { pageLink } from "../composables/page/pageUrlValues";

export type LinkKind = "internal" | "anchor" | "external";

const READING_ORIGIN = "http://site.invalid";

const LINK_SCHEMES = new Set(["http", "https", "mailto", "tel"]);
const URL_SCHEME = /^([a-z][\d+.a-z-]*):/i;
const LAST_TRIMMED_CODE = 0x20;

/**
 * Whether a link opens no script, read as the browser reads its scheme (tabs
 * and newlines dropped, leading controls trimmed): an allowed scheme, or none
 * and no `{{token}}` before its first `/`, `?` or `#` that could write one.
 */
export function isSafeLink(url: string): boolean {
  const kept = url.replace(/[\t\n\r]/g, "");
  let start = 0;
  while (start < kept.length && kept.charCodeAt(start) <= LAST_TRIMMED_CODE) {
    start += 1;
  }
  const read = kept.slice(start);
  const scheme = URL_SCHEME.exec(read)?.[1];
  if (scheme) return LINK_SCHEMES.has(scheme.toLowerCase());
  return !(read.split(/[/?#]/, 1)[0] ?? "").includes("{{");
}

/**
 * `to` when a link may lead there ({@link isSafeLink}): a path, query or
 * anchor of this site, or a page, mail or call address. Undefined for any
 * other scheme (`javascript:`, `data:`).
 */
export function safeLinkTarget(to: string | undefined): string | undefined {
  return to && isSafeLink(to) ? to : undefined;
}

/**
 * Where `to` leads: a DMS route, an anchor on this page, or another site,
 * read as the browser reads it, so `//host` and `/\host` lead to another
 * site like `https://host` does.
 */
export function linkKind(to: string): LinkKind {
  if (to.startsWith("#")) return "anchor";
  return URL.canParse(to, READING_ORIGIN) &&
    new URL(to, READING_ORIGIN).origin === READING_ORIGIN
    ? "internal"
    : "external";
}

/**
 * Whether `filled`, a page of this site as `template` writes it, leads to
 * another site once its tokens are filled: `/{{response.slug}}` with a value
 * that starts with a slash reads as `//host`.
 */
export function leavesSite(template: string, filled: string): boolean {
  return (
    template.startsWith("/") &&
    linkKind(template) === "internal" &&
    linkKind(filled) !== "internal"
  );
}

/** Attributes that open an external link safely in a new tab. */
export const EXTERNAL_LINK_ATTRIBUTES = {
  target: "_blank",
  rel: "noopener noreferrer",
} as const;

function pathOnThisSite(to: string): string {
  const url = new URL(to, window.location.href);
  return `${url.pathname}${url.search}${url.hash}`;
}

function isPlainClick(event: MouseEvent): boolean {
  return !(
    event.defaultPrevented ||
    event.button !== 0 ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey
  );
}

/**
 * Props for a `UButton` (or `ULink`) to `to`, a page of this site: a plain
 * click runs `follow` in place, and any other, such as one for a new tab,
 * follows the `href`. Nuxt UI's Inertia link, which `external` turns off,
 * would ask the server for the page.
 */
export function inPlaceLinkProps(
  to: string,
  follow: () => void | Promise<void>,
) {
  return {
    to,
    external: true,
    noRel: true,
    onClick: async (event: MouseEvent) => {
      if (!isPlainClick(event)) return;
      event.preventDefault();
      await follow();
    },
  };
}

/**
 * Props for a `UButton` (or `ULink`) following `to`, its page tokens
 * (`{{params.X}}`, `{{query.X}}`) filled: an external target opens in a new
 * tab, the others navigate in place. A DMS route keeps its `href` for a new
 * tab, but a plain click goes through `navigateDms`, read against the page
 * on screen, so a link that changes only the query (`?status=pending` or a
 * full path) stays in the browser ({@link inPlaceLinkProps}).
 */
export function buttonLinkProps(declared: string | undefined) {
  const to = safeLinkTarget(pageLink(declared));
  if (!to) return {};
  const kind = linkKind(to);
  if (kind === "external") return { to, ...EXTERNAL_LINK_ATTRIBUTES };
  if (kind === "anchor") return { to };
  return inPlaceLinkProps(to, () => navigateDms(pathOnThisSite(to)));
}
