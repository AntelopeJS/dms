import { RegisterBlockType } from "@antelopejs/interface-dms/base/block-types";
import { expect } from "chai";
import { z } from "zod";
import {
  type ComponentSample,
  componentSamples,
  DEFAULT_SAMPLE_ID,
} from "../../../mockup";

function tabsOf(type: string): ComponentSample[] {
  return componentSamples().filter((entry) => entry.type === type);
}

function cardOf(type: string): ComponentSample {
  const card = tabsOf(type)[0];
  if (!card) throw new Error(`no card for ${type}`);
  return card;
}

describe("[unit] component sample tabs", () => {
  before(() => {
    RegisterBlockType({
      type: "SamplesProbeTabs",
      componentName: "samples-probe-tabs",
      meta: { name: "Tabs probe" },
      schema: z.object({
        count: z.number().default(0),
        fetchUrl: z.string().optional(),
      }),
      sample: {
        label: "Plain",
        options: { count: 1, fetchUrl: "fixture:rows" },
        fixtures: { rows: [{ id: "plain" }] },
        variants: [
          {
            id: "big",
            label: "Big",
            options: { count: 2, fetchUrl: "fixture:rows" },
            fixtures: { rows: [{ id: "big" }] },
          },
          { id: "default", label: "Clash", options: { count: 3 } },
          { id: "big", label: "Twice", options: { count: 4 } },
          { id: "not an id", label: "Spaced", options: { count: 5 } },
          { id: "broken", label: "Broken", options: { count: "six" } },
          {
            id: "busy",
            label: "Busy",
            loading: true,
            options: { count: 7, fetchUrl: "fixture:rows" },
            fixtures: { rows: [{ id: "busy" }] },
          },
        ],
      },
    });
    RegisterBlockType({
      type: "SamplesProbePlain",
      componentName: "samples-probe-plain",
      meta: { name: "Plain probe" },
      schema: z.object({ count: z.number().default(0) }),
      sample: { label: "Unused", options: { count: 1 } },
    });
    RegisterBlockType({
      type: "SamplesProbeInside",
      componentName: "samples-probe-inside",
      meta: { name: "Inside probe" },
      schema: z.object({ title: z.string().default("Untitled") }),
      sample: {
        options: { title: "Inner" },
        parent: {
          type: "HStack",
          options: { spacing: "8px" },
          before: [{ type: "Placeholder", options: { label: "Before" } }],
          after: [{ type: "Placeholder", options: { label: "After" } }],
        },
      },
    });
  });

  it("draws its own sample first and then each variant it names, under the id and the label the variant gives (fails on a card that draws the sample alone, or tabs in another order)", () => {
    const tabs = tabsOf("SamplesProbeTabs");

    expect(tabs.map(({ id }) => id)).to.deep.equal([
      DEFAULT_SAMPLE_ID,
      "big",
      "busy",
    ]);
    expect(tabs.map(({ label }) => label)).to.deep.equal([
      "Plain",
      "Big",
      "Busy",
    ]);
  });

  it("leaves out a variant that repeats an id, names the sample or has an id the URL cannot carry, and a variant that does not compile, and keeps the other tabs (fails on a variant that replaces the sample, or one bad variant that empties the card)", () => {
    const ids = tabsOf("SamplesProbeTabs").map(({ id }) => id);

    expect(ids).to.not.include("broken");
    expect(ids).to.not.include("not an id");
    expect(ids.filter((id) => id === "big")).to.have.lengthOf(1);
    expect(ids.filter((id) => id === DEFAULT_SAMPLE_ID)).to.have.lengthOf(1);
    expect(tabsOf("SamplesProbeTabs")[0].tree.options?.count).to.equal(1);
    expect(
      tabsOf("SamplesProbeTabs").find(({ id }) => id === "big")?.tree.options
        ?.count,
    ).to.equal(2);
  });

  it("marks a loading variant and no other tab (fails on a loading flag that is dropped, or set on every tab)", () => {
    expect(
      tabsOf("SamplesProbeTabs").map(({ id, loading }) => [id, loading]),
    ).to.deep.equal([
      [DEFAULT_SAMPLE_ID, undefined],
      ["big", undefined],
      ["busy", true],
    ]);
  });

  it("gives each tab a page of its own, so the fixtures of two tabs stay apart (fails on tabs compiled on one shared page)", () => {
    const tabs = tabsOf("SamplesProbeTabs");
    const routes = tabs.flatMap(({ fixtures }) => Object.keys(fixtures));

    expect(routes).to.have.lengthOf(3);
    expect(new Set(routes).size).to.equal(3);
    expect(Object.values(tabs[1].fixtures)).to.deep.equal([[{ id: "big" }]]);
  });

  it("labels no tab of a type with no variants (fails on a label on a card that has one tab)", () => {
    expect(tabsOf("SamplesProbePlain")).to.have.lengthOf(1);
    expect(cardOf("SamplesProbePlain")).to.not.have.property("label");
    expect(cardOf("SamplesProbePlain").id).to.equal(DEFAULT_SAMPLE_ID);
  });

  it("draws a block inside the parent its sample names, between the nodes before and after (fails on a tree that is the block alone, or a parent that drops its siblings)", () => {
    const { tree } = cardOf("SamplesProbeInside");

    expect(tree.type).to.equal("HStack");
    expect(tree.options?.spacing).to.equal("8px");
    expect(
      tree.children?.map(({ type, options }) => [type, options?.label]),
    ).to.deep.equal([
      ["Placeholder", "Before"],
      ["SamplesProbeInside", undefined],
      ["Placeholder", "After"],
    ]);
  });
});

describe("[unit] component samples of a block type a module registers", () => {
  before(() => {
    RegisterBlockType({
      type: "SamplesProbeBroken",
      componentName: "samples-probe-broken",
      meta: { name: "Broken probe" },
      schema: z.object({ count: z.number() }),
      sample: { options: { count: "three" } },
    });
    RegisterBlockType({
      type: "SamplesProbeGood",
      componentName: "samples-probe-good",
      meta: { name: "Good probe" },
      schema: z.object({ count: z.number() }),
      sample: { options: { count: 3 } },
    });
    RegisterBlockType({
      type: "SamplesProbeBare",
      componentName: "samples-probe-bare",
      meta: { name: "Bare probe" },
      schema: z.object({ title: z.string().default("Untitled") }),
    });
    RegisterBlockType({
      type: "SamplesProbeSilent",
      componentName: "samples-probe-silent",
      meta: { name: "Silent probe" },
      schema: z.object({ title: z.string().default("Untitled") }),
      sample: null,
    });
  });

  it("is left out when its sample breaks its own options, and the others are still drawn (fails on a card that keeps the broken tree, or an answer that throws)", () => {
    const types = componentSamples().map(({ type }) => type);

    expect(types).to.not.include("SamplesProbeBroken");
    expect(types).to.include("SamplesProbeGood");
  });

  it("is drawn with its defaults when it registers no sample (fails on a type with no sample left out)", () => {
    const card = cardOf("SamplesProbeBare");

    expect(card.tree.type).to.equal("SamplesProbeBare");
    expect(card.fixtures).to.deep.equal({});
  });

  it("is absent when its sample is null (fails on a null drawn as no sample)", () => {
    const types = componentSamples().map(({ type }) => type);

    expect(types).to.not.include("SamplesProbeSilent");
  });
});
