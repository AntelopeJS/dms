import type { MockupPageState } from "./mockup";
import type { MockupPageStateEntry } from "./mockupPageStateEntry";

/** A picture to draw: the page as drawn, under the id its picture is kept by, and the id of the page it is a state of, or its own. */
export interface MockupPicture {
  page: MockupPageState;
  host: string;
}

/** What joins a page's id to the name of one of its states in the id the state's picture and fixtures are kept under. */
const STATE_SEPARATOR = "~";

/** The id the picture of the state `state` of the page `page` is kept under, which no page takes: a page id holds no `~`. */
export function statePageId(page: string, state: string): string {
  return `${page}${STATE_SEPARATOR}${state}`;
}

/** The page and the state a state's id names, or undefined for a page's own id. */
export function stateOfPageId(
  id: string,
): { page: string; state: string } | undefined {
  const at = id.indexOf(STATE_SEPARATOR);
  return at === -1
    ? undefined
    : { page: id.slice(0, at), state: id.slice(at + 1) };
}

/** The state `name` of `page`, or undefined when it has none of that name. */
export function pageStateOf(
  page: Pick<MockupPageState, "states">,
  name: string | undefined,
): MockupPageStateEntry | undefined {
  return name === undefined
    ? undefined
    : page.states?.find((state) => state.name === name);
}

/** `page` as `state` draws it: its tree, the pointers of its nodes, its header buttons and its fixtures, under `id`. */
function drawnIn(
  page: MockupPageState,
  state: MockupPageStateEntry,
  id: string,
): MockupPageState {
  const { fixtures: _page, ...rest } = page;
  return {
    ...rest,
    id,
    tree: state.tree,
    paths: state.paths,
    headerActions: state.headerActions,
    ...(state.fixtures !== undefined && { fixtures: state.fixtures }),
  };
}

/** `page` drawn in its state `name`, under its own id; the page itself when it has no such state. */
export function pageInState(
  page: MockupPageState,
  name: string | undefined,
): MockupPageState {
  const state = pageStateOf(page, name);
  return state ? drawnIn(page, state, page.id) : page;
}

/** Each state of each of `pages` as a page of its own, under {@link statePageId}: what its picture is drawn from. */
export function statePagesOf(
  pages: readonly MockupPageState[],
): MockupPageState[] {
  return pages.flatMap((page) =>
    (page.states ?? []).map((state) =>
      drawnIn(page, state, statePageId(page.id, state.name)),
    ),
  );
}
