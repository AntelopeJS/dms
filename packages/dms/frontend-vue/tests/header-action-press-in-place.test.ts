// @vitest-environment jsdom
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
} from "vue";
import {
  registerQuickActionTarget,
  runMountedQuickAction,
} from "../layers/dms-ui/app/entries/utils/quickActionTargets";
import {
  BLOCK_REFRESH_EVENT,
  type PageBlocksRefreshDetail,
} from "../layers/dms-ui/app/utils/blockRefresh";
import { useRowSidePanelContent } from "../layers/dms-ui/app/entries/composables/layout/rowSidePanel";
import { stubMiscActions } from "./helpers/misc-runtime";

const authFetch = vi.fn(async () => ({}));

const MEMBERS_PATH = "/settings/workspace/members";
const TABLE_ID = "table";
const INVITE = "invite";

const INVITE_HEADER_ACTION = {
  id: `${TABLE_ID}:${INVITE}`,
  componentId: TABLE_ID,
  buttonId: INVITE,
  label: "Invite members",
  color: "primary" as const,
};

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

let app: App | undefined;
let host: HTMLDivElement;
let route: { path: string; query: Record<string, string> };
const routerReplace = vi.fn(() => Promise.resolve());

beforeEach(() => {
  stubMiscActions();
  routerReplace.mockClear();
  authFetch.mockClear();
  vi.stubGlobal("useAuthFetch", () => ({ $authFetch: authFetch }));
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("useTranslation", () => ({
    processI18n: (value: string) => value,
    processApiMessage: (value: string) => value,
  }));
  vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));
  route = reactive({ path: MEMBERS_PATH, query: {} });
  vi.stubGlobal("useDmsRoute", () => route);
  vi.stubGlobal("useDmsRouter", () => ({ replace: routerReplace }));
  vi.stubGlobal("useSiteLayout", () => ({
    quickActions: ref(null),
    findMatchingRoute: () => ({ metadata: { layoutUrl: MEMBERS_PATH } }),
    pageLayouts: ref({
      [MEMBERS_PATH]: {
        components: {
          [TABLE_ID]: { options: { customButtons: [{ id: INVITE }] } },
        },
      },
    }),
  }));
  vi.stubGlobal("servedQuickActions", () => undefined);
  vi.stubGlobal("findPageRoute", () => ({ params: {} }));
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

function onRefreshEvent(handler: (detail: PageBlocksRefreshDetail) => void) {
  const listener = (event: CustomEventInit<PageBlocksRefreshDetail>) => {
    if (event.detail) handler(event.detail);
  };
  window.addEventListener(BLOCK_REFRESH_EVENT, listener);
  return () => window.removeEventListener(BLOCK_REFRESH_EVENT, listener);
}

type LayoutHeaderAction =
  import("../layers/dms-layout/app/entries/components/layout/PageHeaderActionBar").LayoutHeaderAction;

async function mountHeaderBar(
  actions: LayoutHeaderAction[] = [INVITE_HEADER_ACTION],
) {
  const { default: PageHeaderActionBar } =
    await import("../layers/dms-layout/app/entries/components/layout/PageHeaderActionBar");
  return mountHeader(PageHeaderActionBar, actions);
}

async function mountHeader(header: Component, actions: LayoutHeaderAction[]) {
  app = createApp({ render: () => h(header, { actions }) });
  app.component("UButton", ButtonStub);
  app.component(
    "UTooltip",
    defineComponent({
      props: { text: String },
      setup:
        (props, { slots }) =>
        () =>
          h("div", { "data-tooltip": props.text }, slots.default?.()),
    }),
  );
  app.mount(host);
  await nextTick();
  const button = host.querySelector("button");
  if (!button) throw new Error("the header action did not render");
  return button;
}

describe("a header action pressing a table view button", () => {
  it("presses the mounted table view in place, on the click, without a server visit", async () => {
    const run = vi.fn();
    const unregister = registerQuickActionTarget({
      path: MEMBERS_PATH,
      componentId: TABLE_ID,
      run,
    });
    try {
      const button = await mountHeaderBar();
      button.click();

      expect(run).toHaveBeenCalledTimes(1);
      expect(run).toHaveBeenCalledWith({ kind: "button", button: INVITE });
      expect(routerReplace).not.toHaveBeenCalled();
    } finally {
      unregister();
    }
  });

  it("falls back to the URL when the table view is not mounted", async () => {
    const button = await mountHeaderBar();
    button.click();

    expect(routerReplace).toHaveBeenCalledTimes(1);
    expect(routerReplace).toHaveBeenCalledWith({
      query: {
        quickAction: "button",
        quickActionComponent: TABLE_ID,
        quickActionButton: INVITE,
      },
    });
  });
});

