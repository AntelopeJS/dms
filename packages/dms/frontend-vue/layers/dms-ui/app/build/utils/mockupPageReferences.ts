import type { JsonValue } from "../../../../dms-core/app/types/json";
import { isString } from "../../../../dms-core/app/utils/type-check";
import { isJsonObject } from "./json";
import {
  parseMockupSpec,
  type MockupSpecDocument,
  type MockupSpecPage,
} from "./mockupSpec";

/** What opens a string that links to a page of the mockup: `page:<id>`. */
const PAGE_LINK_PREFIX = "page:";

/** An `href="page:<id>"` in the markup of a sketch: what comes before the id, then the id. */
const SKETCH_PAGE_LINK = /(\shref\s*=\s*["']?page:)([a-z0-9-]+)(?=["'\s>])/gi;

/** Whether `page` links to the page `id`, at any depth. */
function linksTo(page: MockupSpecPage, id: string): boolean {
  let isLinked = false;
  JSON.parse(JSON.stringify(page), (_key, value: JsonValue) => {
    if (isString(value)) {
      isLinked ||=
        value === `${PAGE_LINK_PREFIX}${id}` ||
        [...value.matchAll(SKETCH_PAGE_LINK)].some((link) => link[2] === id);
    }
    return value;
  });
  return isLinked;
}

/** The other pages that link to the page `id`: the backend refuses a spec whose link names no page, so `id` cannot go before those links. */
export function pagesLinkingTo(
  pages: readonly MockupSpecPage[],
  id: string,
): MockupSpecPage[] {
  return pages.filter((page) => page.id !== id && linksTo(page, id));
}

/**
 * `spec` with every reference to the page `from` naming `to`: the `parent` of
 * its sub-pages, each `page:<from>` string at any depth, and each
 * `href="page:<from>"` of a sketch's markup. The page itself is left as it is.
 */
export function withPageReferences(
  spec: MockupSpecDocument,
  from: string,
  to: string,
): MockupSpecDocument {
  const relinked = (text: string): string =>
    text === `${PAGE_LINK_PREFIX}${from}`
      ? `${PAGE_LINK_PREFIX}${to}`
      : text.replace(SKETCH_PAGE_LINK, (link, before: string, id: string) =>
          id === from ? `${before}${to}` : link,
        );
  const read: unknown = JSON.parse(
    JSON.stringify(spec),
    (_key, value: JsonValue) => (isString(value) ? relinked(value) : value),
  );
  const next = (isJsonObject(read) && parseMockupSpec(read)) || spec;
  return {
    ...next,
    pages: next.pages.map((page) =>
      page.parent === from ? { ...page, parent: to } : page,
    ),
  };
}
