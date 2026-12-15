import {
  ListBlockTypes,
  RegisterBlockType,
} from "@antelopejs/interface-dms/base/block-types";
import { expect } from "chai";
import { z } from "zod";
import {
  type ComponentSample,
  componentSamples,
  DEFAULT_SAMPLE_ID,
} from "../../../mockup";

/** The block types registered when this file loads: the ones the interface ships, before a test registers its own. */
const BUILT_IN = ListBlockTypes();

/** What a fixture route of the Components tab looks like, as the viewer's preview answers only these. */
const FIXTURE_ROUTE = /^\/api\/mockup\/[^/]+\/(?:[^/]+\/)*fixtures\/[^/]+$/;

/** A fixture route a tree names, without the suffix a table adds for its rows. */
const NAMED_ROUTE =
  /\/api\/mockup\/component-samples\/pages\/[a-z0-9-]+\/fixtures\/[A-Za-z0-9_-]+/g;

function builtInCards(): ComponentSample[] {
  const builtIn = new Set(BUILT_IN.map(({ type }) => type));
  return componentSamples().filter(({ type }) => builtIn.has(type));
}

function cardOf(type: string): ComponentSample {
  const card = componentSamples().find((entry) => entry.type === type);
  if (!card) throw new Error(`no card for ${type}`);
  return card;
}

const tableTreeSchema = z.object({
  options: z.object({ source: z.object({ fetchUrl: z.string() }) }),
});

describe("[unit] component samples", () => {
  it("draws a tab for the sample of every built-in block type whose sample is not null and for each of its variants (fails, naming the tab, when a base sample or a variant does not compile)", () => {
    const expected = BUILT_IN.filter(({ sample }) => sample !== null).flatMap(
      ({ type, sample }) =>
        [
          DEFAULT_SAMPLE_ID,
          ...(sample?.variants ?? []).map(({ id }) => id),
        ].map((id) => `${type}/${id}`),
    );
    const drawn = new Set(
      builtInCards().map(({ type, id }) => `${type}/${id}`),
    );

    expect(expected.length).to.be.greaterThan(20);
    expect(expected.filter((tab) => !drawn.has(tab))).to.deep.equal([]);
  });

  it("answers no card for a block type whose sample is null (fails on one that draws it with its defaults)", () => {
    const silent = BUILT_IN.filter(({ sample }) => sample === null).map(
      ({ type }) => type,
    );
    const drawn = new Set(componentSamples().map(({ type }) => type));

    expect(silent).to.include("Grid");
    expect(silent.filter((type) => drawn.has(type))).to.deep.equal([]);
  });

  it("lists the cards in the order ListBlockTypes lists the types (fails on a sorted answer)", () => {
    const order = ListBlockTypes().map(({ type }) => type);
    const drawn = componentSamples().map(({ type }) => type);

    expect(drawn).to.deep.equal(order.filter((type) => drawn.includes(type)));
  });

  it("holds the block itself as the tree, under the type the card names (fails on a tree wrapped in a page or another block)", () => {
    const cards = builtInCards();

    expect(cards.length).to.be.greaterThan(20);
    expect(
      cards.filter(({ type, tree }) => tree.type !== type).map((c) => c.type),
    ).to.deep.equal([]);
  });

  it("draws the table on its rows: its tree reads a fixture route the card's fixtures hold, whose value is the sample's rows (fails on a card with no fixtures, or fixtures keyed by their bare key)", () => {
    const table = cardOf("TableView");
    const { fetchUrl } = tableTreeSchema.parse(table.tree).options.source;
    const holding = Object.keys(table.fixtures).filter((route) =>
      fetchUrl.startsWith(route),
    );
    const sample = BUILT_IN.find(({ type }) => type === "TableView")?.sample;

    expect(holding).to.have.lengthOf(1);
    expect(table.fixtures[holding[0]]).to.deep.equal(sample?.fixtures?.rows);
  });

  it("keys every fixture of every card by a fixture route the preview answers (fails on a key that is not a route)", () => {
    const routes = componentSamples().flatMap(({ fixtures }) =>
      Object.keys(fixtures),
    );

    expect(routes.length).to.be.greaterThan(0);
    expect(routes.filter((route) => !FIXTURE_ROUTE.test(route))).to.deep.equal(
      [],
    );
  });

  it("holds every fixture a card's tree names (fails on a card that drops the fixtures of a block it nests)", () => {
    const missing = componentSamples().flatMap(({ type, tree, fixtures }) =>
      (JSON.stringify(tree).match(NAMED_ROUTE) ?? [])
        .filter((route) => !Object.hasOwn(fixtures, route))
        .map((route) => `${type}: ${route}`),
    );

    expect(missing).to.deep.equal([]);
  });

  it("gives no two cards the same fixture route (fails on cards compiled on one shared page)", () => {
    const routes = componentSamples().flatMap(({ fixtures }) =>
      Object.keys(fixtures),
    );

    expect(new Set(routes).size).to.equal(routes.length);
  });

  describe("a block type a module registers", () => {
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
});
