import { describe, expect, it } from "vitest";
import {
  componentsGraph,
  type ComponentsGraph,
} from "../layers/dms-ui/app/entries/utils/componentsGraph";
import {
  focusCenter,
  focusColumnFrame,
  focusFit,
  focusFrame,
  focusFrameSpans,
  FOCUS_CENTER_FRAME,
  focusKey,
  focusLinkPath,
  focusLinks,
  focusOn,
  focusSides,
  visit,
  type FocusPlace,
} from "../layers/dms-ui/app/entries/utils/componentsFocus";
import type {
  AtomUsage,
  CompositionPlace,
} from "../layers/dms-ui/app/entries/utils/mockupAtomUsage";
import type { ProjectComposition } from "../layers/dms-ui/app/entries/utils/projectCompositions";
import { buildCanvasCards } from "../layers/dms-ui/app/entries/utils/designComposition";
import { CANVAS_BLOCKS } from "./helpers/component-blocks";

const composition = (
  name: string,
  atoms: string[],
  usedIn: ProjectComposition["usedIn"] = [],
): ProjectComposition => ({ name, props: {}, atoms, usedIn, tree: {} });

const COMPOSITIONS = [
  composition(
    "loyalty-banner",
    ["DmsCardPanel", "DmsSectionHeader"],
    [
      { mockup: "shop", places: 2 },
      { mockup: "crm", places: 3 },
    ],
  ),
  composition("tier-pill", ["DmsCardPanel", "DmsStatusPill"]),
];

const PLACES = new Map<string, CompositionPlace[]>([
  [
    "loyalty-banner",
    [
      {
        page: "customers",
        pageTitle: "Customers",
        pointer: "/0",
        builtBy: "LoyaltyBanner",
      },
      { page: "orders", pageTitle: "Orders", pointer: "/1" },
    ],
  ],
]);

const USAGES: AtomUsage[] = [
  {
    kind: "mockup",
    atom: "button",
    variant: "primary",
    page: "orders",
    pageTitle: "Orders",
    block: "b1",
    blockType: "TableView",
    pointer: "/0",
  },
];

const graph: ComponentsGraph = componentsGraph({
  cards: buildCanvasCards(CANVAS_BLOCKS, []),
  compositions: COMPOSITIONS,
  placesOf: (name) => PLACES.get(name) ?? [],
  usages: USAGES,
  openMockup: "shop",
});

const ids = (nodes: readonly { id: string }[]) => nodes.map((node) => node.id);

describe("the Components graph", () => {
  it("puts an organism's molecules before its atoms", () => {
    expect(ids(graph.parts("block:TableView"))).toEqual([
      "block:SearchToolbar",
      "tabs",
      "tables",
      "statuses",
      "buttons",
    ]);
  });

  it("makes a composition of the registry's cards and of the atoms no card draws", () => {
    expect(ids(graph.parts("composition:loyalty-banner"))).toEqual([
      "cards",
      "registry:DmsSectionHeader",
    ]);
    expect(graph.node("registry:DmsSectionHeader")?.kind).toBe("registry-atom");
  });

  it("lists a composition's users: pages of the open mockup, the custom components that build it, then the other mockups", () => {
    expect(ids(graph.users("composition:loyalty-banner"))).toEqual([
      "page:customers",
      "page:orders",
      "builder:LoyaltyBanner",
      "mockup:crm",
    ]);
    expect(graph.node("page:customers")?.label).toBe("Customers");
  });

  it("lists a card's users: molecules, organisms, then compositions and the pages that render it", () => {
    expect(ids(graph.users("cards"))).toEqual([
      "block:KpiCard",
      "block:Form",
      "block:ChartCard",
      "composition:loyalty-banner",
      "composition:tier-pill",
    ]);
    expect(ids(graph.users("block:TableView"))).toEqual(["page:orders"]);
  });

  it("knows no node the registry and the compositions do not make", () => {
    expect(graph.node("composition:nowhere")).toBeUndefined();
    expect(graph.parts("composition:nowhere")).toEqual([]);
  });
});

describe("the Focus sides", () => {
  it("shows the parts and the users of a node, each node once (fails when the walk repeats a node met on a nearer step)", () => {
    const sides = focusSides(graph, "block:SearchToolbar");
    expect(sides.parts.map(ids)).toEqual([["fields", "buttons"]]);
    expect(sides.users.map(ids)).toEqual([
      ["block:TableView"],
      ["page:orders"],
    ]);
  });

  it("goes as far as the links go (fails when the walk stops after a fixed number of steps)", () => {
    const sides = focusSides(graph, "statuses");
    expect(sides.users.map(ids)).toEqual([
      ["block:RecordCard", "block:TableView", "composition:tier-pill"],
      ["page:orders"],
    ]);
  });

  it("goes as far as the links go on the parts side too (fails when only the users side is walked in full)", () => {
    const sides = focusSides(graph, "page:orders");
    expect(sides.parts.map(ids)).toEqual([
      ["block:TableView", "composition:loyalty-banner"],
      [
        "block:SearchToolbar",
        "tabs",
        "tables",
        "statuses",
        "buttons",
        "cards",
        "registry:DmsSectionHeader",
      ],
      ["fields"],
    ]);
  });
});

