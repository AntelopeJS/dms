import { compileNode, type PageScope } from "./compile-nodes";
import {
  compileDrawn,
  rootPath,
  scopeOf,
  type SpecPage,
  type SpecScope,
} from "./compile-pages";
import { materializeFixtures } from "./generate";
import type {
  MockupIssue,
  MockupNode,
  MockupPageState,
  MockupPageStateEntry,
  MockupWarning,
} from "./model";
import {
  originOf,
  readPageStates,
  type SpecPageState,
  statePageId,
  statePageOf,
  type StateWindow,
  WINDOW_NODE_TYPE,
} from "./page-states";
import type { PlacedEntry } from "./places";

/** `entry` with its spec page `page` replaced by `by`. */
function withPage(
  entry: PlacedEntry<SpecPage>,
  page: SpecPage,
  by: SpecPage,
): PlacedEntry<SpecPage> {
  if (entry.kind === "page") return { ...entry, page: by };
  const [first, ...rest] = entry.pages;
  const swap = (each: SpecPage) => (each === page ? by : each);
  return { ...entry, pages: [swap(first), ...rest.map(swap)] };
}

/** The key two problems are told apart by. */
const problemKey = ({ path, message }: MockupIssue): string =>
  `${path}\u0000${message}`;

/** A JSON pointer into the spec's pages, quoted, as a warning's `fix` writes one. */
const QUOTED_PAGE_POINTER = /"(\/pages\/[^"]*)"/g;

/**
 * `found`, each at the place the spec holds it, the pointers its `fix` and
 * its `block` name too, without those `known` lists already.
 */
function newProblems<
  Problem extends MockupIssue & Partial<Pick<MockupWarning, "fix" | "block">>,
>(
  found: readonly Problem[],
  known: readonly MockupIssue[],
  placeOf: (pointer: string) => string,
): Problem[] {
  const seen = new Set(known.map(problemKey));
  return found.flatMap((problem) => {
    const placed = {
      ...problem,
      path: placeOf(problem.path),
      ...(problem.fix !== undefined && {
        fix: problem.fix.replaceAll(
          QUOTED_PAGE_POINTER,
          (_quoted, pointer: string) => `"${placeOf(pointer)}"`,
        ),
      }),
      ...(problem.block !== undefined && { block: placeOf(problem.block) }),
    };
    const key = problemKey(placed);
    if (seen.has(key)) return [];
    seen.add(key);
    return [placed];
  });
}

/**
 * The root of a state's tree that draws its window, the window's blocks
 * compiled from the spec at `pointer`, in `scope`, at the layout path of
 * root `index`; `scope.paths` holds their pointers once it returns.
 */
function compileWindow(
  window: StateWindow,
  pointer: string,
  scope: PageScope,
  index: number,
) {
  const path = rootPath(index);
  const children = window.tree.map((child, at) =>
    compileNode(
      child,
      `${pointer}/tree/${at}`,
      `${path}.${child.id ?? at}`,
      scope,
    ),
  );
  const { type, title, description } = window;
  return {
    type: WINDOW_NODE_TYPE,
    options: {
      type,
      title,
      ...(description !== undefined && { description }),
    },
    children,
  } satisfies MockupNode;
}

/**
 * The state `read` of the spec page `page` of `entry`, drawn as `entry`
 * draws its page: on the page as the state changes it, with fixtures of its
 * own, and the window it opens as the last root. Each node keeps the spec
 * pointer it has in the page, or in the change that added it; a problem is
 * reported where the spec holds it, once. Undefined when the state cannot be
 * drawn, which is reported.
 */
function compileState(
  entry: PlacedEntry<SpecPage>,
  page: SpecPage,
  read: SpecPageState,
  spec: SpecScope,
): MockupPageStateEntry | undefined {
  const { pointer, fixturePage: _drawnUnder, ...written } = page;
  const drawn = statePageOf(written, pointer, read);
  if (!("page" in drawn)) {
    spec.issues.push(drawn);
    return undefined;
  }
  const fixturePage = statePageId(page.id, read.name);
  spec.fixtures.set(
    fixturePage,
    materializeFixtures(
      spec.name,
      page.id,
      drawn.page.fixtures ?? {},
      spec.now,
    ),
  );
  const statePage: SpecPage = {
    ...drawn.page,
    pointer: page.pointer,
    fixturePage,
  };
  const sink: SpecScope = {
    ...spec,
    issues: [],
    warnings: [],
    generated: [],
    answers: { ...spec.answers, warnings: [] },
  };
  const compiled = compileDrawn(withPage(entry, page, statePage), sink);
  const placeOf = (pointer: string) =>
    originOf(drawn.origins, page.pointer, pointer) ?? page.pointer;
  spec.issues.push(...newProblems(sink.issues, spec.issues, placeOf));
  spec.warnings.push(
    ...newProblems(
      [...sink.warnings, ...sink.answers.warnings],
      [...spec.warnings, ...spec.answers.warnings],
      placeOf,
    ),
  );
  const paths = Object.fromEntries(
    Object.entries(compiled.paths).flatMap(([layout, pointer]) => {
      const origin = originOf(drawn.origins, page.pointer, pointer, true);
      return origin === undefined ? [] : [[layout, origin]];
    }),
  );
  const tree = [...compiled.tree];
  const { title, description, window } = read.state;
  if (window) {
    const scope = scopeOf(statePage, compiled.id, spec, spec);
    tree.push(
      compileWindow(window, `${read.pointer}/window`, scope, tree.length),
    );
    Object.assign(paths, scope.paths);
  }
  return {
    name: read.name,
    title,
    ...(description !== undefined && { description }),
    ...(window && { window: { type: window.type, title: window.title } }),
    tree,
    paths,
    ...(compiled.headerActions && { headerActions: compiled.headerActions }),
  };
}

/**
 * The page the viewer draws for `entry`, with the states its spec pages
 * write, each once by name: the first page to write a name holds it.
 */
export function compileEntry(
  entry: PlacedEntry<SpecPage>,
  spec: SpecScope,
): MockupPageState {
  const state = compileDrawn(entry, spec);
  const pages = entry.kind === "page" ? [entry.page] : entry.pages;
  const states = new Map<string, MockupPageStateEntry>();
  for (const page of pages) {
    for (const read of readPageStates(page, page.pointer, spec.issues)) {
      if (states.has(read.name)) continue;
      const compiled = compileState(entry, page, read, spec);
      if (compiled) states.set(read.name, compiled);
    }
  }
  if (states.size > 0) state.states = [...states.values()];
  return state;
}
