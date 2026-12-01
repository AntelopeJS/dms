import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect } from "chai";
import { z } from "zod";
import { MOCKUP_API, serveMockupRoutes } from "../../helpers/mockup-routes";

const HISTORY = `${MOCKUP_API}/desk/history`;

function specListing(...modules: string[]) {
  return {
    version: 1,
    modules,
    pages: [
      {
        id: "home",
        title: "Home",
        tree: [{ type: "KpiCard", options: { title: "Home", value: "1" } }],
      },
    ],
  };
}

const newestSchema = z.object({
  versions: z.array(z.object({ seq: z.number() })).min(1),
});

const specSchema = z.object({
  spec: z.object({ modules: z.array(z.string()) }),
});

const versionSchema = z.object({
  state: z.object({
    modules: z
      .array(
        z.object({
          id: z.string(),
          kind: z.string(),
          installed: z.boolean().optional(),
          command: z.string().optional(),
        }),
      )
      .optional(),
    warnings: z.array(z.unknown()),
  }),
});

describe("[unit] mockup history and the modules of a spec", () => {
  describe("a past version", () => {
    const served = serveMockupRoutes(JSON.stringify(specListing("saas")));

    it("keeps the modules of its spec in the state it draws, and the warning for the catalog module the project does not run (fails when a version is compiled without its modules)", async () => {
      const { owner } = served();
      await owner.get(`${MOCKUP_API}/desk`);

      const { data }: { data: unknown } = await owner.get(`${HISTORY}/1`);
      const { state } = versionSchema.parse(data);

      expect(state.modules).to.deep.equal([
        {
          id: "saas",
          kind: "catalog",
          installed: false,
          command: "ajs project modules add @antelopejs/dms-saas",
        },
      ]);
      expect(JSON.stringify(state.warnings)).to.contain(
        "ajs project modules add @antelopejs/dms-saas",
      );
    });
  });

  describe("a change made in an editor", () => {
    const served = serveMockupRoutes(JSON.stringify(specListing("saas")));

    it("is not a version when it lists a module the catalog does not have, as a write of it would be refused, and is one once the id is real (fails when the disk change is read without the catalog)", async () => {
      const { owner, dir } = served();
      const file = join(dir, "mockups", "desk", "spec.json");
      const newest = async () => {
        const { versions } = newestSchema.parse(
          (await owner.get(HISTORY)).data,
        );
        const [head] = versions;
        const { data }: { data: unknown } = await owner.get(
          `${HISTORY}/${head.seq}`,
        );
        return specSchema.parse(data).spec.modules;
      };
      await owner.get(`${MOCKUP_API}/desk`);

      await writeFile(file, JSON.stringify(specListing("no-such-module")));
      await owner.get(`${MOCKUP_API}/desk`);
      const refused = await newest();

      await writeFile(file, JSON.stringify(specListing("mailing")));
      await owner.get(`${MOCKUP_API}/desk`);
      const accepted = await newest();

      expect(refused).to.deep.equal(["saas"]);
      expect(accepted).to.deep.equal(["mailing"]);
    });
  });
});
