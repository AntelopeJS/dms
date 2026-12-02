import {
  computed,
  shallowRef,
  watch,
  type ComputedRef,
  type WritableComputedRef,
} from "vue";
import { readQueryValue } from "../../utils/mockup";
import {
  COMPONENT_QUERY,
  MODE_QUERY,
  mockupPageQuery,
  RECORD_QUERY,
} from "../../utils/mockupLinks";
import { MOCKUP_MODES, type MockupMode } from "../../utils/mockupModes";
import { detach } from "../detach";

const PAGE_QUERY = "page";

const DEFAULT_MODE: MockupMode = "pages";

type Query = Record<string, string>;

/** The page the viewer shows, the row it shows it on, and the editor's mode and Components selection. */
export interface MockupRoutePage {
  /** The id of the page asked for, none for the Overview; setting it opens that page on no row. */
  page: WritableComputedRef<string | undefined>;
  /** The row a link from a row passed the page. */
  record: ComputedRef<string | undefined>;
  /** The query of the page on screen: the URL's, without what the viewer reads itself. */
  query: ComputedRef<Record<string, string> | undefined>;
  /** Opens the page `id`, on the row `record` when a link names one; no `id` opens the Overview. */
  open: (id: string | undefined, record?: string) => void;
  /** The editor's mode, `?mode=`, Pages when the URL names none. */
  mode: WritableComputedRef<MockupMode>;
  /** What the Components mode has selected, `?component=`, as `componentKey` writes it. */
  component: WritableComputedRef<string | undefined>;
}

function isMockupMode(value: string | undefined): value is MockupMode {
  return MOCKUP_MODES.some((mode) => mode === value);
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

/**
 * The page on screen and its row as the URL's `?page=` and `?record=`: each
 * page opened, and each return to the Overview, is a new entry of the
 * browser's history, so back and forward step through them. The editor's
 * mode and its Components selection are `?mode=` and `?component=`, which a
 * change replaces, so a reload keeps them and back skips them. What one tick
 * writes composes: each navigation starts from the query the last one asked
 * for, not from the URL it has not reached yet.
 */
export function useMockupRoutePage(): MockupRoutePage {
  const route = useDmsRoute();
  const router = useDmsRouter();
  const asked = shallowRef<Query>(textQuery(route.query));
  watch(
    () => route.query,
    (query) => {
      asked.value = textQuery(query);
    },
  );

  function navigate(
    patch: Record<string, string | undefined>,
    how: "push" | "replace",
  ): void {
    const next = { ...asked.value };
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) delete next[key];
      else next[key] = value;
    }
    asked.value = next;
    detach(router[how]({ query: next }));
  }

  function open(id: string | undefined, record?: string): void {
    navigate({ [PAGE_QUERY]: id, [RECORD_QUERY]: record }, "push");
  }

  return {
    page: computed({
      get: () => readQueryValue(route.query[PAGE_QUERY]),
      set: (id) => open(id),
    }),
    record: computed(() => readQueryValue(route.query[RECORD_QUERY])),
    query: computed(() => mockupPageQuery(route.query)),
    open,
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
    component: computed({
      get: () => asked.value[COMPONENT_QUERY],
      set: (key) => navigate({ [COMPONENT_QUERY]: key }, "replace"),
    }),
  };
}
