import type { MockupIssue, MockupSpecPage } from "./model";
import { userText } from "./warning-text";

/** A problem of a spec at its path into the spec. */
export interface SpecIssue extends Pick<
  MockupIssue,
  "message" | "title" | "hint"
> {
  path: Array<string | number>;
}

/** Reports one problem of a spec at a path, with the text the Problems menu shows. */
export type Issue = (
  path: (string | number)[],
  message: string,
  text: Pick<MockupIssue, "title" | "hint">,
) => void;

/** The fields of a custom page its one sketch is drawn from. */
export const CUSTOM_PAGE_FIELDS = ["html", "css", "height", "states"] as const;

/** The fields of a custom page that a page of blocks has none of: any page may have `states`. */
const SKETCH_PAGE_FIELDS = ["html", "css", "height"] as const;

/**
 * Reports a custom page holding blocks or no `html`, and a page of blocks
 * holding a custom page's sketch fields, each at its field.
 */
export function checkCustomPages(
  pages: readonly MockupSpecPage[],
  issue: Issue,
): void {
  pages.forEach((page, index) => {
    if (page.custom === true) {
      if (page.tree.length > 0) {
        issue(
          ["pages", index, "tree"],
          "a custom page is one sketch: write it in html, and leave tree out or empty",
          userText(
            "A custom page holds blocks",
            "Write html, and leave tree out",
          ),
        );
      }
      if (page.html === undefined) {
        issue(
          ["pages", index, "html"],
          "a custom page draws its html: write it",
          userText("A custom page has no html", "Write its html"),
        );
      }
      return;
    }
    for (const field of SKETCH_PAGE_FIELDS) {
      if (page[field] !== undefined) {
        issue(
          ["pages", index, field],
          `${field} belongs to a custom page: set custom to true, or move it into a sketch block`,
          userText(
            `${field} belongs to a custom page`,
            "Set custom to true, or use a sketch",
          ),
        );
      }
    }
  });
}

/**
 * Reports each page whose `parent` no page has, or whose parents lead back to
 * it, at its `parent`, and each `route` of a page without a parent.
 */
export function checkParents(
  pages: readonly MockupSpecPage[],
  issue: Issue,
): void {
  const parentOf = new Map(pages.map((page) => [page.id, page.parent]));
  pages.forEach((page, index) => {
    if (page.route !== undefined && page.parent === undefined) {
      issue(
        ["pages", index, "route"],
        "a route parameter names a row of the parent's rows: give the page a parent",
        userText("A route needs a parent page", "Give the page a parent"),
      );
    }
    if (page.parent === undefined) return;
    if (!parentOf.has(page.parent)) {
      issue(
        ["pages", index, "parent"],
        `no page has the id "${page.parent}"`,
        userText(
          `No page has the id "${page.parent}"`,
          "Name a page of the spec",
        ),
      );
      return;
    }
    const seen = new Set<string>();
    for (let at: string | undefined = page.parent; at; at = parentOf.get(at)) {
      if (at === page.id) {
        issue(
          ["pages", index, "parent"],
          `the parents of "${page.id}" lead back to it`,
          userText(
            "The parents lead back to the page",
            "Break the loop of parents",
          ),
        );
        return;
      }
      if (seen.has(at)) return;
      seen.add(at);
    }
  });
}