const keyed = (
  place: FocusPlace,
  key: string,
  altKey = false,
): FocusPlace | undefined => focusKey(graph, place, { key, altKey });

describe("the Focus keys", () => {
  it("follows a link with Left and Right, and coming back the way it went is a step back, not a new one", () => {
    const right = keyed(focusOn("block:SearchToolbar"), "ArrowRight");
    expect(right && focusCenter(right)).toBe("block:TableView");
    const left = right && keyed(right, "ArrowLeft");
    expect(left && focusCenter(left)).toBe("block:SearchToolbar");
    expect(left?.trail.map((step) => step.id)).toEqual([
      "block:SearchToolbar",
      "block:TableView",
    ]);
    expect(left?.at).toBe(0);
  });

  it("goes through the siblings of the column it came from with Up and Down, on one step of the path", () => {
    const left = keyed(focusOn("block:TableView"), "ArrowLeft");
    expect(left && focusCenter(left)).toBe("block:SearchToolbar");
    const down = left && keyed(left, "ArrowDown");
    expect(down && focusCenter(down)).toBe("tabs");
    const up = down && keyed(down, "ArrowUp");
    const wrapped = up && keyed(up, "ArrowUp");
    expect(wrapped && focusCenter(wrapped)).toBe("buttons");
    expect(wrapped?.trail.map((step) => step.id)).toEqual([
      "block:TableView",
      "buttons",
    ]);
  });

  it("has no sibling to go to on the node Focus opened on", () => {
    expect(keyed(focusOn("block:TableView"), "ArrowDown")).toBeUndefined();
  });

  it("walks the history with Alt and the arrows, siblings kept", () => {
    const path = visit(
      visit(focusOn("cards"), "block:KpiCard", ["block:KpiCard", "block:Form"]),
      "block:KpiRow",
    );
    const back = keyed(path, "ArrowLeft", true);
    expect(back && focusCenter(back)).toBe("block:KpiCard");
    const sibling = back && keyed(back, "ArrowDown");
    expect(sibling && focusCenter(sibling)).toBe("block:Form");
    const forward = back && keyed(back, "ArrowRight", true);
    expect(forward && focusCenter(forward)).toBe("block:KpiRow");
    expect(keyed(path, "ArrowRight", true)).toBeUndefined();
  });

  it("cuts the forward history when a new link is followed", () => {
    const path = visit(
      visit(focusOn("cards"), "block:KpiCard"),
      "block:KpiRow",
    );
    const back = keyed(path, "ArrowLeft", true);
    const other = back && visit(back, "block:KpiRow");
    expect(other?.trail.map((step) => step.id)).toEqual([
      "cards",
      "block:KpiCard",
      "block:KpiRow",
    ]);
  });

  it("stays put on a side with no link", () => {
    expect(keyed(focusOn("buttons"), "ArrowLeft")).toBeUndefined();
    expect(keyed(focusOn("page:orders"), "ArrowRight")).toBeUndefined();
  });
});

describe("the Focus frame", () => {
  const VIEW = { width: 1000, height: 800 };
  const PADDING = 48;
  const node = { x: 1000, y: 200, width: 544, height: 300 };

  it("frames the node and its nearest columns at 100% when they fit", () => {
    const span = { x: 700, y: 100, width: 880, height: 500 };
    expect(focusFrame(node, [span], VIEW, PADDING)).toEqual({
      zoom: 1,
      x: 1140,
      y: 350,
    });
  });

  it("zooms out to frame them when they fit at a readable zoom (fails when a wide card hides its columns)", () => {
    const span = { x: 600, y: 100, width: 1360, height: 500 };
    const frame = focusFrame(node, [span], VIEW, PADDING);
    expect(frame.zoom).toBeCloseTo(904 / 1360, 5);
    expect({ x: frame.x, y: frame.y }).toEqual({ x: 1280, y: 350 });
  });

  it("keeps the node at natural size in the middle when its columns would need less than half size (fails when a tall column shrinks the node to unreadable)", () => {
    const span = { x: 600, y: 0, width: 1360, height: 2600 };
    expect(focusFrame(node, [span], VIEW, PADDING)).toEqual({
      zoom: 1,
      x: 1272,
      y: 350,
    });
  });

  it("frames the node with its parts when both sides need less than half size but the parts fit (fails when centring pushes the parts off screen)", () => {
    const both = { x: 0, y: 100, width: 2200, height: 500 };
    const parts = { x: 400, y: 100, width: 1144, height: 500 };
    const frame = focusFrame(node, [both, parts], VIEW, PADDING);
    expect(frame.zoom).toBeCloseTo(904 / 1144, 5);
    expect({ x: frame.x, y: frame.y }).toEqual({ x: 972, y: 350 });
  });

  it("tries every shown column first, then the nearest ones, then the node with its parts (fails when only the nearest columns are framed while all fit)", () => {
    const column = (at: number, x: number) => ({
      at,
      rect: { x, y: 0, width: 100, height: 200 },
    });
    const spans = focusFrameSpans([
      column(-2, 0),
      column(-1, 200),
      column(0, 400),
      column(1, 600),
      column(2, 800),
    ]);
    expect(spans.map((span) => [span.x, span.width])).toEqual([
      [0, 900],
      [200, 500],
      [200, 300],
    ]);
    const all = spans[0];
    if (!all) throw new Error("no span");
    expect(focusFrame(all, spans, VIEW, PADDING)).toEqual({
      zoom: 1,
      x: 450,
      y: 100,
    });
  });

  it("keeps the top of a node taller than the view in sight", () => {
    const tall = { x: 0, y: 100, width: 600, height: 3000 };
    expect(focusFrame(tall, [tall], VIEW, PADDING)).toEqual({
      zoom: 1,
      x: 300,
      y: 500,
    });
  });
});

