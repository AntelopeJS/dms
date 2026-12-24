// @vitest-environment node
/**
 * The header buttons of a server render that reaches components whose file is
 * not loaded yet, as on a server that just started.
 *
 * @packageDocumentation
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  computed,
  createSSRApp,
  defineComponent,
  h,
  ref,
  type Component,
} from "vue";
import { renderToString } from "vue/server-renderer";
import { lazyComponent } from "../lazy-component";
import {
  providePageHeaderActions,
  usePageHeaderActions,
} from "../layers/dms-ui/app/composables/layout/usePageHeaderActions";
import { stubMiscActions } from "./helpers/misc-runtime";

const { default: PageHeaderActionsOutlet } =
  await import("../layers/dms-layout/app/entries/components/layout/PageHeaderActionsOutlet");

const LOAD_MS = 5;

/** A lazy component whose file takes a moment to arrive, as on a first import. */
function lazy(component: Component): Component {
  return lazyComponent(
    () =>
      new Promise((resolve) =>
        setTimeout(() => resolve({ default: component }), LOAD_MS),
      ),
  );
}

const Block = defineComponent({
  setup() {
    usePageHeaderActions(() => h("button", "Page action"));
    return () => h("p", "Block");
  },
});

/** The block under a lazy wrapper, itself under another, none loaded yet. */
function unloadedPage(): Component {
  const Wrapper = lazy(Block);
  return lazy(defineComponent({ setup: () => () => h("div", h(Wrapper)) }));
}

/** A layout like the dashboard's: the header's outlet, then the page. */
function render(Page: Component): Promise<string> {
  const Layout = defineComponent({
    setup() {
      const host = providePageHeaderActions();
      const PageRendered = defineComponent({
        setup() {
          host.markSlotRendered();
          return () => null;
        },
      });
      return () => [
        h("header", h(PageHeaderActionsOutlet, { actions: [] })),
        h(Page),
        h(PageRendered),
      ];
    },
  });
  return renderToString(createSSRApp(Layout));
}

const HEADER_BUTTON = /<header>.*<button>Page action<\/button>.*<\/header>/s;

beforeEach(() => {
  stubMiscActions();
  vi.stubGlobal("isDmsHydrating", () => false);
  vi.stubGlobal("useAuthFetch", () => ({ $authFetch: vi.fn() }));
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("useTranslation", () => ({ processI18n: String }));
  vi.stubGlobal("useI18n", () => ({ t: String }));
  vi.stubGlobal("useDmsRoute", () => ({ path: "/page", query: {} }));
  vi.stubGlobal("useDmsRouter", () => ({ replace: vi.fn() }));
  vi.stubGlobal("useSiteLayout", () => ({
    quickActions: ref(null),
    findMatchingRoute: () => null,
  }));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("header actions of a first server render", () => {
  it("shows a button set by a block under lazy components not loaded yet", async () => {
    expect(await render(unloadedPage())).toMatch(HEADER_BUTTON);
  });

  it("shows it to every request waiting on the same load", async () => {
    const Page = unloadedPage();

    const [first, second] = await Promise.all([render(Page), render(Page)]);

    expect(first).toMatch(HEADER_BUTTON);
    expect(second).toMatch(HEADER_BUTTON);
  });
});
