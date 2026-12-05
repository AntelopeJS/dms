import { describe, expect, it } from "vitest";
import {
  cardById,
  cardOfAtom,
  cardUsages,
  COMPONENT_CARDS,
  compositionChain,
} from "../layers/dms-ui/app/entries/utils/designComposition";
import type { MockupAtomUsage } from "../layers/dms-ui/app/entries/utils/mockupAtomUsage";

const card = (id: string) => {
  const found = cardById(id);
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

describe("the Components canvas's composition", () => {
  it("names only cards of the canvas as parts (fails when a part id is mistyped and its link is never drawn)", () => {
    const ids = new Set(COMPONENT_CARDS.map((entry) => entry.id));
    const parts = COMPONENT_CARDS.flatMap((entry) => entry.parts);

    expect(parts.filter((part) => !ids.has(part))).toEqual([]);
  });

  it("lights an organism's chain down to the atoms of its molecules (fails when the chain stops at direct parts)", () => {
    const chain = compositionChain("table_view");

    expect([...chain.below].sort()).toEqual(
      [
        "buttons",
        "fields",
        "search_toolbar",
        "statuses",
        "tables",
        "tabs",
      ].sort(),
    );
    expect(chain.above.size).toBe(0);
  });

  it("lights an atom's chain up to every organism that uses it, through its molecules (fails when users are not followed up)", () => {
    const chain = compositionChain("segmented");

    expect([...chain.above].sort()).toEqual(["kpi_row", "period"]);
    expect(chain.below.size).toBe(0);
  });

  it("keeps a sibling's links out of a chain (fails when every link touching a part of the chain lights up)", () => {
    const links = [...compositionChain("table_view").links].map(
      (link) => `${link.part}>${link.whole}`,
    );

    expect(links).toContain("fields>search_toolbar");
    expect(links).toContain("search_toolbar>table_view");
    expect(links).not.toContain("fields>form_field");
    expect(links).not.toContain("buttons>form");
  });
});

describe("what a card counts", () => {
  it("counts an organism once per block that renders it, not once per atom inside (fails when a table view with three row actions counts four)", () => {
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

    expect(cardUsages(card("table_view"), usages)).toHaveLength(1);
    expect(cardUsages(card("buttons"), usages)).toHaveLength(2);
    expect(cardUsages(card("kpi_row"), usages)).toHaveLength(1);
  });

  it("lands an atom picked on a page on the card that draws it (fails when a KPI card or a field lands on no card)", () => {
    expect(cardOfAtom("kpi")).toBe("kpi_card");
    expect(cardOfAtom("input")).toBe("fields");
    expect(cardOfAtom("button")).toBe("buttons");
  });
});
