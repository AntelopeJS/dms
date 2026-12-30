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
    expect(
      samples.find((card) => card.type === "HStack" && card.id === "center")
        ?.label,
    ).to.equal("Center");
  });
});
