import type {
  MockupCustomLayout,
  MockupIssue,
  MockupPageLayout,
  MockupSpecPage,
} from "./model";
import { userText } from "./warning-text";

/** A problem of a spec's `layouts` or of a page that names one, at its path into the spec. */
export interface LayoutIssue extends Pick<
  MockupIssue,
  "message" | "title" | "hint"
> {
  path: Array<string | number>;
}

/** The regions a custom layout draws, each of which makes it one. */
const LAYOUT_REGIONS = ["header", "aside", "footer"] as const;

/** Whether `layout` names a custom layout of the spec. */
export function isCustomLayoutRef(
  layout: MockupPageLayout | undefined,
): layout is Extract<MockupPageLayout, { type: "custom" }> {
  return layout?.type === "custom";
}

/**
 * The problems of a spec's `layouts` and of the pages that name them, each at
 * its path: a layout id another layout has, a layout that draws no header,
 * aside or footer, and a page whose custom layout no layout of the spec has.
 */
export function layoutIssues(
  layouts: readonly MockupCustomLayout[],
  pages: readonly Pick<MockupSpecPage, "layout">[],
): LayoutIssue[] {
  const issues: LayoutIssue[] = [];
  const ids = new Set<string>();
  layouts.forEach((layout, index) => {
    if (ids.has(layout.id)) {
      issues.push({
        path: ["layouts", index, "id"],
        message: `another layout already has the id "${layout.id}"`,
        ...userText(
          `Two layouts share the id "${layout.id}"`,
          "Give one of them another id",
        ),
      });
    }
    ids.add(layout.id);
    if (LAYOUT_REGIONS.every((region) => layout[region] === undefined)) {
      issues.push({
        path: ["layouts", index],
        message: `a layout draws a header, an aside or a footer: give "${layout.id}" at least one`,
        ...userText(
          `Layout "${layout.id}" draws nothing`,
          "Add a header, an aside or a footer",
        ),
      });
    }
  });
  const known = ids.size
    ? `the layouts are ${[...ids].join(", ")}`
    : "the spec has no layouts";
  pages.forEach(({ layout }, index) => {
    if (isCustomLayoutRef(layout) && !ids.has(layout.id)) {
      issues.push({
        path: ["pages", index, "layout", "id"],
        message: `no layout has the id "${layout.id}": ${known}`,
        ...userText(
          `No layout has the id "${layout.id}"`,
          "Name a layout of the spec",
        ),
      });
    }
  });
  return issues;
}
