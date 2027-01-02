// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MockupState } from "../layers/dms-ui/app/entries/utils/mockup";
import type { MockupAnnotation } from "../layers/dms-ui/app/entries/utils/mockupAnnotations";
import { applyMockupEdit } from "../layers/dms-ui/app/entries/utils/mockupEdit";
import type { MockupSpecDocument } from "../layers/dms-ui/app/entries/utils/mockupSpec";
import { readCamera } from "./helpers/canvas-input";
import { defined } from "./helpers/defined";
import { resizeAll, stubObservers } from "./helpers/fake-observers";
import { overviewPages, VIEWPORT } from "./helpers/mockup-overview";
import { pointer } from "./helpers/mockup-pin-viewer";
import {
  annotation,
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

async function mount(
  query: Record<string, string> = {},
  notes: MockupAnnotation[] = [],
): Promise<void> {
  runtime = stubMockupRuntime({ query, notes });
  stubObservers();
  vi.stubGlobal("matchMedia", (media: string) => ({
    matches: media.includes("reduce"),
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  viewer = await mountViewer({}, { assistant });
  await viewer.publish("state", flowState());
  await viewer.publish("annotations", { annotations: runtime.notes });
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

/** A minimap in the bottom right corner of the viewport, large enough that a centred fit would reach under it. */
const MINIMAP = new DOMRect(700, 400, 500, 400);

/** A Comments panel in the top right corner of the viewport, as large. */
const PANEL = new DOMRect(600, 0, 600, 500);

/** The flow's card in the top left corner, as large as one with long rules. */
const CARD = new DOMRect(0, 0, 500, 300);

/** The tray of comments without a block below it, taller than the card. */
const TRAY = new DOMRect(0, 0, 720, 760);

/** Gives the tray, the flow's card, the minimap and the Comments panel a box on the screen, which jsdom does not lay out. */
function layOutCovers(): void {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
    function (this: Element) {
      const isMinimap =
        this.matches("[data-dms-canvas-cover]") &&
        this.querySelector("[data-dms-canvas-minimap]") !== null;
      if (this.matches("[data-dms-canvas-cover][data-dms-mockup-comments]")) {
        return PANEL;
      }
      if (this.matches("[data-dms-mockup-flow-card]")) return CARD;
      if (this.matches("[data-dms-canvas-cover][data-dms-mockup-pin-tray]")) {
        return TRAY;
      }
      return isMinimap ? MINIMAP : new DOMRect();
    },
  );
}

/** The frames of the canvas `world` that its camera draws under `cover`. */
function under(
  cover: DOMRect,
  world: string,
  frame: string,
): (string | null)[] {
  const { x, y, zoom } = readCamera(find(`[${world}]`)?.style.transform);
  return findAll(`[${frame}]`)
    .filter(({ style }) => {
      const left = x + Number.parseFloat(style.left) * zoom;
      const top = y + Number.parseFloat(style.top) * zoom;
      return (
        left < cover.right &&
        left + Number.parseFloat(style.width) * zoom > cover.left &&
        top < cover.bottom &&
        top + Number.parseFloat(style.height) * zoom > cover.top
      );
    })
    .map((element) => element.getAttribute(frame));
}

const choose = async (label: string) => {
  findAll('[data-dms-mockup-overview-spaces] [role="radio"]')
    .find((radio) => radio.textContent?.trim() === label)
    ?.click();
  await flush();
};

describe("a fit beside what floats over the canvas", () => {
  afterEach(() => {
    viewer.unmount();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("fits the diagram clear of the minimap (fails when a fit takes the canvas under the minimap for room)", async () => {
    layOutCovers();
    await mount();

    expect(find("[data-dms-canvas-minimap]")).not.toBeNull();
    expect(
      under(
        MINIMAP,
        "data-dms-mockup-overview-world",
        "data-dms-mockup-overview-frame",
      ),
    ).toEqual([]);
  });

  it("fits a flow clear of the minimap, as one is chosen and on a fit (fails when a fit takes the canvas under the minimap for room)", async () => {
    layOutCovers();
    await mount();
    await openFlows();
    find('[data-dms-mockup-flow="return"]')?.click();
    await flush();
    const flow = [
      "data-dms-mockup-flows-world",
      "data-dms-mockup-flow-step",
    ] as const;
    expect(steps()).not.toEqual([]);
    expect(under(MINIMAP, ...flow)).toEqual([]);

    find("[data-dms-canvas-fit]")?.click();
    await flush();
    expect(under(MINIMAP, ...flow)).toEqual([]);
  });

  it("fits a flow's step texts clear of its card (fails when a fit measures the frames without the texts above them)", async () => {
    const text = "Nora checks every line of the quote. ".repeat(8);
    const nineLineHead = 9 * 96 + 40;
    const state = flowState();
    const flows = (state.flows ?? []).map((flow) => ({
      ...flow,
      steps: flow.steps.map((entry) => ({ ...entry, text })),
    }));
    layOutCovers();
    await mount();
    await viewer.publish("state", { ...state, flows });
    await openFlows();
    find("[data-dms-canvas-fit]")?.click();
    await flush();

    const camera = readCamera(
      find("[data-dms-mockup-flows-world]")?.style.transform,
    );
    expect(steps()).not.toEqual([]);
    const covered = steps().filter((id) => {
      const { x, y } = rectOf(defined(id));
      return (
        camera.x + x * camera.zoom < CARD.right &&
        camera.y + (y - nineLineHead) * camera.zoom < CARD.bottom
      );
    });
    expect(covered).toEqual([]);
  });

  it("fits a flow clear of the tray of comments without a block (fails when a fit takes the canvas under the tray for room)", async () => {
    layOutCovers();
    await mount({}, [
      annotation({ id: "orphan", page: undefined, path: undefined }),
    ]);
    await openFlows();
    find("[data-dms-canvas-fit]")?.click();
    await flush();

    expect(find("[data-dms-mockup-pin-tray]")).not.toBeNull();
    expect(steps()).not.toEqual([]);
    expect(
      under(TRAY, "data-dms-mockup-flows-world", "data-dms-mockup-flow-step"),
    ).toEqual([]);
  });

  it("fits a flow clear of the Comments panel (fails when a fit takes the canvas under the panel for room)", async () => {
    layOutCovers();
    await mount();
    await openFlows();

    find("[data-dms-mockup-comments-toggle]")?.click();
    await flush();
    find("[data-dms-canvas-fit]")?.click();
    await flush();

    expect(find("[data-dms-mockup-comments]")).not.toBeNull();
    expect(
      under(PANEL, "data-dms-mockup-flows-world", "data-dms-mockup-flow-step"),
    ).toEqual([]);
  });
});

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

/** A comment on the page `page` as a whole, pinned in its state `state`, none for the page's own. */
const noteOn = (
  id: string,
  page: string,
  state?: string,
  status: MockupAnnotation["status"] = "open",
) =>
  annotation({
    id,
    page,
    path: undefined,
    anchor: { page },
    status,
    ...(state !== undefined && { state }),
  });

const pinIn = (holder: string, id: string) =>
  find(`${holder} [data-dms-mockup-pin="${id}"]`);
const onStep = (step: string) => `[data-dms-mockup-flow-pins="${step}"]`;
const onDiagram = (page: string) => `[data-dms-mockup-overview-pins="${page}"]`;

describe("comments on the flows", () => {
  afterEach(() => {
    viewer.unmount();
    vi.unstubAllGlobals();
  });

  it("draws a comment on every step of its page in the state it was pinned in, and a pin dropped on a step comes back on that page in the diagram (fails when a comment shows on a step of another state, or a pin dropped on a step loses its state or its page)", async () => {
    await mount({}, [
      noteOn("in-refused", "p2", "refused"),
      noteOn("on-p2", "p2"),
    ]);
    const state = flowState();
    await viewer.publish("state", {
      ...state,
      flows: [
        flowOf("pay", "Seller", "Sell", [step("p2"), step("p2", "refused")]),
        ...(state.flows ?? []),
      ],
    });
    expect(pinIn(onDiagram("p2"), "in-refused")).not.toBeNull();
    expect(pinIn(onDiagram("p2"), "on-p2")).not.toBeNull();
    await openFlows();

    expect(steps()).toEqual(["s0", "s1"]);
    expect(pinIn(onStep("s0"), "on-p2")).not.toBeNull();
    expect(pinIn(onStep("s0"), "in-refused")).toBeNull();
    expect(pinIn(onStep("s1"), "in-refused")).not.toBeNull();
    expect(pinIn(onStep("s1"), "on-p2")).toBeNull();

    find("[data-dms-mockup-comment]")?.click();
    await flush();
    const { x, y, zoom } = readCamera(
      find("[data-dms-mockup-flows-world]")?.style.transform,
    );
    const box = rectOf("s1");
    find(`${onStep("s1")} [data-dms-mockup-pin-capture]`)?.dispatchEvent(
      pointer("click", x + (box.x + 40) * zoom, y + (box.y + 20) * zoom),
    );
    await flush();
    const field = find('[data-dms-mockup-pin-card="draft"] textarea');
    if (!(field instanceof HTMLTextAreaElement)) {
      throw new TypeError("No pin is being written");
    }
    field.value = "Say why the card was refused";
    field.dispatchEvent(new Event("input"));
    await flush();
    find(
      '[data-dms-mockup-pin-card="draft"] [data-dms-mockup-pin-save]',
    )?.click();
    await flush();

    const dropped = defined(runtime.notes.at(-1));
    expect(dropped).toMatchObject({ page: "p2", state: "refused" });
    await viewer.publish("annotations", { annotations: runtime.notes });
    find(
      '[data-dms-mockup-view] [aria-label="dms.mockup.view_pages"]',
    )?.click();
    await vi.waitFor(() =>
      expect(pinIn(onDiagram("p2"), dropped.id)).not.toBeNull(),
    );
  });

  it("opens the Comments panel from the toolbar with no open comment, on the resolved ones with their page, state and flows, and a click shows the step of one on its flow (fails when the button hides without an open comment, a resolved comment is not listed, or the click leaves the flow shown)", async () => {
    await mount({ mode: "flows", flow: "return" }, [
      noteOn("done", "p2", "refused", "resolved"),
    ]);
    await vi.waitFor(() =>
      expect(find("[data-dms-mockup-flows]")).not.toBeNull(),
    );
    resizeAll(VIEWPORT.width, VIEWPORT.height);
    await flush();

    find("[data-dms-mockup-comments-toggle]")?.click();
    await flush();
    const row = defined(find('[data-dms-mockup-comment-row="done"]'));
    expect(row.textContent).toContain("Page 2");
    expect(
      row.querySelector("[data-dms-mockup-comment-state]")?.textContent,
    ).toContain("dms.mockup.flows.state Card refused");
    expect(
      row.querySelector("[data-dms-mockup-comment-flows]")?.textContent?.trim(),
    ).toBe("Flow sell");

    row.click();
    await flush();
    expect(runtime.route.query.flow).toBe("sell");
    expect(
      find('[data-dms-mockup-flow-step="s1"]')?.hasAttribute("data-picked"),
    ).toBe(true);
  });
});
