import { router as inertiaRouter } from "@inertiajs/vue3";
import {
  computed,
  onBeforeUnmount,
  onMounted,
  shallowRef,
  watch,
  type ComputedRef,
  type WritableComputedRef,
} from "vue";
import { readQueryValue } from "../../utils/mockup";
import {
  COMPONENT_QUERY,
  FLOW_QUERY,
  FOCUS_QUERY,
  MODE_QUERY,
  mockupPageQuery,
  RECORD_QUERY,
  SPACE_QUERY,
  STATE_QUERY,
  STORE_QUERY,
} from "../../utils/mockupLinks";
import { MOCKUP_MODES, type MockupMode } from "../../utils/mockupModes";
import { detach } from "../detach";

const PAGE_QUERY = "page";

const DEFAULT_MODE: MockupMode = "pages";

/** The modes a page opened leaves for Pages: the build page, the Flows tab and the Questions tab, which show no page. */
const LEFT_MODES: ReadonlySet<string> = new Set<MockupMode>([
  "build",
  "flows",
  "questions",
]);

type Query = Record<string, string>;

/**
 * The state of each history entry of the viewer: no `page`, so Inertia has no
 * page to draw again when back or forward returns to it, which would remount
 * the viewer and lose its state (Preview, the panels). It finds the entry
 * missing and visits its URL with `preserveState`, and the viewer stays.
 */
const VIEWER_ENTRY_STATE = { dmsMockupViewer: true };

/** The page the viewer shows, the row it shows it on, whether the module store is open, and the editor's mode and the component selected. */
export interface MockupRoutePage {
  /** The id of the page asked for, none for the Overview; setting it opens that page on no row. */
  page: WritableComputedRef<string | undefined>;
  /** The row a link from a row passed the page. */
  record: ComputedRef<string | undefined>;
  /** The query of the page on screen: the URL's, without what the viewer reads itself. */
  query: ComputedRef<Record<string, string> | undefined>;
  /** Whether the module store is open in place of a page. */
  isStoreOpen: ComputedRef<boolean>;
  /** Opens the page `id`, on the row `record` when a link names one, in its state `state` when one is named; no `id` opens the Overview. It leaves the build page and the Flows tab, which have no page behind them. */
  open: (id: string | undefined, record?: string, state?: string) => void;
  /** The state the page on screen is drawn in, `?state=`; setting it replaces the entry of the browser's history. */
  state: WritableComputedRef<string | undefined>;
  /** Opens the module store. */
  openStore: () => void;
  /** Opens the build page: a new entry of the browser's history, with no page behind it. */
  openBuild: () => void;
  /** The editor's mode, `?mode=`, Pages when the URL names none. */
  mode: WritableComputedRef<MockupMode>;
  /** What the Design system tab has selected, `?component=`, as `componentKey` writes it. */
  component: WritableComputedRef<string | undefined>;
  /** The node the Design system tab's Focus is on, `?focus=`, none in the Overview. */
  focus: WritableComputedRef<string | undefined>;
  /** The space the diagram and the search show, `?space=`, none for every space. */
  space: WritableComputedRef<string | undefined>;
  /** The flow the Flows tab shows, `?flow=`, none for the first of its list. */
  flow: WritableComputedRef<string | undefined>;
}

const MODE_NAMES: ReadonlySet<string> = new Set(MOCKUP_MODES);

function isMockupMode(value: string | undefined): value is MockupMode {
  return value !== undefined && MODE_NAMES.has(value);
}

function textQuery(
  query: Readonly<
    Record<string, string | null | readonly (string | null)[] | undefined>
  >,
): Query {
  return Object.fromEntries(
    Object.entries(query).flatMap(([key, value]) => {
      const read = readQueryValue(value);
      return read === undefined ? [] : [[key, read]];
    }),
  );
}

const queryKey = (query: Query): string =>
  JSON.stringify(Object.entries(query).sort(([a], [b]) => a.localeCompare(b)));

/**
 * The page on screen and its row as the URL's `?page=` and `?record=`, and
 * whether the module store is open as its `?store=`: each page opened, the
 * store opened, the build page opened and each return to the Overview is a
 * new entry of the browser's history, so back and forward step through them,
 * in the viewer on screen: Inertia writes its page in each entry it moves
 * to, and the viewer takes it out ({@link VIEWER_ENTRY_STATE}). The editor's
 * mode, the component it has selected, its Focus, the space shown and the
 * flow shown are `?mode=`, `?component=`, `?focus=`, `?space=` and
 * `?flow=`, which any other change
 * replaces, so a reload
 * keeps them and back skips them. What one tick writes composes: each navigation starts from the query
 * the last one asked for, not from the URL it has not reached yet, and the
 * URL of a navigation that lands while a later one is on its way is not read
 * back. A server render reads what is asked and writes no URL: the browser
 * makes its changes once it hydrates.
 */
