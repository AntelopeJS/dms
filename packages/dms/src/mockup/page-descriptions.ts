import type { MockupSpec, MockupWarning } from "./model";
import { userText } from "./warning-text";

/**
 * A warning for each page of `spec` with no description, which the built
 * page's menu entry and header show. A page that `extends` another one draws
 * that page's description, and a page copied from a built page (`livePage`)
 * has the description that page has, so neither needs one.
 */
export function pageDescriptionWarnings(spec: MockupSpec): MockupWarning[] {
  return spec.pages.flatMap((page, index) => {
    if (
      page.extends !== undefined ||
      page.livePage !== undefined ||
      page.description?.trim()
    ) {
      return [];
    }
    const path = `/pages/${index}`;
    return [
      {
        path,
        message: `page "${page.id}" has no description, so the built page's menu entry and header show none`,
        fix: `add one sentence saying what the page is for, { "op": "add", "path": "${path}/description", "value": "<what the page is for>" }`,
        ...userText(
          `Page "${page.id}" has no description`,
          "Add a one-sentence description",
        ),
      },
    ];
  });
}
