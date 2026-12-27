// @vitest-environment jsdom
/**
 * A page header's buttons follow the page URL: a target URL takes the
 * `{{params.X}}` / `{{query.X}}` tokens of a block's `fetchUrl`, and a
 * button whose availability reads the query is asked for again when the
 * query changes. The served buttons and a page's own actions
 * (`usePageHeaderActions`) share one order.
 *
 * @packageDocumentation
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  computed,
  createApp,
  defineComponent,
  h,
  nextTick,
  reactive,
  ref,
  type App,
  type Component,
  type FunctionalComponent,
  type VNode,
} from "vue";
import { resolveLinkVariables } from "../layers/dms-ui/app/entries/utils/urlVariables";
import {
  isSamePageQuery,
  fillRouteParams,
  layoutUrlWithQuery,
  pageQueryValues,
} from "../layers/dms-core/app/utils/pageQuery";
import {
  providePageHeaderActions,
  usePageHeaderActions,
  type PageHeaderActionsOptions,
} from "../layers/dms-ui/app/composables/layout/usePageHeaderActions";
import { refreshPageBlocks } from "../layers/dms-ui/app/utils/blockRefresh";
import { stubMiscActions } from "./helpers/misc-runtime";
import type PageHeaderActionsOutlet from "../layers/dms-layout/app/entries/components/layout/PageHeaderActionsOutlet";
import type { LocationQuery } from "#dms/frontend-module";
import type { NamedValue } from "vue-i18n";

type LayoutHeaderAction = InstanceType<
  typeof PageHeaderActionsOutlet
>["$props"]["actions"][number];

const LAYOUT_URL = "/modules/lang/queue/pagelayout";
const route = reactive<{ path: string; query: LocationQuery }>({
  path: "/modules/lang/queue/de",
  query: {},
});
const rawFetch = vi.fn(async () => ({
  headers: new Headers(),
  _data: new Blob(["report"]),
}));
const authFetch = Object.assign(vi.fn(), { raw: rawFetch });
const downloads: string[] = [];

const ButtonStub = defineComponent({
  props: { label: String, disabled: Boolean, onClick: Function, to: String },
  setup: (props) => () =>
    h(
      "button",
      {
        disabled: props.disabled,
        "data-to": props.to,
        onClick: () => {
          props.onClick?.();
        },
      },
      props.label,
    ),
});
const SlotStub: FunctionalComponent = (_, { slots }) => slots.default?.();

let app: App | undefined;
let host: HTMLDivElement;

beforeEach(() => {
  stubMiscActions();
  route.query = { workspace: "web" };
  authFetch.mockReset();
  rawFetch.mockClear();
  downloads.length = 0;
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    downloads.push(this.download);
  });
  vi.stubGlobal(
    "URL",
    class extends URL {
      static createObjectURL() {
        return "blob:report";
      }
      static revokeObjectURL() {}
    },
  );
  vi.stubGlobal("useAuthFetch", () => ({ $authFetch: authFetch }));
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("useTranslation", () => ({
    processApiMessage: (value: string) => value,
    processI18n: (value: string, params?: NamedValue) =>
      value.replace(/\{(\w+)\}/g, (_, name: string) =>
        String(
          (params && Object.hasOwn(params, name) ? params[name] : undefined) ??
            `{${name}}`,
        ),
      ),
  }));
  vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));
  vi.stubGlobal("useDmsRoute", () => route);
  vi.stubGlobal("useDmsRouter", () => ({ replace: vi.fn() }));
  vi.stubGlobal("useSiteLayout", () => ({
    quickActions: ref(null),
    findMatchingRoute: () => ({
      metadata: { layoutUrl: LAYOUT_URL },
      params: { locale: "de" },
    }),
  }));
  vi.stubGlobal("findPageRoute", () => ({ params: { locale: "de" } }));
  host = document.createElement("div");
  document.body.append(host);
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const loaders = {
  "../layers/dms-layout/app/build/components/layout/PageHeaderActionBar.vue":
    () =>
      import("../layers/dms-layout/app/entries/components/layout/PageHeaderActionBar"),
  "../layers/dms-layout/app/build/components/layout/PageHeaderActionsOutlet.vue":
    () =>
      import("../layers/dms-layout/app/entries/components/layout/PageHeaderActionsOutlet"),
};

async function mount(
  path: keyof typeof loaders,
  props: NonNullable<VNode["props"]>,
) {
  const { default: loaded } = await loaders[path]();
  const component: Component = loaded;
  app = createApp({ render: () => h(component, props) });
  app.component("UButton", ButtonStub);
  app.component("UTooltip", SlotStub);
  app.mount(host);
  await nextTick();
}

const mountBar = (actions: unknown[]) =>
  mount(
    "../layers/dms-layout/app/build/components/layout/PageHeaderActionBar.vue",
    { actions },
  );

const buttons = () => [...host.querySelectorAll("button")];
const labels = () => buttons().map((button) => button.textContent);

describe("resolveLinkVariables", () => {
  const context = {
    routeParams: { id: "ws 1" },
    routeQuery: { workspace: "web", tab: "a&b" },
  };

  it("fills the page's params and query, encoded", () => {
    expect(
      resolveLinkVariables(
        "/ws/{{params.id}}?workspace={{query.workspace}}&tab={{query.tab}}",
        context,
      ),
    ).toBe("/ws/ws%201?workspace=web&tab=a%26b");
  });

  it("leaves out a query pair the page has no value for", () => {
    expect(
      resolveLinkVariables(
        "/t?missing={{query.locale}}&workspace={{query.workspace}}#keys",
        context,
      ),
    ).toBe("/t?workspace=web#keys");
    expect(resolveLinkVariables("/t?locale={{query.locale}}", context)).toBe(
      "/t",
    );
  });

  it("fills a query key carrying dots", () => {
    expect(
      resolveLinkVariables("/logs?period={{query.api.period}}", {
        routeQuery: { "api.period": "7d" },
      }),
    ).toBe("/logs?period=7d");
  });

  it("empties any other token left without a value", () => {
    expect(resolveLinkVariables("/t/{{params.slug}}/edit", context)).toBe(
      "/t//edit",
    );
  });
});

describe("page query helpers", () => {
  it("reads one value per name, the last, as the server does", () => {
    expect(
      pageQueryValues({ workspace: "web", tag: ["a", "b"], empty: null }),
    ).toEqual({ workspace: "web", tag: "b" });
  });

  it("compares queries in any order", () => {
    expect(isSamePageQuery({ a: "1", b: "2" }, { b: "2", a: "1" })).toBe(true);
    expect(isSamePageQuery({ a: "1" }, { a: "1", b: "2" })).toBe(false);
  });

  it("leaves out the keys that only record the view's state", () => {
    const base = { workspace: "shop" };
    expect(
      isSamePageQuery(base, {
        workspace: "shop",
        record: "42",
        live: "0",
        "api.period": "24h",
        "api.compare": "previous",
        "api.from": "2026-10-01",
      }),
    ).toBe(true);
    expect(isSamePageQuery(base, { workspace: "blog", record: "42" })).toBe(
      false,
    );
  });

  it("asks the layout URL for a query", () => {
    expect(layoutUrlWithQuery("/p/pagelayout", { workspace: "a b" })).toBe(
      "/p/pagelayout?workspace=a+b",
    );
    expect(layoutUrlWithQuery("/p/pagelayout", {})).toBe("/p/pagelayout");
  });

  it("fills a page's layout URL with its route parameters", () => {
    expect(
      fillRouteParams("/dms/pages/projects/project/:id/pagelayout", {
        id: "p1",
      }),
    ).toBe("/dms/pages/projects/project/p1/pagelayout");
  });
});

describe("a header button's target URL", () => {
  it("links to the page's scope, and follows it", async () => {
    await mountBar([
      {
        id: "matrix",
        label: "Open matrix",
        target: {
          type: "page",
          url: "/modules/lang/translations?workspace={{query.workspace}}&missingIn={{params.locale}}",
        },
      },
    ]);
    expect(buttons()[0]?.dataset.to).toBe(
      "/modules/lang/translations?workspace=web&missingIn=de",
    );

    route.query = { workspace: "docs" };
    await nextTick();
    expect(buttons()[0]?.dataset.to).toBe(
      "/modules/lang/translations?workspace=docs&missingIn=de",
    );

    route.query = {};
    await nextTick();
    expect(buttons()[0]?.dataset.to).toBe(
      "/modules/lang/translations?missingIn=de",
    );
  });

  it("runs an API target on the page's record", async () => {
    await mountBar([
      {
        id: "export",
        label: "Export",
        target: {
          type: "api",
          url: "/api/lang/export?workspace={{query.workspace}}",
          successMessage: "Done",
        },
        confirm: { title: "Export?" },
      },
    ]);
    buttons()[0]?.click();
    await vi.waitFor(() =>
      expect(authFetch).toHaveBeenCalledWith("/api/lang/export?workspace=web", {
        method: "POST",
      }),
    );
  });
  it("runs a download target on the page's scope, as a button", async () => {
    await mountBar([
      {
        id: "download-language",
        label: "Download",
        target: {
          type: "download",
          url: "/api/lang/translations/export?workspace={{query.workspace}}&locale={{params.locale}}",
          filename: "{{params.locale}}.json",
        },
      },
    ]);
    expect(buttons()[0]?.dataset.to).toBeUndefined();
    buttons()[0]?.click();
    await vi.waitFor(() =>
      expect(rawFetch).toHaveBeenCalledWith(
        "/api/lang/translations/export?workspace=web&locale=de",
        { responseType: "blob" },
      ),
    );
    expect(downloads).toEqual(["de.json"]);
  });
});

describe("a header button's label", () => {
  it("reads the page's query and params as its parameters, and follows them", async () => {
    route.query = { workspace: "web", file: "fr" };
    await mountBar([
      {
        id: "download",
        label: "Download {file}.json for {locale}",
        target: { type: "page", url: "/x" },
      },
    ]);
    expect(labels()).toEqual(["Download fr.json for de"]);

    route.query = { workspace: "web", file: "it" };
    await nextTick();
    expect(labels()).toEqual(["Download it.json for de"]);
  });
});

const download = (disabled: boolean) => ({
  id: "download",
  label: "Download",
  target: { type: "page", url: "/download" },
  disabled,
});

const mountOutlet = (servedQuery?: Record<string, string>) =>
  mount(
    "../layers/dms-layout/app/build/components/layout/PageHeaderActionsOutlet.vue",
    { actions: [download(false)], servedQuery },
  );

describe("a header button's availability", () => {
  it("is not asked again while the query is the one it was served for", async () => {
    await mountOutlet({ workspace: "web" });
    expect(authFetch).not.toHaveBeenCalled();
    expect(buttons()[0]?.disabled).toBe(false);
  });

  it("keeps the last buttons and shows the failure when asking again fails", async () => {
    const toast = { add: vi.fn(() => ({ id: "failure" })), remove: vi.fn() };
    vi.stubGlobal("useToast", () => toast);
    authFetch.mockRejectedValue(new Error("layout unavailable"));
    await mountOutlet({ workspace: "web" });

    route.query = { workspace: "gone" };
    await nextTick();
    await new Promise((resolve) => setTimeout(resolve));

    expect(authFetch).toHaveBeenCalledWith(`${LAYOUT_URL}?workspace=gone`);
    expect(labels()).toEqual(["Download"]);
    expect(buttons()[0]?.disabled).toBe(false);
    expect(toast.add).toHaveBeenCalledTimes(1);
    expect(toast.add).toHaveBeenCalledWith(
      expect.objectContaining({ title: "error.500.description" }),
    );
  });

  it("shows no failure once the page is left", async () => {
    const toast = { add: vi.fn(() => ({ id: "failure" })), remove: vi.fn() };
    vi.stubGlobal("useToast", () => toast);
    authFetch.mockImplementation(async () => {
      app?.unmount();
      app = undefined;
      throw new Error("layout unavailable");
    });
    await mountOutlet({ workspace: "web" });
    route.query = { workspace: "gone" };
    await new Promise((resolve) => setTimeout(resolve));
    expect([app, toast.add.mock.calls]).toEqual([undefined, []]);
  });

  it("is asked again for the page's query when it changes", async () => {
    authFetch.mockResolvedValue({
      components: {},
      layout: { options: { headerActions: [download(true)] } },
    });
    await mountOutlet({ workspace: "web" });

    route.query = { workspace: "gone" };
    await nextTick();
    await new Promise((resolve) => setTimeout(resolve));
    expect(authFetch).toHaveBeenCalledWith(`${LAYOUT_URL}?workspace=gone`);
    expect(buttons()[0]?.disabled).toBe(true);

    route.query = { workspace: "web" };
    await nextTick();
    expect(buttons()[0]?.disabled).toBe(false);
  });

  it("shows a button it hides only for the queries it does not hide it for", async () => {
    const addKey = {
      id: "add-key",
      label: "Add key",
      target: download(false).target,
    };
    authFetch.mockResolvedValue({
      components: {},
      layout: { options: { headerActions: [download(false)] } },
    });
    await mount(
      "../layers/dms-layout/app/build/components/layout/PageHeaderActionsOutlet.vue",
      { actions: [download(false), addKey], servedQuery: { workspace: "web" } },
    );
    expect(labels()).toEqual(["Download", "Add key"]);

    route.query = { workspace: "modules" };
    await nextTick();
    await new Promise((resolve) => setTimeout(resolve));
    expect(authFetch).toHaveBeenCalledWith(`${LAYOUT_URL}?workspace=modules`);
    expect(labels()).toEqual(["Download"]);

    route.query = { workspace: "web" };
    await nextTick();
    expect(labels()).toEqual(["Download", "Add key"]);
  });
});

describe("a header button's availability on a record and after a write", () => {
  it("is asked again on the record of the page's route parameters", async () => {
    const pattern = "/projects/project/:id";
    vi.stubGlobal("useSiteLayout", () => ({
      quickActions: ref(null),
      findMatchingRoute: () => ({
        metadata: {
          fullSlug: pattern,
          layoutUrl: `/dms/pages${pattern}/pagelayout`,
        },
        params: { id: route.path.split("/").at(-1) },
      }),
    }));
    authFetch.mockResolvedValue({
      components: {},
      layout: { options: { headerActions: [] } },
    });
    route.path = "/projects/project/p1";
    await mount(
      "../layers/dms-layout/app/build/components/layout/PageHeaderActionsOutlet.vue",
      {
        actions: [download(false)],
        servedQuery: { workspace: "web" },
        servedParams: { id: "p1" },
      },
    );
    expect(authFetch).not.toHaveBeenCalled();

    route.path = "/projects/project/missing";
    await nextTick();
    await new Promise((resolve) => setTimeout(resolve));
    expect(authFetch).toHaveBeenCalledWith(
      "/dms/pages/projects/project/missing/pagelayout?workspace=web",
    );
    expect(labels()).toEqual([]);
    route.path = "/modules/lang/queue/de";
  });

  it("is asked again once a write refreshed the page", async () => {
    authFetch.mockResolvedValue({
      components: {},
      layout: { options: { headerActions: [download(true)] } },
    });
    await mountOutlet({ workspace: "web" });
    expect(authFetch).not.toHaveBeenCalled();

    await refreshPageBlocks();
    await new Promise((resolve) => setTimeout(resolve));
    expect(authFetch).toHaveBeenCalledWith(`${LAYOUT_URL}?workspace=web`);
    expect(buttons()[0]?.disabled).toBe(true);
  });

  it("is never asked again when no button declares one", async () => {
    await mountOutlet(undefined);
    route.query = { workspace: "gone" };
    await nextTick();
    await refreshPageBlocks();
    expect(authFetch).not.toHaveBeenCalled();
  });
});

describe("the order of the header's buttons", () => {
  const served = (id: string, order?: number): LayoutHeaderAction => ({
    id,
    label: id,
    target: { type: "page", url: `/${id}` },
    order,
  });

  async function mountPage(
    actions: LayoutHeaderAction[],
    options?: PageHeaderActionsOptions,
  ) {
    const { default: Outlet } =
      await import("../layers/dms-layout/app/entries/components/layout/PageHeaderActionsOutlet");
    const Page = defineComponent({
      setup() {
        usePageHeaderActions(() => h("button", "Export"), options);
        return () => null;
      },
    });
    const Body = defineComponent({
      setup() {
        const pageHost = providePageHeaderActions();
        const Rendered = defineComponent({
          setup() {
            pageHost.markSlotRendered();
            return () => null;
          },
        });
        return () => [h(Outlet, { actions }), h(Page), h(Rendered)];
      },
    });
    app = createApp(Body);
    app.component("UButton", ButtonStub);
    app.component("UTooltip", SlotStub);
    app.mount(host);
    await nextTick();
  }

  it("puts the page's actions after the served buttons by default", async () => {
    await mountPage([served("add-key"), served("add-language")]);
    expect(labels()).toEqual(["add-key", "add-language", "Export"]);
  });

  it("puts them before the served buttons of a greater order", async () => {
    await mountPage([served("add-key")], { order: -1 });
    expect(labels()).toEqual(["Export", "add-key"]);
  });

  it("sorts the served buttons by order, the declared order breaking ties", async () => {
    await mountPage(
      [served("last", 2), served("first"), served("second"), served("mid", 1)],
      { order: 1 },
    );
    expect(labels()).toEqual(["first", "second", "mid", "Export", "last"]);
  });
});