export function useMockupRoutePage(): MockupRoutePage {
  const route = useDmsRoute();
  const router = useDmsRouter();
  const asked = shallowRef<Query>(textQuery(route.query));
  let landing: string[] = [];
  watch(
    () => route.query,
    (query) => {
      const read = textQuery(query);
      const at = landing.indexOf(queryKey(read));
      landing = at === -1 ? [] : landing.slice(at + 1);
      if (!landing.length) asked.value = read;
    },
  );

  let viewerPath: string | undefined;
  function forgetInertiaPage(): void {
    if (window.location.pathname !== viewerPath) return;
    window.history.replaceState(VIEWER_ENTRY_STATE, "", window.location.href);
  }

  function navigate(
    patch: Record<string, string | undefined>,
    how: "push" | "replace",
  ): void {
    const next: Query = Object.fromEntries(
      Object.entries({ ...asked.value, ...patch }).flatMap(([key, value]) =>
        value === undefined ? [] : [[key, value]],
      ),
    );
    asked.value = next;
    if (import.meta.env.SSR) return;
    landing.push(queryKey(next));
    detach(router[how]({ query: next }).then(forgetInertiaPage));
  }

  function open(id: string | undefined, record?: string, state?: string): void {
    const isElsewhere = LEFT_MODES.has(asked.value[MODE_QUERY] ?? "");
    navigate(
      {
        [PAGE_QUERY]: id,
        [RECORD_QUERY]: record,
        [STATE_QUERY]: state,
        [STORE_QUERY]: undefined,
        ...(isElsewhere && { [MODE_QUERY]: undefined }),
      },
      "push",
    );
  }

  let stopForgetting: (() => void) | undefined;
  onMounted(() => {
    viewerPath = window.location.pathname;
    forgetInertiaPage();
    stopForgetting = inertiaRouter.on("finish", forgetInertiaPage);
  });
  onBeforeUnmount(() => stopForgetting?.());

  return {
    page: computed({
      get: () => readQueryValue(route.query[PAGE_QUERY]),
      set: (id) => open(id),
    }),
    record: computed(() => readQueryValue(route.query[RECORD_QUERY])),
    query: computed(() => mockupPageQuery(route.query)),
    isStoreOpen: computed(
      () => readQueryValue(route.query[STORE_QUERY]) !== undefined,
    ),
    open,
    openStore: () =>
      navigate(
        {
          [PAGE_QUERY]: undefined,
          [RECORD_QUERY]: undefined,
          [STATE_QUERY]: undefined,
          [STORE_QUERY]: "1",
        },
        "push",
      ),
    openBuild: () =>
      navigate(
        {
          [MODE_QUERY]: "build" satisfies MockupMode,
          [PAGE_QUERY]: undefined,
          [RECORD_QUERY]: undefined,
          [STATE_QUERY]: undefined,
          [STORE_QUERY]: undefined,
        },
        "push",
      ),
    mode: computed({
      get: () => {
        const named = asked.value[MODE_QUERY];
        return isMockupMode(named) ? named : DEFAULT_MODE;
      },
      set: (mode) =>
        navigate(
          { [MODE_QUERY]: mode === DEFAULT_MODE ? undefined : mode },
          "replace",
        ),
    }),
    state: computed({
      get: () => asked.value[STATE_QUERY],
      set: (state) => navigate({ [STATE_QUERY]: state }, "replace"),
    }),
    component: computed({
      get: () => asked.value[COMPONENT_QUERY],
      set: (key) => navigate({ [COMPONENT_QUERY]: key }, "replace"),
    }),
    focus: computed({
      get: () => asked.value[FOCUS_QUERY],
      set: (id) => navigate({ [FOCUS_QUERY]: id }, "replace"),
    }),
    space: computed({
      get: () => asked.value[SPACE_QUERY],
      set: (id) => navigate({ [SPACE_QUERY]: id }, "replace"),
    }),
    flow: computed({
      get: () => asked.value[FLOW_QUERY],
      set: (id) => navigate({ [FLOW_QUERY]: id }, "replace"),
    }),
  };
}
