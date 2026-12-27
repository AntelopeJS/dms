// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MOCKUP_WRITE_DELAY_MS } from "../layers/dms-ui/app/entries/composables/block-preview/useMockupSpec";
import type { MockupSpecDocument } from "../layers/dms-ui/app/entries/utils/mockupSpec";
import {
  flush,
  mockupPage,
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";
import { installApiErrorRuntime } from "./helpers/api-error-runtime";

const CONVERT_URL = "/api/mockup-components";
const TREE = {
  component: "DmsCardPanel",
  children: [{ component: "DmsSectionHeader", props: { title: "Club" } }],
};
const SKETCH = { type: "sketch", options: { html: "<div>Gold</div>" } };
const LINKED = {
  type: "sketch",
  options: {
    html: "<div>Gold</div>",
    component: { name: "loyalty-banner", sketch: "a".repeat(64) },
  },
};

const SPEC: MockupSpecDocument = {
  version: 1,
  pages: [
    {
      id: "orders",
      title: "Orders",
      tree: [
        { id: "club", type: "Composition", options: { tree: TREE } },
        SKETCH,
        { id: "revenue", type: "KpiCard", options: { title: "Revenue" } },
        LINKED,
      ],
    },
  ],
};

const STATE = mockupState({
  pages: [
    mockupPage({
      options: {},
      tree: [],
      paths: {
        "block-0": "/pages/0/tree/0",
        "block-1": "/pages/0/tree/1",
        "block-2": "/pages/0/tree/2",
        "block-3": "/pages/0/tree/3",
      },
    }),
  ],
});

let runtime: MockupRuntime;
let viewer: MountedViewer;
let answer: () => Promise<object>;

const find = (selector: string) =>
  viewer.host.querySelector<HTMLElement>(selector);

async function click(selector: string): Promise<void> {
  find(selector)?.click();
  await flush();
}

async function convertAs(name: string): Promise<void> {
  await click("[data-dms-mockup-convert-open]");
  const input = find("[data-dms-mockup-convert-name]");
  if (!(input instanceof HTMLInputElement)) throw new Error("no name input");
  input.value = name;
  input.dispatchEvent(new Event("input"));
  await flush();
  await click("[data-dms-mockup-convert-submit]");
}

async function saved(): Promise<void> {
  await new Promise((resolve) =>
    setTimeout(resolve, MOCKUP_WRITE_DELAY_MS + 50),
  );
  await flush();
}

/** The body of a refused request: a translation key, and the values it names. */
interface RefusalBody {
  message: string;
  params?: Record<string, string>;
}

/** A refusal as `$authFetch` throws it: the failed response and the body the server answered. */
function refusal(status: number, data: RefusalBody) {
  return Object.assign(new Error(`HTTP ${status}`), {
    response: new Response(null, { status }),
    statusCode: status,
    data,
  });
}

function sent() {
  return runtime.authFetch.mock.calls.filter(([url]) => url === CONVERT_URL);
}

beforeEach(async () => {
  runtime = stubMockupRuntime({ spec: structuredClone(SPEC) });
  installApiErrorRuntime().mergeLocaleMessage("en", {
    dms: { refusals: { mockup: { convert_invalid: "Refused: {reason}" } } },
  });
  const base = runtime.authFetch.getMockImplementation();
  runtime.authFetch.mockImplementation(async (url, init) =>
    url === CONVERT_URL ? answer() : (base?.(url, init) ?? {}),
  );
  viewer = await mountViewer();
  await viewer.publish("state", STATE);
  await viewer.say({ type: "ready" });
});

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

describe("Convert to reusable component", () => {
  it("sends a Composition drawing its own tree with the name given, and puts the node answered in its place as an edit (fails when the tree stays inline in the spec)", async () => {
    const node = {
      id: "club",
      type: "Composition",
      options: { uses: "club-card" },
    };
    answer = async () => ({ node, file: "design/components/club-card.json" });
    await viewer.say({ type: "select", path: "block-0" });
    await convertAs("club-card");
    await saved();

    expect(sent().map(([, init]) => init?.body)).toEqual([
      { component: "club-card", node: SPEC.pages[0].tree[0] },
    ]);
    expect(runtime.file.spec.pages[0].tree[0]).toEqual(node);
    expect(find("[data-dms-mockup-convert]")).toBeNull();
  });

  it("offers it on a custom zone, and on a linked one names its component and converts it again under that name, which links what it draws now (fails when a drifted zone cannot be linked again)", async () => {
    const relinked = {
      ...LINKED,
      options: {
        ...LINKED.options,
        component: { name: "loyalty-banner", sketch: "b".repeat(64) },
      },
    };
    answer = async () => ({ node: relinked });
    await viewer.say({ type: "select", path: "block-1" });
    expect(find("[data-dms-mockup-convert-open]")).not.toBeNull();

    await viewer.say({ type: "select", path: "block-3" });
    expect(find("[data-dms-mockup-component]")?.textContent).toContain(
      "loyalty-banner",
    );
    await click("[data-dms-mockup-convert-open]");
    const input = find("[data-dms-mockup-convert-name]");
    expect(input instanceof HTMLInputElement ? input.value : "").toBe(
      "loyalty-banner",
    );
    await click("[data-dms-mockup-convert-submit]");
    await saved();

    expect(sent().map(([, init]) => init?.body)).toEqual([
      { component: "loyalty-banner", node: LINKED },
    ]);
    expect(runtime.file.spec.pages[0].tree[3]).toEqual(relinked);
  });

  it("offers nothing on a DMS block (fails when any block converts)", async () => {
    await viewer.say({ type: "select", path: "block-2" });

    expect(find("[data-dms-mockup-convert-open]")).toBeNull();
  });

  it("keeps the dialog open with the refusal when the name is taken, and changes nothing (fails when a refused conversion edits the spec)", async () => {
    answer = async () => {
      throw refusal(409, { message: "$dms.refusals.mockup.component_exists" });
    };
    await viewer.say({ type: "select", path: "block-1" });
    await convertAs("loyalty-banner");
    await saved();

    expect(find("[data-dms-mockup-convert-error]")?.textContent).toContain(
      "dms.refusals.mockup.component_exists",
    );
    expect(runtime.file.spec).toEqual(SPEC);
  });

  it("shows the reason the server gave for a refused section, and changes nothing (fails when every refusal reads as one generic failure)", async () => {
    answer = async () => {
      throw refusal(400, {
        message: "$dms.refusals.mockup.convert_invalid",
        params: { reason: "tree.component: script is no registry atom" },
      });
    };
    await viewer.say({ type: "select", path: "block-0" });
    await convertAs("club-card");
    await saved();

    expect(find("[data-dms-mockup-convert-error]")?.textContent).toContain(
      "Refused: tree.component: script is no registry atom",
    );
    expect(runtime.file.spec).toEqual(SPEC);
  });

  it.each([
    [
      "converted",
      (settle: PromiseWithResolvers<object>) =>
        settle.resolve({ node: LINKED }),
    ],
    [
      "refused",
      (settle: PromiseWithResolvers<object>) =>
        settle.reject(
          refusal(409, { message: "$dms.refusals.mockup.component_exists" }),
        ),
    ],
  ])(
    "leaves the dialog of a second section as it is when a first one, whose dialog was closed, is %s (fails when an answer closes, or writes its error in, whichever dialog is open)",
    async (_outcome, settle) => {
      const pending = Promise.withResolvers<object>();
      answer = () => pending.promise;
      await viewer.say({ type: "select", path: "block-1" });
      await convertAs("loyalty-banner");
      await click("[data-dms-mockup-convert] button");
      await viewer.say({ type: "select", path: "block-0" });
      await click("[data-dms-mockup-convert-open]");

      settle(pending);
      await flush();

      expect(find("[data-dms-mockup-convert]")).not.toBeNull();
      expect(find("[data-dms-mockup-convert-error]")).toBeNull();
    },
  );

  it("sends no name that cannot be a file name in design/components (fails when the name reaches the server unchecked)", async () => {
    await viewer.say({ type: "select", path: "block-1" });
    await convertAs("../Loyalty Banner");

    expect(sent()).toEqual([]);
    expect(
      find("[data-dms-mockup-convert-submit]")?.hasAttribute("disabled"),
    ).toBe(true);
  });
});
