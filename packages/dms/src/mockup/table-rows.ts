import type { FixtureScope } from "./fixtures";
import { checkFixture, dataUrl, fixtureKeyOf, parseRows } from "./fixtures";
import type { MockupIssue, MockupNode } from "./model";
import { fixtureQueryIssue } from "./table-param-filters";
import { userText } from "./warning-text";

/** Where a table reads its rows: the route, and the page and key of the fixture holding them. */
export interface TableRows {
  url: string;
  pageId: string;
  key: string;
}

/** What a fixture's rows route does itself, so a block over it lists no capability the route lacks. */
export const FIXTURE_ROWS_CAPABILITIES = {
  search: true,
  sort: true,
  paginate: true,
  filter: true,
};

/** The issue, at `path`, of a fixture named where rows are read or saved that holds none. */
export function notRowsIssue(key: string, path: string): MockupIssue {
  return {
    path,
    message: `the fixture "${key}" is not an array of row objects`,
    ...userText(
      `Fixture "${key}" is not table rows`,
      "Make it an array of row objects",
    ),
  };
}

export function rowsOf(
  node: MockupNode,
  pointer: string,
  scope: FixtureScope,
): TableRows | undefined {
  const at = `${pointer}/fetchUrl`;
  const key = fixtureKeyOf(node.options?.fetchUrl);
  if (key === undefined) {
    scope.issues.push({
      path: at,
      message: 'a mockup table reads its rows from "fixture:<key>"',
      ...userText("Table reads no fixture", "Set fetchUrl to a fixture key"),
    });
    return undefined;
  }
  const query = fixtureQueryIssue(key, at);
  if (query) {
    scope.issues.push(query);
    return undefined;
  }
  const source = checkFixture(scope, key, at);
  if (!source) return undefined;
  if (!parseRows(source.value)) {
    scope.issues.push(notRowsIssue(key, at));
    return undefined;
  }
  return { url: dataUrl(scope, key, "rows"), pageId: source.pageId, key };
}
