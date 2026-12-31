// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MockupState } from "../layers/dms-ui/app/entries/utils/mockup";
import { applyMockupEdit } from "../layers/dms-ui/app/entries/utils/mockupEdit";
import type { MockupSpecDocument } from "../layers/dms-ui/app/entries/utils/mockupSpec";
import { defined } from "./helpers/defined";
import { resizeAll, stubObservers } from "./helpers/fake-observers";
import { overviewPages, VIEWPORT } from "./helpers/mockup-overview";
import {
  flush,
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";

type Flow = NonNullable<MockupState["flows"]>[number];

const step = (page: string, state?: string) => ({
  page,
  text: `On ${page}`,
  ...(state !== undefined && { state }),
});

const flowOf = (
  id: string,
  role: string,
  chapter: string,
  steps: Flow["steps"],
  extra: Partial<Flow> = {},
): Flow => ({
  id,
  role,
  chapter,
  title: `Flow ${id}`,
  description: `What ${id} is for.`,
  steps,
  ...extra,
});

/**
 * Five pages over two spaces: p1, p2 and p4 at the counter, p3 and p5 on the
 * handheld; p2 has a state. Four flows: one at the counter with a branch, one
 * on the handheld, one over both spaces, and one whose page is gone.
 */
function flowState(): MockupState {
  const spaceOf = ["counter", "counter", "handheld", "counter", "handheld"];
  return mockupState({
    spaces: [
      { id: "counter", title: "Counter" },
      { id: "handheld", title: "Handheld" },
    ],
    pages: overviewPages(5).map((page, index) => ({
      ...page,
      space: spaceOf[index],
      ...(index === 1 && {
        states: [
          { name: "refused", title: "Card refused", tree: [], paths: {} },
        ],
      }),
    })),
    flows: [
      flowOf("sell", "Seller", "Sell", [step("p1"), step("p2", "refused")], {
        rules: ["No invoice, no sale."],
        branches: [{ after: 1, when: "Cash", steps: [step("p4")] }],
      }),
      flowOf("receive", "Stock keeper", "Receive", [step("p3"), step("p5")]),
      flowOf("return", "Seller", "Returns", [step("p1"), step("p3")]),
      flowOf(
        "broken",
        "Manager",
        "Decide",
        [{ ...step("gone"), missing: "page" }],
        { review: true },
      ),
    ],
  });
}

let viewer: MountedViewer;
let runtime: MockupRuntime;
const startConversation = vi.fn();
const assistant = { isAvailable: true, startConversation };
const find = (selector: string) =>
  viewer.host.querySelector<HTMLElement>(selector);
const findAll = (selector: string) => [
  ...viewer.host.querySelectorAll<HTMLElement>(selector),
];
const attributes = (selector: string, name: string) =>
  findAll(selector).map((element) => element.getAttribute(name));
const listed = () =>
  attributes("[data-dms-mockup-flow]", "data-dms-mockup-flow");
const steps = () =>
  attributes("[data-dms-mockup-flow-step]", "data-dms-mockup-flow-step");
const rectOf = (id: string) => {
  const style = defined(find(`[data-dms-mockup-flow-step="${id}"]`)).style;
  return {
    x: Number.parseFloat(style.left),
    y: Number.parseFloat(style.top),
    height: Number.parseFloat(style.height),
  };
};

async function mount(query: Record<string, string> = {}): Promise<void> {
  runtime = stubMockupRuntime({ query });
  stubObservers();
  vi.stubGlobal("matchMedia", (media: string) => ({
    matches: media.includes("reduce"),
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  viewer = await mountViewer({}, { assistant });
  await viewer.publish("state", flowState());
  resizeAll(VIEWPORT.width, VIEWPORT.height);
  await flush();
}

async function openFlows(): Promise<void> {
  find('[data-dms-mockup-view] [aria-label="dms.mockup.flows.title"]')?.click();
  await vi.waitFor(() =>
    expect(find("[data-dms-mockup-flows]")).not.toBeNull(),
  );
  resizeAll(VIEWPORT.width, VIEWPORT.height);
  await flush();
}

const choose = async (label: string) => {
  findAll('[data-dms-mockup-overview-spaces] [role="radio"]')
    .find((radio) => radio.textContent?.trim() === label)
    ?.click();
  await flush();
};

describe("the Flows tab", () => {
  afterEach(() => {
    viewer.unmount();
    startConversation.mockClear();
    vi.unstubAllGlobals();
  });

  it("lists the flows by role then chapter, and lays out the first one's steps side by side with an arrow between them and its branch on a row of its own below (fails when a flow lands under another role, a step drops or a branch sits on the main row)", async () => {
    await mount();
    await openFlows();

    expect(runtime.route.query.mode).toBe("flows");
    expect(
      attributes("[data-dms-mockup-flow-role]", "data-dms-mockup-flow-role"),
    ).toEqual(["Seller", "Stock keeper", "Manager"]);
    expect(listed()).toEqual(["sell", "return", "receive", "broken"]);
    expect(steps()).toEqual(["s0", "s1", "b0-0"]);
    const [first, second, branch] = ["s0", "s1", "b0-0"].map(rectOf);
    expect(second?.y).toBe(first?.y);
    expect(second?.x).toBeGreaterThan(first?.x ?? 0);
    expect(branch?.y).toBeGreaterThan((first?.y ?? 0) + (first?.height ?? 0));
    expect(
      attributes("[data-dms-mockup-flow-arrow]", "data-dms-mockup-flow-arrow"),
    ).toEqual(["s0>s1", "s0>b0-0"]);
    expect(
      find('[data-dms-mockup-flow-step="b0-0"] [data-dms-mockup-flow-when]')
        ?.textContent,
    ).toContain("dms.mockup.flows.if Cash");
    expect(find('[data-dms-mockup-flow-step="s1"]')?.textContent).toContain(
      "dms.mockup.flows.state Card refused",
    );
    expect(find("[data-dms-mockup-flow-rules]")).not.toBeNull();
  });

  it("keeps the flows with a step on a page of the space chosen, a flow over two spaces in both (fails when a flow of the other space stays or one over two drops)", async () => {
    await mount();
    await openFlows();

    await choose("Handheld");
    expect(listed()).toEqual(["receive", "return", "broken"]);
    expect(runtime.route.query.space).toBe("handheld");

    await choose("Counter");
    expect(listed()).toEqual(["sell", "return", "broken"]);
  });

  it("lists in the pill of a page picked on the diagram the flows that use it, and opens the one chosen on the step of that page (fails when a flow without a step on the page is listed, or another flow or step opens)", async () => {
    await mount();
    find('[data-dms-mockup-overview-frame="p3"]')?.click();
    await flush();

    const items = [
      ...(find(
        "[data-dms-selection-flows]",
      )?.parentElement?.querySelectorAll<HTMLElement>("[data-menu-item]") ??
        []),
    ];
    expect(items.map((item) => item.getAttribute("data-menu-item"))).toEqual([
      "Flow receive",
      "Flow return",
    ]);
    items[1]?.click();
    await vi.waitFor(() =>
      expect(find("[data-dms-mockup-flows]")).not.toBeNull(),
    );
    resizeAll(VIEWPORT.width, VIEWPORT.height);
    await flush();

    expect(runtime.route.query).toMatchObject({
      mode: "flows",
      flow: "return",
    });
    expect(
      find('[data-dms-mockup-flow-step="s1"]')?.hasAttribute("data-picked"),
    ).toBe(true);
  });

  it("marks a flow to review, keeps its step on the page that is gone, and asks the assistant in plan mode for a fix of that step (fails when the step is dropped or the request lets the assistant write before the user agrees)", async () => {
    await mount({ mode: "flows", flow: "broken" });
    await vi.waitFor(() =>
      expect(find("[data-dms-mockup-flows]")).not.toBeNull(),
    );

    expect(
      find('[data-dms-mockup-flow="broken"] [data-dms-mockup-flow-review]'),
    ).not.toBeNull();
    expect(steps()).toEqual(["s0"]);
    expect(
      find('[data-dms-mockup-flow-step="s0"]')?.getAttribute("data-missing"),
    ).toBe("page");

    find("[data-dms-mockup-flow-review-fix]")?.click();
    await flush();

    expect(startConversation).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining("/flows/3"),
      { mode: "plan", send: true },
    );
    expect(startConversation.mock.calls[0]?.[0]).toContain(
      "dms.mockup.flows.review_page On gone,gone",
    );
  });
});

describe("a page renamed", () => {
  it("moves every step of a flow on it, a branch's included, and leaves the steps on another page (fails when a step keeps the old id, which reads as gone, or another page's step moves)", () => {
    const naming = (id: string): MockupSpecDocument => ({
      version: 1,
      pages: [
        { id, title: "Orders", tree: [] },
        { id: "orders-old", title: "Old", tree: [] },
      ],
      flows: [
        {
          id: "sell",
          role: "Seller",
          chapter: "Sell",
          title: "Sell",
          description: "Sell an order.",
          steps: [
            { page: id, state: "empty", text: "Opens the orders." },
            { page: "orders-old", text: "Opens an old order." },
          ],
          branches: [
            {
              after: 1,
              when: "No order",
              steps: [{ page: id, text: "Waits." }],
            },
          ],
        },
      ],
    });

    const next = applyMockupEdit(naming("orders"), {
      kind: "updatePage",
      page: "orders",
      id: "sales",
    });

    expect(next.spec).toEqual(naming("sales"));
  });
});
