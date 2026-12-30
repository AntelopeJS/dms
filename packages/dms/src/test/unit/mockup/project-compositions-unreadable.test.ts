import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { z } from "zod";
import { MOCKUP_API, serveMockupRoutes } from "../../helpers/mockup-routes";

const BANNER = "loyalty-banner";

const usesSchema = z.object({
  compositions: z.array(
    z.object({
      name: z.string(),
      usedIn: z.array(z.object({ mockup: z.string(), places: z.number() })),
    }),
  ),
});
const mockupsSchema = z.object({
  results: z.array(z.object({ name: z.string() })),
});

describe("[unit] the project's compositions and mockups beside a mockup that does not read as expected", () => {
  const served = serveMockupRoutes(
    JSON.stringify({ version: 1, title: "Shop", pages: [] }),
  );
  let owner: AxiosInstance;
  let mockups: string;

  before(async () => {
    const { owner: client, dir } = served();
    owner = client;
    mockups = join(dir, "mockups");
    await mkdir(join(dir, "design", "components"), { recursive: true });
    await writeFile(
      join(dir, "design", "components", `${BANNER}.json`),
      JSON.stringify({ tree: { component: "DmsCardPanel" } }),
    );
    await mkdir(join(mockups, "crm"), { recursive: true });
    await writeFile(
      join(mockups, "crm", "spec.json"),
      JSON.stringify({
        version: 1,
        title: "Crm",
        pages: [
          {
            id: "accounts",
            title: "Accounts",
            tree: [{ type: "Composition", options: { uses: BANNER } }],
          },
        ],
      }),
    );
  });

  it("counts no use in a plain file among the mockups (ENOTDIR) and keeps listing the rest, compositions and mockups alike (fails when one unreadable mockup answers 500)", async () => {
    const notes = join(mockups, "notes");
    await writeFile(notes, "todo");
    try {
      const { data: listed }: { data: unknown } = await owner.get(MOCKUP_API);

      expect(await usedIn()).to.deep.equal([{ mockup: "crm", places: 1 }]);
      expect(
        mockupsSchema.parse(listed).results.map(({ name }) => name),
      ).to.include.members(["crm", "desk"]);
    } finally {
      await rm(notes);
    }
  });

  async function writePages(mockup: string, pages: unknown[]): Promise<void> {
    await mkdir(join(mockups, mockup), { recursive: true });
    await writeFile(
      join(mockups, mockup, "spec.json"),
      JSON.stringify({ version: 1, title: mockup, pages }),
    );
  }

  async function usedIn(): Promise<{ mockup: string; places: number }[]> {
    const { data }: { data: unknown } = await owner.get(
      `${MOCKUP_API}-components`,
    );
    return (
      usesSchema.parse(data).compositions.find(({ name }) => name === BANNER)
        ?.usedIn ?? []
    );
  }

  it("counts the uses of a mockup whose one block holds 150,000 children, with no stack overflow (fails when the children are spread onto the stack)", async () => {
    await writePages("zz-big", [
      {
        id: "home",
        title: "Home",
        tree: [
          {
            type: "Grid",
            children: [
              ...Array.from({ length: 150_000 }, () => ({})),
              { type: "Composition", options: { uses: BANNER } },
            ],
          },
        ],
      },
    ]);
    try {
      expect(await usedIn()).to.deep.equal([
        { mockup: "crm", places: 1 },
        { mockup: "zz-big", places: 1 },
      ]);
    } finally {
      await rm(join(mockups, "zz-big"), { recursive: true });
    }
  });

  it("drops only a page entry that is no object, and counts the mockup's other pages (fails when one bad entry drops the whole mockup)", async () => {
    await writePages("odd-pages", [
      42,
      {
        id: "home",
        title: "Home",
        tree: [{ type: "Composition", options: { uses: BANNER } }],
      },
    ]);
    try {
      expect(await usedIn()).to.deep.equal([
        { mockup: "crm", places: 1 },
        { mockup: "odd-pages", places: 1 },
      ]);
    } finally {
      await rm(join(mockups, "odd-pages"), { recursive: true });
    }
  });
});
