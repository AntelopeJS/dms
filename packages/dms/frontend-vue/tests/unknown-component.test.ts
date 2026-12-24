// @vitest-environment jsdom
import {
  computed,
  createApp,
  defineComponent,
  h,
  nextTick,
  onMounted,
  provide,
  ref,
  type Component,
  type FunctionalComponent,
} from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import RecursiveComponent from "../layers/dms-ui/app/components/RecursiveComponent.vue";
import { resolveComponentChildren } from "../layers/dms-ui/app/utils/componentTree";
import type { ComponentInfo } from "../layers/dms-core/app/types/page";
import uiEnglish from "../layers/dms-ui/app/entries/i18n/locales/ui-en-GB.json";
import { useRealDataEngine } from "./fixtures/dataEngine";

const REPORT = "/api/unknown-components";

const Card = defineComponent({
  setup:
    (_, { slots }) =>
    () =>
      h("section", slots.default?.()),
});

const Leaf = defineComponent({
  props: { label: String },
  setup: (props) => () => h("p", { class: "leaf" }, props.label),
});

const UAlert: FunctionalComponent<{ title?: string; description?: string }> = (
  props,
) => h("div", { role: "alert" }, [props.title, props.description].join(" "));
UAlert.props = ["title", "description"];

const REGISTRY = new Map<string, Component>([
  ["DmsCard", Card],
  ["DmsLeaf", Leaf],
]);

const leaf = (id: string, slot?: string) => ({
  id,
  ...(slot && { slot }),
  component: { componentName: "DmsLeaf", options: { label: id } },
});

const pageWith = (name: string): ComponentInfo => ({
  componentName: "DmsCard",
  children: [
    leaf("before"),
    {
      id: "unknown",
      component: {
        componentName: name,
        children: [leaf("inside"), leaf("slotted", "footer")],
      },
    },
    leaf("after"),
  ],
});

interface ReportRequest {
  method: string;
  body: { page: string; component: string };
}

const authFetch =
  vi.fn<(url: string, request: ReportRequest) => Promise<void>>();
const isLoggedIn = ref(true);
let currentPage: string;

async function view(node: ComponentInfo) {
  const [component] = resolveComponentChildren([
    { id: "root", component: node },
  ]);
  const app = createApp(() =>
    h(RecursiveComponent, { component, pageId: "page", componentId: "root" }),
  );
  app.component("UAlert", UAlert);
  app.component("DmsRecursiveComponent", RecursiveComponent);
  const host = document.createElement("div");
  app.mount(host);
  await vi.dynamicImportSettled();
  await nextTick();
  const drawn = {
    html: host.innerHTML,
    alert: host.querySelector("[role=alert]")?.textContent,
    leaves: [...host.querySelectorAll(".leaf")].map((each) => each.textContent),
  };
  app.unmount();
  return drawn;
}

function messageOf(key: string, values: { name?: string } = {}): string {
  const { unknown_component, block_preview } = uiEnglish.dms;
  const messages = new Map([
    ["dms.unknown_component.message", unknown_component.message],
    ["dms.unknown_component.check", unknown_component.check],
    ["dms.block_preview.unknown_component", block_preview.unknown_component],
  ]);
  return (messages.get(key) ?? key).replace("{name}", values.name ?? "");
}

beforeEach(() => {
  useRealDataEngine();
  authFetch.mockReset().mockResolvedValue();
  isLoggedIn.value = true;
  currentPage = "sales.orders";
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("provide", provide);
  vi.stubGlobal("onMounted", onMounted);
  vi.stubGlobal("useI18n", () => ({ t: messageOf }));
  vi.stubGlobal("useTranslation", () => ({ processI18n: String }));
  vi.stubGlobal("resolveDmsComponent", (name?: string) =>
    name ? REGISTRY.get(name) : undefined,
  );
  vi.stubGlobal("useDmsUserSession", () => ({ loggedIn: isLoggedIn }));
  vi.stubGlobal("useAuthFetch", () => ({ $authFetch: authFetch }));
  vi.stubGlobal("useDmsRoute", () => ({ path: "/sales/orders" }));
  vi.stubGlobal("findPageRoute", () => ({
    metadata: { fullId: currentPage },
    params: {},
  }));
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("a component name a page holds and nothing registers", () => {
  it("says the name and what to check in development, draws every other block, its own children included, and reports nothing (fails when the unknown component takes its children with it)", async () => {
    const { alert, leaves } = await view(pageWith("AcmeMap"));

    expect(alert).toBe(
      "“AcmeMap” is not a registered component. Check the componentName the backend sends, and that an installed frontend module registers a component under this name.",
    );
    expect(leaves).toEqual(["before", "inside", "slotted", "after"]);
    expect(authFetch).not.toHaveBeenCalled();
  });

  it("shows a neutral message in production, with the name nowhere in the page, and draws every other block (fails when production shows the development notice)", async () => {
    vi.stubEnv("DEV", false);

    const { alert, html, leaves } = await view(pageWith("AcmeChart"));

    expect(alert?.trim()).toBe("This part of the page can’t be shown.");
    expect(html).not.toContain("AcmeChart");
    expect(leaves).toEqual(["before", "inside", "slotted", "after"]);
  });

  it("reports the name and the page once for ten views, and again on another page (fails when every view sends a report)", async () => {
    vi.stubEnv("DEV", false);

    for (let count = 0; count < 10; count += 1) {
      await view(pageWith("AcmeTimeline"));
    }
    currentPage = "sales.invoices";
    await view(pageWith("AcmeTimeline"));

    expect(authFetch.mock.calls).toEqual(
      ["sales.orders", "sales.invoices"].map((page) => [
        REPORT,
        { method: "POST", body: { page, component: "AcmeTimeline" } },
      ]),
    );
  });

  it("sends nothing for a page whose blocks are all known, nor for a visitor with no session (fails when the report does not wait for an unknown name or a session)", async () => {
    vi.stubEnv("DEV", false);

    await view(pageWith("DmsCard"));
    isLoggedIn.value = false;
    await view(pageWith("AcmeVisitor"));

    expect(authFetch).not.toHaveBeenCalled();
  });

  it("keeps the page when the report is refused (fails when a 429 surfaces as an unhandled rejection)", async () => {
    vi.stubEnv("DEV", false);
    authFetch.mockRejectedValue(new Error("429"));

    const { leaves } = await view(pageWith("AcmeRefused"));

    expect(authFetch).toHaveBeenCalledOnce();
    expect(leaves).toEqual(["before", "inside", "slotted", "after"]);
  });
});
