import { ListBlockTypes } from "@antelopejs/interface-dms/base/block-types";
import { expect } from "chai";
import { z } from "zod";
import {
  type ComponentSample,
  componentSamples,
  DEFAULT_SAMPLE_ID,
  type MockupNode,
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

function typesOf(node: MockupNode): string[] {
  return [node.type ?? "", ...(node.children ?? []).flatMap(typesOf)];
}

const tableTreeSchema = z.object({
  options: z.object({ source: z.object({ fetchUrl: z.string() }) }),
});

const calendarAnswerSchema = z.object({
  events: z.array(z.object({ id: z.string(), start: z.string() })).min(1),
});

describe("[unit] component samples", () => {
  it("shows the Form with its labels beside the fields and above them (fails when a tab named after a layout draws the default one)", () => {
    const variants =
      BUILT_IN.find(({ type }) => type === "Form")?.sample?.variants ?? [];
    expect(
      variants
        .filter(({ options }) => options?.fieldsOrientation === "vertical")
        .map(({ id }) => id),
    ).to.deep.equal(["vertical"]);
    expect(variants.map(({ id }) => id)).to.include("flat");
  });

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

  it("gives every built-in block type a sample (fails, naming the type, on a catalog block whose sample is null)", () => {
    const silent = BUILT_IN.filter(({ sample }) => sample === null).map(
      ({ type }) => type,
    );

    expect(
      silent,
      `block types whose sample is null: ${silent.join(", ")}`,
    ).to.deep.equal([]);
  });

  it("lists the tabs of a type together, the types in the order ListBlockTypes lists them (fails on a sorted answer, or tabs of one type split apart)", () => {
    const order = ListBlockTypes().map(({ type }) => type);
    const types = componentSamples().map(({ type }) => type);
    const runs = types.filter((type, index) => type !== types[index - 1]);

    expect(runs).to.deep.equal([...new Set(types)]);
    expect(runs).to.deep.equal(order.filter((type) => runs.includes(type)));
  });

  it("holds the block in its tree, as the tree itself or inside the parent its tab names (fails on a tree wrapped in a page or in a block the sample does not name)", () => {
    const cards = builtInCards();
    const rootOf = ({ type, id }: ComponentSample) => {
      const sample = BUILT_IN.find((entry) => entry.type === type)?.sample;
      const body =
        id === DEFAULT_SAMPLE_ID
          ? sample
          : sample?.variants?.find((variant) => variant.id === id);
      return body?.parent?.type ?? type;
    };

    expect(cards.length).to.be.greaterThan(20);
    expect(
      cards
        .filter(
          (card) =>
            card.tree.type !== rootOf(card) ||
            !typesOf(card.tree).includes(card.type),
        )
        .map(({ type, id }) => `${type}/${id}`),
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

  it("draws the calendar on the answer of its route: its tree reads a fixture route whose value is an object holding the events, as source.fetchUrl answers (fails on a bare list of events, which the block cannot read, so the card draws its fallback tile)", () => {
    const calendar = cardOf("Calendar");
    const { fetchUrl } = tableTreeSchema.parse(calendar.tree).options.source;
    const holding = Object.keys(calendar.fixtures).filter((route) =>
      fetchUrl.startsWith(route),
    );

    expect(holding).to.have.lengthOf(1);
    expect(
      calendarAnswerSchema.safeParse(calendar.fixtures[holding[0]]).success,
    ).to.equal(true);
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

  it("gives every PeriodSelector the canvas draws an id of its own, as the selectors of one document share their period by id (fails when two tabs' selectors share an id, or one leaves it to the default)", () => {
    const periodIds = (node: MockupNode): unknown[] => [
      ...(node.type === "PeriodSelector" ? [node.options?.id] : []),
      ...(node.children ?? []).flatMap(periodIds),
    ];
    const ids = builtInCards().flatMap(({ tree }) => periodIds(tree));

    expect(ids.length).to.be.greaterThan(1);
    expect(z.array(z.string()).safeParse(ids).success).to.equal(true);
    expect(new Set(ids).size).to.equal(ids.length);
  });
});
