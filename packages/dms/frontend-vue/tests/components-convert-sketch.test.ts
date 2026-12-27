// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MOCKUP_WRITE_DELAY_MS } from "../layers/dms-ui/app/entries/composables/block-preview/useMockupSpec";
import type {
  MockupSpecDocument,
  MockupSpecNode,
} from "../layers/dms-ui/app/entries/utils/mockupSpec";
import {
  flush,
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";

const COMPONENTS_URL = "/api/mockup-components";
const KPI_CARD_STAND_IN = { name: "KpiCardStandIn", render: () => null };
const SKETCH = {
  type: "sketch",
  options: { html: "<div>Gold</div>", caption: "Loyalty banner" },
};
const LINKED = {
  ...SKETCH,
  options: {
    ...SKETCH.options,
    component: { name: "loyalty-banner", sketch: "a".repeat(64) },
  },
};
const SPEC: MockupSpecDocument = {
  version: 1,
  pages: [
    {
      id: "orders",
      title: "Orders",
      tree: [{ id: "revenue", type: "KpiCard" }, SKETCH],
    },
  ],
};

let runtime: MockupRuntime;
let viewer: MountedViewer;

const find = (selector: string) =>
  viewer.host.querySelector<HTMLElement>(selector);

async function settle(): Promise<void> {
  for (let round = 0; round < 5; round += 1) await flush();
}

async function convertAs(name: string): Promise<void> {
  find("[data-dms-design-to-create-convert]")?.click();
  await flush();
  await nameAndSubmit(name);
}

async function nameAndSubmit(name: string): Promise<void> {
  const input = find("[data-dms-mockup-convert-name]");
  if (!(input instanceof HTMLInputElement)) throw new Error("no name input");
  input.value = name;
  input.dispatchEvent(new Event("input"));
  await flush();
  find("[data-dms-mockup-convert-submit]")?.click();
  await new Promise((resolve) =>
    setTimeout(resolve, MOCKUP_WRITE_DELAY_MS + 50),
  );
  await settle();
}

beforeEach(async () => {
  runtime = stubMockupRuntime({
    spec: structuredClone(SPEC),
    query: { page: "orders", mode: "design" },
  });
  const base = runtime.authFetch.getMockImplementation();
  runtime.authFetch.mockImplementation(async (url, init) => {
    if (url !== COMPONENTS_URL) return base?.(url, init) ?? {};
    return init?.method === "POST" ? { node: LINKED } : { compositions: [] };
  });
  viewer = await mountViewer({ DmsKpiCard: KPI_CARD_STAND_IN });
  await viewer.publish("state", mockupState());
  await settle();
});

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

describe("Convert a sketch from the Design system tab", () => {
  it("converts a sketch from its row to create, which leaves the row and shows at once as a composition to compose (fails when a converted sketch stays to create or the project lane stays empty)", async () => {
    expect(find("[data-dms-design-to-create]")?.textContent).toContain(
      "Loyalty banner",
    );

    await convertAs("loyalty-banner");

    expect(
      runtime.authFetch.mock.calls
        .filter(([url, init]) => url === COMPONENTS_URL && init?.method)
        .map(([, init]) => init?.body),
    ).toEqual([{ component: "loyalty-banner", node: SKETCH }]);
    expect(runtime.file.spec.pages[0].tree[1]).toEqual(LINKED);
    expect(find("[data-dms-design-to-create]")).toBeNull();
    expect(
      find(
        '[data-dms-project-composition="loyalty-banner"] [data-dms-project-composition-pending]',
      ),
    ).not.toBeNull();
  });

  it("converts the sketch its dialog was opened on when the AI adds a block above it meanwhile (fails when it sends the block that took its place)", async () => {
    const sketch = { ...SKETCH, id: "club" };
    const theAIWrites = async (...tree: MockupSpecNode[]) => {
      runtime.file.spec = {
        version: 1,
        pages: [{ id: "orders", title: "Orders", tree }],
      };
      runtime.file.version += 1;
      await viewer.publish(
        "state",
        mockupState({ revision: runtime.file.version }),
      );
      await settle();
    };
    await theAIWrites({ id: "revenue", type: "KpiCard" }, sketch);
    find("[data-dms-design-to-create-convert]")?.click();
    await flush();
    await theAIWrites(
      { id: "new", type: "KpiCard" },
      { id: "revenue", type: "KpiCard" },
      sketch,
    );
    await nameAndSubmit("loyalty-banner");

    expect(
      runtime.authFetch.mock.calls.find(
        ([url, init]) => url === COMPONENTS_URL && init?.method,
      )?.[1]?.body,
    ).toEqual({ component: "loyalty-banner", node: sketch });
  });

  it("hands the composition to compose to the assistant only on a click, else shows the prompt to copy (fails when the agent starts on its own or the click is lost without an assistant)", async () => {
    const asked: unknown[] = [];
    const claim = (event: Event) => {
      asked.push(event instanceof CustomEvent ? event.detail : undefined);
      event.preventDefault();
    };
    window.addEventListener("dms:assistant-prompt", claim);
    await convertAs("loyalty-banner");
    expect(asked).toEqual([]);

    find("[data-dms-project-composition-compose]")?.click();
    await flush();
    window.removeEventListener("dms:assistant-prompt", claim);
    find("[data-dms-project-composition-compose]")?.click();
    await settle();

    const prompt =
      "dms.mockup.prompt_compose_component demo,Orders,loyalty-banner";
    expect(asked).toEqual([
      {
        source: "custom-zone",
        prompt,
        block: {
          mockup: "demo",
          page: "orders",
          path: "block-1",
          type: "sketch",
        },
      },
    ]);
    expect(find("[data-dms-mockup-prompt]")?.textContent).toContain(prompt);
  });
});
