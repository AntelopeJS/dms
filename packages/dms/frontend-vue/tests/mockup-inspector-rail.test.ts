import { describe, expect, it } from "vitest";
import {
  blockSelectionName,
  INSPECTOR_RAIL_NAME_LIMIT,
  inspectorRailText,
  variantSelectionName,
} from "../layers/dms-ui/app/entries/utils/mockupInspectorRail";
import type { MockupBlockType } from "../layers/dms-ui/app/entries/utils/mockupCatalog";
import type { MockupSpecNode } from "../layers/dms-ui/app/entries/utils/mockupSpec";

const PHRASES = {
  bare: "Inspector",
  named: (name: string) => `Inspector: ${name}`,
};

const rail = (name: string | undefined, locale = "en") =>
  inspectorRailText(name, PHRASES, locale);

describe("the text of an inspector's rail", () => {
  it("says the inspector alone, in capitals, with no name or a blank one (fails when a blank name leaves `INSPECTOR: ` on the rail)", () => {
    expect(rail(undefined)).toBe("INSPECTOR");
    expect(rail("")).toBe("INSPECTOR");
    expect(rail("   ")).toBe("INSPECTOR");
  });

  it("names the selection after the inspector, in capitals (fails when the name keeps its case)", () => {
    expect(rail("Hero banner")).toBe("INSPECTOR: HERO BANNER");
    expect(rail("  Hero banner ")).toBe("INSPECTOR: HERO BANNER");
  });

  it("keeps a name of exactly the limit whole and cuts a longer one with an ellipsis at the limit (fails when the limit is off by one, or a long name is not cut)", () => {
    const exact = "a".repeat(INSPECTOR_RAIL_NAME_LIMIT);
    expect(rail(exact)).toBe(`INSPECTOR: ${exact.toUpperCase()}`);
    expect(rail(`${exact}b`)).toBe(`INSPECTOR: ${exact.toUpperCase()}…`);
  });

  it("cuts by characters, not UTF-16 units, and leaves no space before the ellipsis (fails when an emoji is split in two, or the cut ends on a space)", () => {
    const emoji = "🙂".repeat(INSPECTOR_RAIL_NAME_LIMIT + 1);
    expect(rail(emoji)).toBe(
      `INSPECTOR: ${"🙂".repeat(INSPECTOR_RAIL_NAME_LIMIT)}…`,
    );
    const spaced = `${"a".repeat(INSPECTOR_RAIL_NAME_LIMIT - 1)} bcd`;
    expect(rail(spaced)).toBe(
      `INSPECTOR: ${"A".repeat(INSPECTOR_RAIL_NAME_LIMIT - 1)}…`,
    );
  });

  it("capitalises with the editor's language (fails when the capitals ignore the locale)", () => {
    expect(inspectorRailText("iç", PHRASES, "tr")).toBe("INSPECTOR: İÇ");
    expect(inspectorRailText("iç", PHRASES, "en")).toBe("INSPECTOR: IÇ");
  });

  it("says the phrases of the language it is given (fails when the rail's words are fixed to English)", () => {
    expect(
      inspectorRailText(
        "Bouton",
        { bare: "Inspecteur", named: (name) => `Inspecteur : ${name}` },
        "fr",
      ),
    ).toBe("INSPECTEUR : BOUTON");
  });
});

describe("what the rails call a selection", () => {
  const kpiCard: MockupBlockType = {
    type: "KpiCard",
    componentName: "KpiCard",
    meta: { name: "KPI card" },
    config: {},
    defaults: {},
  };
  const catalog = new Map<string, MockupBlockType>([["KpiCard", kpiCard]]);
  const node = (options: MockupSpecNode["options"], type = "KpiCard") => ({
    type,
    options,
  });

  it("calls a block by its own title, else by its type's name (fails when the type's name hides a title, or a block with no title has no name)", () => {
    expect(
      blockSelectionName(node({ title: " Revenue " }), catalog, "Sketch"),
    ).toBe("Revenue");
    expect(blockSelectionName(node({}), catalog, "Sketch")).toBe("KPI card");
    expect(blockSelectionName(node({ title: "  " }), catalog, "Sketch")).toBe(
      "KPI card",
    );
    expect(blockSelectionName(node({ title: 4 }), catalog, "Sketch")).toBe(
      "KPI card",
    );
    expect(
      blockSelectionName(node(undefined, "Unlisted"), catalog, "Sketch"),
    ).toBe("Unlisted");
  });

  it("calls a sketch by the editor's word for it when it has no title (fails when a sketch is named by its raw type)", () => {
    expect(blockSelectionName(node({}, "sketch"), catalog, "Sketch")).toBe(
      "Sketch",
    );
    expect(
      blockSelectionName(node({ title: "Hero" }, "sketch"), catalog, "Sketch"),
    ).toBe("Hero");
  });

  it("calls an atom variant by the atom's name, a dot and the variant's (fails when the variant's name is dropped)", () => {
    expect(variantSelectionName("Button", "Primary")).toBe("Button · Primary");
  });
});
