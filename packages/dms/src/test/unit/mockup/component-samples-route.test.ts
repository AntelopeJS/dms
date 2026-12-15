import { expect } from "chai";
import { z } from "zod";
import { MOCKUP_API, serveMockupRoutes } from "../../helpers/mockup-routes";

const SPEC = JSON.stringify({ version: 1, pages: [] });

const samplesSchema = z.object({
  samples: z.array(
    z.object({
      type: z.string(),
      id: z.string(),
      label: z.string().optional(),
      loading: z.literal(true).optional(),
      tree: z.object({ type: z.string() }).passthrough(),
      fixtures: z.record(z.string(), z.unknown()),
    }),
  ),
});

describe("[unit] mockup component samples route", () => {
  const served = serveMockupRoutes(SPEC);

  it("lists the compiled card of each block type that draws on a sample, with the fixtures it reads (fails on a route that answers the catalog, or no cards)", async () => {
    const { owner } = served();

    const { samples } = samplesSchema.parse(
      (await owner.get(`${MOCKUP_API}/schema/samples`)).data,
    );
    const table = samples.find((card) => card.type === "TableView");

    expect(table?.id).to.equal("default");
    expect(table?.tree.type).to.equal("TableView");
    expect(Object.keys(table?.fixtures ?? {})).to.deep.equal([
      `${MOCKUP_API}/component-samples/pages/table-view/fixtures/rows`,
    ]);
  });

  it("lists one entry per tab of a card, a type's own sample first under its label, then each variant, a tab with no loading mark unless it sets one (fails on a route that answers one entry per type, drops a tab's label, or marks a tab loading)", async () => {
    const { owner } = served();

    const { samples } = samplesSchema.parse(
      (await owner.get(`${MOCKUP_API}/schema/samples`)).data,
    );
    const tabsOf = (type: string) =>
      samples.filter((card) => card.type === type);

    expect(tabsOf("HStack").map(({ id, label }) => [id, label])).to.deep.equal([
      ["default", "Start"],
      ["center", "Center"],
      ["end", "End"],
      ["stretch", "Stretch"],
    ]);
    expect(
      tabsOf("Guard").map(({ id, loading }) => [id, loading]),
    ).to.deep.equal([
      ["default", undefined],
      ["blocked", undefined],
    ]);
    expect(tabsOf("Spacer")[0].tree.type).to.equal("HStack");
  });
});
