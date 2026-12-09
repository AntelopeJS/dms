import { describe, expect, it } from "vitest";
import {
  buildCanvasCards,
  cardsOfModule,
  cardUsages,
} from "../layers/dms-ui/app/entries/utils/designComposition";
import type { MockupAtomUsage } from "../layers/dms-ui/app/entries/utils/mockupAtomUsage";
import {
  COMPONENT_BLOCKS,
  MODULE_COMPONENTS,
} from "./helpers/component-blocks";

const cards = buildCanvasCards(COMPONENT_BLOCKS, MODULE_COMPONENTS);

const card = (id: string) => {
  const found = cards.byId(id);
  if (!found) throw new Error(`no card ${id}`);
  return found;
};

const usage = (patch: Partial<MockupAtomUsage>): MockupAtomUsage => ({
  kind: "mockup",
  atom: "button",
  variant: "neutral-ghost",
  page: "customers",
  pageTitle: "Customers",
  block: "customers-table",
  blockType: "TableView",
  pointer: "/pages/0/tree/0",
  ...patch,
});

describe("the cards of the Components canvas", () => {
  it("draws one card per block type the catalog lists, in the lane of its level (fails when a block type is left out or filed by hand)", () => {
    for (const block of COMPONENT_BLOCKS) {
      expect(card(`block:${block.type}`).lane).toBe(block.meta.level);
    }
    expect(card("block:ChartLine").kind).toBe("block");
  });

  it("files a block type that declares no level with the organisms (fails when an untagged block drops off the canvas)", () => {
    const [kpi] = COMPONENT_BLOCKS;
    const untagged = buildCanvasCards(
      kpi ? [{ ...kpi, meta: { name: "Loose", group: "data" } }] : [],
      [],
    );

    expect(untagged.byId(`block:${kpi?.type}`)?.lane).toBe("organism");
  });

  it("links a made-of atom from its family card, a block type from its card and a module component from its card (fails when a part names a card the canvas has not)", () => {
    expect([...card("block:TableView").parts].sort()).toEqual(
      [
        "badges",
        "buttons",
        "cards",
        "fields",
        "statuses",
        "tables",
        "tabs",
      ].sort(),
    );
    expect(card("block:ResourceForm").parts).toEqual(["block:Form"]);
    expect(card("component:SeatQuotaBanner").parts).toEqual([
      "cards",
      "buttons",
      "block:KpiCard",
    ]);
  });

  it("draws no link for a made-of entry that names nothing on the canvas (fails when an unknown name becomes a dangling arrow)", () => {
    const [kpi] = COMPONENT_BLOCKS;
    const loose = buildCanvasCards(
      kpi
        ? [{ ...kpi, meta: { ...kpi.meta, madeOf: ["card", "Missing"] } }]
        : [],
      [],
    );

    expect(loose.byId(`block:${kpi?.type}`)?.parts).toEqual(["cards"]);
    expect(loose.links).toEqual([{ part: "cards", whole: "block:Spacer" }]);
  });

  it("files a module component in the lane of its level with its module, and one with no level with the organisms, marked untagged (fails when the tag or the module is lost)", () => {
    const tagged = card("component:SeatQuotaBanner");
    const untagged = card("component:MailTemplateEditor");

    expect(tagged).toMatchObject({
      lane: "molecule",
      module: { id: "saas", title: "SaaS" },
    });
    expect(tagged.isUntagged).toBeUndefined();
    expect(untagged).toMatchObject({ lane: "organism", isUntagged: true });
    expect(cards.modules.map((entry) => entry.id)).toEqual(["saas", "mailing"]);
  });
});

describe("a card's chain", () => {
  it("goes down an organism's parts to the atoms of its blocks (fails when the chain stops at direct parts)", () => {
    const chain = cards.chain("block:ChartCard");

    expect([...chain.below].sort()).toEqual(["block:ChartLine", "cards"]);
    expect(chain.above.size).toBe(0);
  });

  it("goes up from an atom to every card that uses it, through its molecules (fails when users are not followed up)", () => {
    expect([...cards.chain("segmented").above].sort()).toEqual([
      "block:PageToolbar",
      "block:PeriodSelector",
    ]);
  });

  it("keeps a sibling's links out of a chain (fails when every link touching a part of the chain lights up)", () => {
    const links = [...cards.chain("block:PageToolbar").links].map(
      (link) => `${link.part}>${link.whole}`,
    );

    expect(links).toContain("segmented>block:PeriodSelector");
    expect(links).toContain("block:PeriodSelector>block:PageToolbar");
    expect(links).not.toContain("buttons>block:Form");
  });
});

describe("the module filter", () => {
  it("shows a module's own cards and what they are made of, all the way down (fails when the filter hides the parts its arrows point from)", () => {
    expect([...(cardsOfModule(cards, "saas") ?? [])].sort()).toEqual(
      ["block:KpiCard", "buttons", "cards", "component:SeatQuotaBanner"].sort(),
    );
    expect(cardsOfModule(cards, undefined)).toBeUndefined();
  });
});

describe("what a card counts", () => {
  it("counts a block card once per block that renders it, not once per atom inside (fails when a table view with three row actions counts four)", () => {
    const usages = [
      usage({ atom: "table", variant: "default" }),
      usage({ atom: "input", variant: "search" }),
      usage({}),
      usage({}),
      usage({
        blockType: "KpiCard",
        atom: "kpi",
        variant: "default",
        block: "revenue",
        pointer: "/pages/0/tree/1",
      }),
    ];

    expect(cardUsages(card("block:TableView"), usages)).toHaveLength(1);
    expect(cardUsages(card("buttons"), usages)).toHaveLength(2);
    expect(cardUsages(card("block:KpiCard"), usages)).toHaveLength(1);
  });

  it("lands an atom picked on a page on the card that draws it (fails when a KPI or a field lands on no card)", () => {
    expect(cards.cardOfAtom("kpi")).toBe("block:KpiCard");
    expect(cards.cardOfAtom("input")).toBe("fields");
    expect(cards.cardOfAtom("button")).toBe("buttons");
  });
});
