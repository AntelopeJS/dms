import { GetMetadata } from "@antelopejs/interface-core";
import { RunWithModuleContext } from "@antelopejs/interface-core/modules";
import { CustomComponent } from "@antelopejs/interface-dms/base/custom";
import type { Component } from "@antelopejs/interface-dms/component";
import {
  internal as pageInternal,
  PageController,
  PageMetadata,
  RegisterModule,
} from "@antelopejs/interface-dms/page";
import { moduleRootCategories } from "@antelopejs/interface-dms/page/internal/registry";
import { expect } from "chai";
import { z } from "zod";
import { captureWarnings } from "../../helpers/logging";
import { MOCKUP_API, serveMockupRoutes } from "../../helpers/mockup-routes";

const SPEC = JSON.stringify({ version: 1, pages: [] });
const MODULE = "mcsamples-fleet";
const OWNER = "mcsamples-fleet-module";

const METER = CustomComponent("McsSeatMeter")
  .options({ tone: "info", seats: 0, limit: 5 })
  .meta({
    name: "Seat meter",
    level: "molecule",
    madeOf: ["badge"],
    sample: { options: { seats: 8, limit: 10 } },
  });
const CARD = CustomComponent("Card").meta({
  name: "Module card",
  level: "atom",
  sample: { options: { title: "from the module" } },
});
const SINCE = new Date("2026-01-31T00:00:00Z");
const DATED = CustomComponent("McsDatedMeter")
  .options({ tone: "info", icon: undefined, since: SINCE, limit: 5 })
  .meta({
    name: "Dated meter",
    level: "atom",
    sample: { options: { seats: 8 } },
  });
const BROKEN = CustomComponent("McsBrokenMeter").meta({
  name: "Broken meter",
  level: "atom",
  sample: { options: { rows: "fixture:nowhere" } },
});

const nodeSchema = z
  .object({
    type: z.string().optional(),
    componentName: z.string().optional(),
    options: z.record(z.string(), z.unknown()).optional(),
  })
  .passthrough();
const entrySchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("block"),
    type: z.string(),
    id: z.string(),
    tree: nodeSchema,
    fixtures: z.record(z.string(), z.unknown()),
  }),
  z.object({
    kind: z.literal("component"),
    component: z.string(),
    id: z.string(),
    tree: nodeSchema,
    fixtures: z.record(z.string(), z.unknown()),
  }),
]);
const answerSchema = z.object({ samples: z.array(entrySchema) });

async function registerFleet(): Promise<Array<() => void>> {
  const undo: Array<() => void> = [];
  await RunWithModuleContext({ module: OWNER }, async () => {
    const info = {
      id: MODULE,
      title: "Fleet",
      description: "Vehicles and routes.",
      icon: "i-ph-truck",
    };
    const root = RegisterModule(info);
    undo.push(() => {
      pageInternal.RegisterModule.unregister(info);
      pageInternal.RegisterCategory.unregister(root);
      moduleRootCategories.delete(MODULE);
    });
    const page = PageController(`${MODULE}-page`, {
      displayName: info.title,
      module: MODULE,
    });
    const metadata = GetMetadata(page, PageMetadata);
    const components = {
      meter: METER,
      card: CARD,
      dated: DATED,
      broken: BROKEN,
    } satisfies Record<string, Component>;
    for (const [key, component] of Object.entries(components)) {
      metadata.SetComponent(key, component);
    }
    await metadata.Register();
    undo.push(() => metadata.Dispose());
  });
  return undo;
}

describe("[unit] the samples of the custom components a mockup draws", () => {
  const served = serveMockupRoutes(SPEC);
  let undo: Array<() => void> = [];
  let warnings: ReturnType<typeof captureWarnings>;

  before(async () => {
    warnings = captureWarnings();
    undo = await registerFleet();
  });

  after(() => {
    warnings.restore();
    for (const restore of undo.reverse()) restore();
  });

  async function answer() {
    const { owner } = served();
    return answerSchema.parse(
      (await owner.get(`${MOCKUP_API}/schema/samples`)).data,
    ).samples;
  }

  it("answers the tab of a reusable component beside those of the block types, under the kind component, its tree naming it by componentName (fails on an answer of block types only, or a tree that names the component as a block type)", async () => {
    const samples = await answer();
    const meter = samples.find(
      (entry) =>
        entry.kind === "component" && entry.component === "McsSeatMeter",
    );

    expect(meter?.id).to.equal("default");
    expect(meter?.tree.componentName).to.equal("McsSeatMeter");
    expect(meter?.tree.type).to.equal(undefined);
    expect(meter?.fixtures).to.deep.equal({});
    expect(samples.some((entry) => entry.kind === "block")).to.equal(true);
  });

  it("draws the sample's options over the component's own (fails on a sample that replaces the options the component declares, or one the answer drops)", async () => {
    const meter = (await answer()).find(
      (entry) =>
        entry.kind === "component" && entry.component === "McsSeatMeter",
    );

    expect(meter?.tree.options).to.deep.equal({
      tone: "info",
      seats: 8,
      limit: 10,
    });
  });

  it("draws every option that is JSON when one is not, and each other one as JSON writes it (fails when an undefined or a date drops all the declared options)", async () => {
    const dated = (await answer()).find(
      (entry) =>
        entry.kind === "component" && entry.component === "McsDatedMeter",
    );

    expect(dated?.tree.options).to.deep.equal({
      tone: "info",
      since: SINCE.toISOString(),
      limit: 5,
      seats: 8,
    });
  });

  it("keeps a component named like a block type apart from that block, each under its kind (fails when entries are told apart by the bare name, so one hides the other, or the component's tree names the block)", async () => {
    const samples = await answer();
    const named = samples.filter(
      (entry) =>
        (entry.kind === "block" ? entry.type : entry.component) === "Card",
    );

    expect([...new Set(named.map(({ kind }) => kind))].sort()).to.deep.equal([
      "block",
      "component",
    ]);
    expect(named.filter(({ kind }) => kind === "component")).to.have.length(1);
    const component = named.find((entry) => entry.kind === "component");
    const block = named.find((entry) => entry.kind === "block");
    expect(component?.tree).to.deep.include({
      componentName: "Card",
      options: { title: "from the module" },
    });
    expect(component?.tree.type).to.equal(undefined);
    expect(block?.tree.type).to.equal("Card");
  });

  it("leaves out a component whose sample does not compile and says so once, the others still answered (fails on an answer that fails with it, one that keeps it, or a warning at every read)", async () => {
    const first = await answer();
    const second = await answer();
    const told = warnings.messages.filter((message) =>
      message.includes("McsBrokenMeter"),
    );

    for (const samples of [first, second]) {
      expect(
        samples.some(
          (entry) =>
            entry.kind === "component" && entry.component === "McsBrokenMeter",
        ),
      ).to.equal(false);
      expect(
        samples.some(
          (entry) =>
            entry.kind === "component" && entry.component === "McsSeatMeter",
        ),
      ).to.equal(true);
    }
    expect(told).to.have.length(1);
  });
});
