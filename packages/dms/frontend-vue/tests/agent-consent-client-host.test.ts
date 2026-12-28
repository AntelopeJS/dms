// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  computed,
  createApp,
  defineComponent,
  h,
  nextTick,
  ref,
  watch,
  type App,
} from "vue";
import {
  browserRuntime,
  stubApiData,
  type ApiAnswer,
} from "./helpers/api-data-runtime";
import { defined } from "./helpers/defined";

const authFetch = vi.fn();

const Passthrough = defineComponent({
  setup:
    (_, { slots }) =>
    () =>
      h("div", [slots.default?.()]),
});

const Button = defineComponent({
  emits: ["click"],
  setup:
    (_, { emit }) =>
    () =>
      h("button", { onClick: () => emit("click") }),
});

const EmptyState = defineComponent({
  props: {
    title: String,
    actions: {
      type: Array<{ label: string; onClick: () => void }>,
      default: () => [],
    },
  },
  setup: (props) => () =>
    h("div", { "data-testid": "gone" }, [
      props.title,
      ...props.actions.map(({ onClick }) => h("button", { onClick })),
    ]),
});

let app: App;
let host: HTMLDivElement;

async function flush(): Promise<void> {
  for (let tick = 0; tick < 4; tick++) await nextTick();
  await new Promise((resolve) => setTimeout(resolve));
}

function consentRequest(extra: Record<string, ApiAnswer>): ApiAnswer {
  return {
    clientName: "Document Agent",
    redirectHost: "127.0.0.1:43123",
    requestedScope: "read",
    workspaces: [{ tenantId: "t1", name: "Sales", mayWrite: false }],
    ...extra,
  };
}

async function mount(request: ApiAnswer): Promise<void> {
  authFetch.mockResolvedValue(request);
  await mountConsent();
}

async function mountConsent(): Promise<void> {
  const { default: AgentConsent } =
    await import("../layers/dms-layout/app/entries/components/pages/settings/agents/AgentConsent");
  app = createApp(AgentConsent);
  browserRuntime(app);
  app.component("DmsSectionPanel", Passthrough);
  app.component("DmsEmptyState", EmptyState);
  for (const name of [
    "USkeleton",
    "DmsIconWell",
    "UBadge",
    "UFormField",
    "USelect",
    "URadioGroup",
  ]) {
    app.component(name, defineComponent({ render: () => h("span") }));
  }
  app.component("UButton", Button);
  app.mount(host);
  await flush();
}

beforeEach(() => {
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("ref", ref);
  vi.stubGlobal("watch", watch);
  vi.stubGlobal("useI18n", () => ({
    t: (key: string, params?: { host?: string }) =>
      params?.host === undefined ? key : `${key}:${params.host}`,
  }));
  vi.stubGlobal("useDmsRoute", () => ({ query: { request: "request-1" } }));
  vi.stubGlobal("useApiErrorPresenter", () => ({ presentError: vi.fn() }));
  stubApiData(authFetch);
  authFetch.mockReset();
  host = document.createElement("div");
  document.body.append(host);
});

afterEach(() => {
  app?.unmount();
  host.remove();
  vi.unstubAllGlobals();
});

const HOST_TESTID = '[data-testid="agent-consent-client-host"]';

it("shows the host of a metadata-document client's client_id (fails if the page drops clientIdHost or the guard rejects it)", async () => {
  await mount(consentRequest({ clientIdHost: "agent.example.com" }));
  expect(host.querySelector(HOST_TESTID)?.textContent?.trim()).toBe(
    "page.settings.agent_consent.client_host:agent.example.com",
  );
});

it("shows no client host for a registered client (fails if the page renders the line without a clientIdHost)", async () => {
  await mount(consentRequest({}));
  expect(host.querySelector('[data-testid="agent-consent-client"]')).not.toBe(
    null,
  );
  expect(host.querySelector(HOST_TESTID)).toBe(null);
});

it("offers a retry for a request that could not be loaded, and calls expired only one the server does not know", async () => {
  authFetch.mockRejectedValueOnce({ statusCode: 503 });
  authFetch.mockRejectedValueOnce({ statusCode: 404 });
  await mountConsent();
  const state = () => host.querySelector('[data-testid="gone"]');
  expect(state()?.textContent).toBe("dms.table.load_error_title");

  state()?.querySelector("button")?.click();
  await flush();
  expect(state()?.textContent).toBe("page.settings.agent_consent.gone_title");
});

it("shows the gone state for a clientIdHost that is not a string (fails if the type guard does not check clientIdHost)", async () => {
  await mount(consentRequest({ clientIdHost: 42 }));
  expect(host.querySelector('[data-testid="gone"]')?.textContent).toBe(
    "page.settings.agent_consent.gone_title",
  );
  expect(host.querySelector(HOST_TESTID)).toBe(null);
});

it.each([
  ["approve", "cursor://agent/callback?code=1", "answered.approve"],
  ["deny", "cursor://agent/callback?error=1", "answered.deny"],
  ["approve", "http://127.0.0.1:43123/callback?code=1", null],
])(
  "after %s, says the answer was sent when %s leaves the page on screen (fails when the button spins forever)",
  async (kind, redirectTo, shown) => {
    const assign = vi.fn();
    vi.stubGlobal("window", { location: { assign } });
    await mount(consentRequest({}));
    authFetch.mockResolvedValue({ redirectTo });
    defined(
      host.querySelector<HTMLElement>(`[data-testid="agent-consent-${kind}"]`),
    ).click();
    await flush();

    expect(assign).toHaveBeenCalledExactlyOnceWith(redirectTo);
    expect(host.querySelector('[data-testid="gone"]')?.textContent).toBe(
      shown ? `page.settings.agent_consent.${shown}` : undefined,
    );
  },
);
