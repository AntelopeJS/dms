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

/** `steps` with each step on the page `from` on the page `to`. */
function movedSteps(steps: JsonValue[], from: string, to: string): JsonValue[] {
  return steps.map((step) =>
    isJsonObject(step) && step.page === from ? { ...step, page: to } : step,
  );
}

/** `flows` with each step on the page `from`, a branch's included, on the page `to`. */
function withFlowSteps(flows: JsonValue[], from: string, to: string) {
  return flows.map((flow): JsonValue => {
    if (!isJsonObject(flow)) return flow;
    const { steps, branches } = flow;
    return {
      ...flow,
      ...(Array.isArray(steps) && { steps: movedSteps(steps, from, to) }),
      ...(Array.isArray(branches) && {
        branches: branches.map((branch): JsonValue => {
          if (!isJsonObject(branch) || !Array.isArray(branch.steps)) {
            return branch;
          }
          return { ...branch, steps: movedSteps(branch.steps, from, to) };
        }),
      }),
    };
  });
}

/**
 * `spec` with every reference to the page `from` naming `to`: the `parent` of
 * its sub-pages, each `page:<from>` string at any depth, each
 * `href="page:<from>"` of a sketch's markup, and each step of a flow on it.
 * The page itself is left as it is.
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
  const flows = isJsonObject(read) ? read.flows : undefined;
  return {
    ...next,
    ...(Array.isArray(flows) && { flows: withFlowSteps(flows, from, to) }),
    pages: next.pages.map((page) =>
      page.parent === from ? { ...page, parent: to } : page,
    ),
  };
}
