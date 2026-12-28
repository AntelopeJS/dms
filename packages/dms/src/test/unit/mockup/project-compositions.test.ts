import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { z } from "zod";
import { MOCKUP_API, serveMockupRoutes } from "../../helpers/mockup-routes";

const LIST_API = `${MOCKUP_API}-components`;
/** Longer than a capped reason ever is: three problems and a count of the rest. */
const MAX_REASON = 600;

const BANNER = {
  description: "The loyalty programme, tier by tier",
  props: {
    title: { default: "Loyal customers", description: "Its heading" },
  },
  tree: {
    component: "DmsCardPanel",
    children: [
      { component: "DmsSectionHeader", props: { title: "$props.title" } },
      { component: "DmsMeterBar", props: { segments: [{ value: 70 }] } },
    ],
  },
};

const listSchema = z.object({
  compositions: z.array(
    z.object({
      name: z.string(),
      description: z.string().optional(),
      props: z.record(z.string(), z.unknown()),
      atoms: z.array(z.string()),
      tree: z.unknown().optional(),
      invalid: z.string().optional(),
      pending: z.literal(true).optional(),
      usedIn: z.array(z.object({ mockup: z.string(), places: z.number() })),
    }),
  ),
});

async function listOf(owner: AxiosInstance) {
  const { data }: { data: unknown } = await owner.get(LIST_API);
  return listSchema.parse(data).compositions;
}

describe("[unit] the project's named compositions, listed for the editor", () => {
  const served = serveMockupRoutes(
    JSON.stringify({ version: 1, title: "Shop", pages: [] }),
  );
  let owner: AxiosInstance;
  let projectRoot: string;

  before(() => {
    ({ owner, dir: projectRoot } = served());
  });

  const list = () => listOf(owner);

  it("lists none while design/components does not exist (fails when a project without compositions is refused)", async () => {
    expect(await list()).to.deep.equal([]);
  });

  it("lists each composition by name with its description, its props, the atoms it draws and its tree drawn with the props' defaults, and says why a broken file does not read (fails when the list leaves a file out, draws the raw $props reference or drops a broken one silently)", async () => {
    const directory = join(projectRoot, "design", "components");
    await mkdir(directory, { recursive: true });
    await writeFile(
      join(directory, "loyalty-banner.json"),
      JSON.stringify(BANNER),
    );
    await writeFile(join(directory, "broken.json"), "{ not json");

    const [broken, banner] = await list();

    expect(broken?.name).to.equal("broken");
    expect(broken?.invalid).to.be.a("string").and.not.equal("");
    expect(broken?.tree).to.equal(undefined);
    expect(banner).to.deep.equal({
      name: "loyalty-banner",
      description: BANNER.description,
      props: BANNER.props,
      atoms: ["DmsCardPanel", "DmsSectionHeader", "DmsMeterBar"],
      tree: {
        component: "DmsCardPanel",
        children: [
          {
            component: "DmsSectionHeader",
            props: { title: "Loyal customers" },
          },
          { component: "DmsMeterBar", props: { segments: [{ value: 70 }] } },
        ],
      },
      usedIn: [],
    });
  });

  it("keeps listing every composition when one breaks the atoms' contract in many places, its reason capped to the first problems (fails when one long reason makes the answer unreadable)", async () => {
    const titles = Array.from({ length: 21 }, () => ({
      component: "DmsSectionHeader",
      props: { title: "$props.t" },
    }));
    await writeFile(
      join(projectRoot, "design", "components", "zz-many-titles.json"),
      JSON.stringify({
        props: { t: { default: 5 } },
        tree: { component: "DmsCardPanel", children: titles },
      }),
    );

    const listed = await list();
    const broken = listed.find(({ name }) => name === "zz-many-titles");

    expect(listed.map(({ name }) => name)).to.include("loyalty-banner");
    expect(broken?.invalid).to.match(/and 18 more problems$/);
    expect(broken?.invalid?.length).to.be.below(MAX_REASON);
  });

  it("lists a directory named like a composition as broken instead of failing the whole answer (fails when it answers 500)", async () => {
    await mkdir(join(projectRoot, "design", "components", "folder.json"));

    const folder = (await list()).find(({ name }) => name === "folder");

    expect(folder?.invalid).to.be.a("string").and.not.equal("");
  });

  it("counts the uses of each composition in every mockup of the project, by mockup, one named by its component too (fails when only one mockup counts, or a Composition is known by its type alone)", async () => {
    const uses = (pages: number[]) => ({
      version: 1,
      title: "Spec",
      pages: pages.map((count, index) => ({
        id: `p${index}`,
        title: `Page ${index}`,
        tree: [
          {
            type: "Grid",
            children: Array.from({ length: count }, (_, place) => ({
              ...(place === 0
                ? { type: "Composition" }
                : { componentName: "dms-composition" }),
              options: { uses: "loyalty-banner" },
            })),
          },
        ],
      })),
    });
    for (const [mockup, pages] of [
      ["crm", [2, 1]],
      ["shop", [1]],
    ] as const) {
      await mkdir(join(projectRoot, "mockups", mockup), { recursive: true });
      await writeFile(
        join(projectRoot, "mockups", mockup, "spec.json"),
        JSON.stringify(uses([...pages])),
      );
    }

    const banner = (await list()).find(({ name }) => name === "loyalty-banner");

    expect(banner?.usedIn).to.deep.equal([
      { mockup: "crm", places: 3 },
      { mockup: "shop", places: 1 },
    ]);
  });
});

describe("[unit] a component a sketch was converted into, listed for the editor", () => {
  const served = serveMockupRoutes(
    JSON.stringify({ version: 1, title: "Shop", pages: [] }),
  );

  it("lists a component a sketch was converted into as pending until a file defines it, and counts the sketch as a use (fails when a converted sketch shows nowhere in the project's components)", async () => {
    const linked = (name: string) => ({
      type: "sketch",
      options: {
        html: "<p>Club</p>",
        component: { name, sketch: "a".repeat(64) },
      },
    });
    const { owner, dir: projectRoot } = served();
    const components = join(projectRoot, "design", "components");
    await mkdir(components, { recursive: true });
    await writeFile(
      join(components, "loyalty-banner.json"),
      JSON.stringify(BANNER),
    );
    await mkdir(join(projectRoot, "mockups", "club"), { recursive: true });
    await writeFile(
      join(projectRoot, "mockups", "club", "spec.json"),
      JSON.stringify({
        version: 1,
        title: "Club",
        pages: [
          {
            id: "home",
            title: "Home",
            tree: [linked("club-card"), linked("loyalty-banner")],
          },
        ],
      }),
    );

    const listed = await listOf(owner);
    const named = (name: string) => listed.find((entry) => entry.name === name);

    expect(named("club-card")).to.deep.equal({
      name: "club-card",
      props: {},
      atoms: [],
      pending: true,
      usedIn: [{ mockup: "club", places: 1 }],
    });
    expect(named("loyalty-banner")?.pending).to.equal(undefined);
    expect(named("loyalty-banner")?.usedIn).to.deep.equal([
      { mockup: "club", places: 1 },
    ]);
  });
});