describe("header buttons", () => {
  it("presses a table view's add placed in the header", async () => {
    const run = vi.fn();
    const unregister = registerQuickActionTarget({
      path: MEMBERS_PATH,
      componentId: TABLE_ID,
      run,
    });
    try {
      const button = await mountHeaderBar([
        { id: `${TABLE_ID}:add`, componentId: TABLE_ID, label: "New" },
      ]);
      button.click();
      expect(run).toHaveBeenCalledWith({ kind: "add" });
    } finally {
      unregister();
    }
  });

  it("runs a declared button's target as a toolbar button", async () => {
    const purge: LayoutHeaderAction = {
      id: "purge",
      label: "Purge",
      target: { type: "api", url: "/api/purge", successMessage: "Done" },
      confirm: { title: "Purge?" },
    };
    const button = await mountHeaderBar([purge]);
    button.click();
    await vi.waitFor(() =>
      expect(authFetch).toHaveBeenCalledWith("/api/purge", { method: "POST" }),
    );
  });

  it("reloads the blocks a button names once it changed something, else the page", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const refreshed: PageBlocksRefreshDetail["blocks"][] = [];
    const stop = onRefreshEvent((detail) => refreshed.push(detail.blocks));
    const pay: LayoutHeaderAction = {
      id: "pay",
      label: "Pay",
      target: { type: "api", url: "/api/pay", successMessage: "Paid" },
    };
    const named = await mountHeaderBar([{ ...pay, refreshBlocks: ["totals"] }]);
    named.click();
    await vi.waitFor(() => expect(refreshed).toEqual([["totals"]]));
    app?.unmount();
    const unnamed = await mountHeaderBar([pay]);
    unnamed.click();
    await vi.waitFor(() => expect(refreshed).toEqual([["totals"], undefined]));
    stop();
  });

  it("draws a page target as a link", async () => {
    const button = await mountHeaderBar([
      { id: "docs", label: "Docs", target: { type: "page", url: "/docs" } },
    ]);
    expect(button.dataset.to).toBe("/docs");
  });

  it("leaves out a quick action the user is not served", async () => {
    await expect(
      mountHeaderBar([
        {
          id: "new",
          label: "",
          target: { type: "quickAction", id: "billing:new-invoice" },
        },
      ]),
    ).rejects.toThrow(/did not render/);
  });
});

describe("a header button its availability refuses", () => {
  it.each<LayoutHeaderAction["target"]>([
    { type: "page", url: "/invite" },
    { type: "quickAction", id: "members:invite" },
  ])("says why it is disabled, for a $type target", async (target) => {
    vi.stubGlobal("useSiteLayout", () => ({
      quickActions: ref({
        actions: {
          "members:invite": {
            id: "invite",
            displayName: "Invite",
            target: { type: "navigate", to: "/invite" },
          },
        },
      }),
      findMatchingRoute: () => undefined,
    }));
    const button = await mountHeaderBar([
      {
        id: "header-0",
        label: "Invite",
        target,
        disabled: true,
        disabledReason: "Every seat is taken",
      },
    ]);

    expect(button.disabled).toBe(true);
    expect(button.closest<HTMLElement>("[data-tooltip]")?.dataset.tooltip).toBe(
      "Every seat is taken",
    );
  });
});

describe("runMountedQuickAction", () => {
  const intent = { kind: "button", button: INVITE } as const;

  it("only answers for the table view of that page", () => {
    const run = vi.fn();
    const unregister = registerQuickActionTarget({
      path: MEMBERS_PATH,
      componentId: TABLE_ID,
      run,
    });

    expect(
      runMountedQuickAction("/settings/workspace/roles", TABLE_ID, intent),
    ).toBe(false);
    expect(runMountedQuickAction(MEMBERS_PATH, "other", intent)).toBe(false);
    expect(run).not.toHaveBeenCalled();
    expect(runMountedQuickAction(MEMBERS_PATH, TABLE_ID, intent)).toBe(true);
    expect(run).toHaveBeenCalledOnce();

    unregister();
    expect(runMountedQuickAction(MEMBERS_PATH, TABLE_ID, intent)).toBe(false);
    expect(run).toHaveBeenCalledOnce();
  });
});

it("closes the side panel a header button opened when the page is left (fails when the buttons outlive their page)", async () => {
  const { default: PageHeaderActionsOutlet } =
    await import("../layers/dms-layout/app/entries/components/layout/PageHeaderActionsOutlet");
  const panel = useRowSidePanelContent();
  const button = await mountHeader(PageHeaderActionsOutlet, [
    {
      id: "details",
      label: "Details",
      target: {
        type: "sidePanel",
        component: { componentName: "MemberDetails" },
      },
    },
  ]);
  button.click();
  await vi.waitFor(() => expect(panel.value).not.toBeNull());

  route.query = { tab: "pending" };
  await nextTick();
  expect(panel.value).not.toBeNull();

  route.path = "/settings/workspace/roles";
  await nextTick();
  expect(panel.value).toBeNull();
  expect(host.querySelectorAll("button")).toHaveLength(1);
});
