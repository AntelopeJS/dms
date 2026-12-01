import { pageLink } from "../composables/page/pageUrlValues";

export type LinkKind = "internal" | "anchor" | "external";

const EXTERNAL_LINK_PATTERN = /^(?:[a-z][a-z\d+.-]*:|\/\/)/i;

/** Schemes a link may open: a page, a mail or a call. */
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
 * other scheme (`javascript:`, `data:`), which a click would run or open as
 * a document.
 */
export function safeLinkTarget(to: string | undefined): string | undefined {
  return to && isSafeLink(to) ? to : undefined;
}

/** Where `to` leads: a DMS route, an anchor on this page, or another site. */
export function linkKind(to: string): LinkKind {
  if (to.startsWith("#")) return "anchor";
  return EXTERNAL_LINK_PATTERN.test(to) ? "external" : "internal";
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
 * Props for a `UButton` (or `ULink`) following `to`, its page tokens
 * (`{{params.X}}`, `{{query.X}}`) filled: an external target opens in a new
 * tab, the others navigate in place. A DMS route keeps its `href` for a new
 * tab, but a plain click goes through `navigateDms`, read against the page
 * on screen, so a link that changes only the query (`?status=pending` or a
 * full path) stays in the browser: Nuxt UI's Inertia link, which
 * `external` turns off, would ask the server for the page.
 */
export function buttonLinkProps(declared: string | undefined) {
  const to = safeLinkTarget(pageLink(declared));
  if (!to) return {};
  const kind = linkKind(to);
  if (kind === "external") return { to, ...EXTERNAL_LINK_ATTRIBUTES };
  if (kind === "anchor") return { to };
  return {
    to,
    external: true,
    noRel: true,
    onClick: async (event: MouseEvent) => {
      if (!isPlainClick(event)) return;
      event.preventDefault();
      await navigateDms(pathOnThisSite(to));
    },
  };
}
