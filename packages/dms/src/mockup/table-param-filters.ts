import type { BlockTypeDescriptor } from "@antelopejs/interface-dms/base/block-types";
import type { TableViewOptions } from "@antelopejs/interface-dms/base/table-view";
import type { FixtureScope } from "./fixtures";
import { jsonPointer, type MockupIssue } from "./model";
import { userText } from "./warning-text";

/**
 * The query parameters the viewer and its preview read themselves: the
 * page, the canvas width, the data shown, the preview's state and
 * fixtures-only switch, the editor's mode, Components selection and focused
 * block, and the module store's panel. The preview hands a page every other parameter of the viewer's URL, `?record=`
 * included.
 */
const VIEWER_QUERY_KEYS: ReadonlySet<string> = new Set([
  "page",
  "width",
  "data",
  "state",
  "fixtures",
  "mode",
  "component",
  "store",
  "focus",
]);

type PageRoute = Pick<FixtureScope, "route" | "livePage">;

interface ParamFilterOptions {
  queryParamFilters?: TableViewOptions["queryParamFilters"];
  routeParamFilters?: TableViewOptions["routeParamFilters"];
  capabilities?: { filter?: boolean };
}

function routeParamIssue(
  param: string,
  { route, livePage }: PageRoute,
): { message: string; hint: string } | undefined {
  if (!route) {
    if (livePage) return undefined;
    return {
      message: `the page has no route, so it has no parameter "${param}": give it a parent and "route": ":${param}"`,
      hint: "Give the page a parent and a route",
    };
  }
  if (route.param === param) return undefined;
  return {
    message: `the page's route has no parameter "${param}": its parameter is "${route.param}"`,
    hint: `Use "${route.param}", the page's parameter`,
  };
}

/**
 * What keeps a mockup table's `routeParamFilters` and `queryParamFilters`
 * from filtering its rows in the preview: a route parameter the page's route
 * does not name, a query parameter the viewer reads itself, or route filters
 * on a table whose rows route is not asked to filter. A page standing for a
 * live page with no route of its own takes any route parameter: the live
 * page's route, which the spec does not state, names its parameters.
 */
export function paramFilterIssues(
  options: ParamFilterOptions,
  pointer: string,
  page: PageRoute,
): MockupIssue[] {
  const issues: MockupIssue[] = [];
  const routeParams = Object.keys(options.routeParamFilters ?? {});
  const queryParams = Object.keys(options.queryParamFilters ?? {});
  const filters = options.capabilities?.filter ?? !options.capabilities;
  if (!filters) {
    for (const [name, params] of [
      ["routeParamFilters", routeParams],
      ["queryParamFilters", queryParams],
    ] as const) {
      if (params.length === 0) continue;
      issues.push({
        path: `${pointer}/${name}`,
        message: `${name} needs capabilities.filter: the rows route applies the filters`,
        ...userText(
          `${name} needs filtering on`,
          "Set capabilities.filter to true",
        ),
      });
    }
  }
  for (const param of routeParams) {
    const found = routeParamIssue(param, page);
    if (found) {
      issues.push({
        path: `${pointer}${jsonPointer(["routeParamFilters", param])}`,
        message: found.message,
        ...userText(`The page has no parameter "${param}"`, found.hint),
      });
    }
  }
  for (const param of queryParams) {
    if (!VIEWER_QUERY_KEYS.has(param)) continue;
    issues.push({
      path: `${pointer}/queryParamFilters/${param}`,
      message: `the viewer reads "?${param}=" itself, so no filter sees it: name the parameter otherwise, or filter by the open row with routeParamFilters`,
      ...userText(
        `The viewer reads "?${param}" itself`,
        "Name the parameter another way",
      ),
    });
  }
  return issues;
}

/** The `?` that starts a query a fixture key cannot carry. */
const QUERY_START = "?";

/**
 * The issue of a fixture key written with a query, such as
 * `lines?orderId={{params.id}}`: a fixture key names its rows whole, and a
 * table filters them by the URL with its parameter filters.
 */
export function fixtureQueryIssue(
  key: string,
  pointer: string,
): MockupIssue | undefined {
  const start = key.indexOf(QUERY_START);
  if (start === -1) return undefined;
  return {
    path: pointer,
    message: `a fixture key takes no query: read "fixture:${key.slice(0, start)}" and filter its rows with routeParamFilters or queryParamFilters`,
    ...userText(
      "A fixture key takes no query",
      "Filter the rows with routeParamFilters",
    ),
  };
}

/**
 * The `routeParamFilters` and `queryParamFilters` options a mockup table
 * takes, described for an author, from the block type's own schemas.
 */
export function paramFilterOptions(config: BlockTypeDescriptor["config"]) {
  const { routeParamFilters, queryParamFilters } = config;
  return {
    ...(routeParamFilters && {
      routeParamFilters: {
        ...routeParamFilters,
        description:
          'Filters the rows by a route parameter of the page, as on a real TableView: { "<param>": { field, mode? } }, mode "is" by default. On a page with "route": ":id", { "id": { "field": "orderId" } } lists the rows whose orderId is the id of the row the page shows, its sample row until a link names one. The parameter must be the page\'s route parameter. A page converted from a live page, with no route of its own, takes any parameter of the live page\'s route, which the viewer leaves unfiltered.',
      },
    }),
    ...(queryParamFilters && {
      queryParamFilters: {
        ...queryParamFilters,
        description:
          "Filters the rows by a query parameter of the page's URL, as on a real TableView: { \"<param>\": { field, mode?, visible?, label? } }. In the viewer, the page's query is the viewer's, ?record= included, without the parameters the viewer reads itself: page, width, data, state, fixtures, mode, component, store and focus. To follow the row a page with a route shows, prefer routeParamFilters.",
      },
    }),
  };
}