describe("the Focus fit", () => {
  const PADDING = 48;
  const node = { x: 1000, y: 200, width: 544, height: 300 };
  const parts = { x: 700, y: 100, width: 224, height: 500 };
  const middle = { x: 1000, y: 100, width: 544, height: 500 };
  const users = { x: 1700, y: 100, width: 224, height: 500 };
  const frames = [
    { id: FOCUS_CENTER_FRAME, rect: node },
    { id: focusColumnFrame(-1), rect: parts },
    { id: focusColumnFrame(0), rect: middle },
    { id: focusColumnFrame(1), rect: users },
  ];

  it("puts what Focus frames in the middle of a room at the frame's zoom (fails when the camera keeps the frame's point at the room's corner, or ignores the room's offset)", () => {
    const room = { x: 10, y: 20, width: 1400, height: 800 };
    const fit = focusFit(frames, room, PADDING);
    const frame = focusFrame(
      node,
      focusFrameSpans([
        { at: -1, rect: parts },
        { at: 0, rect: middle },
        { at: 1, rect: users },
      ]),
      room,
      PADDING,
    );

    expect(fit).toEqual({
      zoom: frame.zoom,
      x: 10 + 700 - frame.x * frame.zoom,
      y: 20 + 400 - frame.y * frame.zoom,
    });
    expect(fit?.zoom).toBe(1);
  });

  it("zooms out to the room's size and never in past 100% (fails when a large room magnifies the content)", () => {
    const small = focusFit(frames, { width: 900, height: 800 }, PADDING);
    const large = focusFit(frames, { width: 4000, height: 3000 }, PADDING);

    expect(small?.zoom).toBeCloseTo((900 - PADDING * 2) / 1224, 5);
    expect(large?.zoom).toBe(1);
  });

  it("is none until the node in focus is measured (fails when it frames a camera out of columns alone)", () => {
    const room = { width: 1400, height: 800 };

    expect(focusFit([], room, PADDING)).toBeUndefined();
    expect(focusFit(frames.slice(1), room, PADDING)).toBeUndefined();
  });
});

describe("the Focus links", () => {
  const shown = (center: string) => {
    const sides = focusSides(graph, center);
    const node = graph.node(center);
    return [
      ...sides.parts.map((nodes, index) => ({ at: -(index + 1), nodes })),
      { at: 0, nodes: node ? [node] : [] },
      ...sides.users.map((nodes, index) => ({ at: index + 1, nodes })),
    ];
  };
  const named = (center: string) =>
    focusLinks(graph, shown(center)).map(
      ({ part, whole }) => `${part.id}@${part.at}>${whole.id}@${whole.at}`,
    );

  it("links every part to its whole among the shown nodes, two of one column included (fails when only neighbouring columns are linked)", () => {
    const links = named("block:TableView");
    expect(links).toContain("buttons@-1>block:SearchToolbar@-1");
    expect(links).toContain("fields@-2>block:SearchToolbar@-1");
    expect(links).toContain("block:SearchToolbar@-1>block:TableView@0");
    expect(links).toContain("block:TableView@0>page:orders@1");
  });

  it("draws no link across the node in focus, from a part to a user", () => {
    expect(named("block:SearchToolbar")).not.toContain(
      "buttons@-1>block:TableView@1",
    );
  });

  it("routes a link inside one column as a curve on the column's outer side", () => {
    const upper = { x: 100, y: 0, width: 200, height: 40 };
    const lower = { x: 100, y: 100, width: 200, height: 40 };
    expect(focusLinkPath(upper, lower, -1)).toBe(
      "M 100 20 C 60 20, 60 120, 100 120",
    );
    expect(focusLinkPath(upper, lower, 1)).toBe(
      "M 300 20 C 340 20, 340 120, 300 120",
    );
  });
});
