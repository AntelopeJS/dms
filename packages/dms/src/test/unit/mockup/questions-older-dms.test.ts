import { readdir, readFile, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect } from "chai";
import {
  MOCKUP_API as BASE,
  serveMockupRoutes,
} from "../../helpers/mockup-routes";

const SPEC = {
  version: 1,
  pages: [{ id: "home", title: "Home", tree: [] }],
};

/** Two questions as their files hold them, each its own file of `questions/`. */
const QUESTIONS = {
  "1798711200000.json": `${JSON.stringify(
    {
      id: 1798711200000,
      number: "92",
      text: "Who signs a refund?",
      addressee: "Lucas",
      link: { page: "home" },
      status: "open",
      by: "team",
      createdAt: "2026-12-31T10:00:00.000Z",
    },
    null,
    2,
  )}\n`,
  "1798714800000.json": `${JSON.stringify(
    {
      id: 1798714800000,
      number: "R4",
      text: "Who sees the purchase prices?",
      status: "answered",
      by: "team",
      createdAt: "2026-12-31T11:00:00.000Z",
      answers: [
        {
          text: "Accounting and the store managers.",
          by: "customer",
          at: "2026-12-31T11:30:00.000Z",
          question: "Who sees the purchase prices?",
        },
      ],
      answeredAt: "2026-12-31T12:00:00.000Z",
    },
    null,
    2,
  )}\n`,
};

/** The files of `folder`, by name. */
async function filesOf(folder: string): Promise<Record<string, string>> {
  const files: Record<string, string> = {};
  for (const file of (await readdir(folder)).sort()) {
    files[file] = await readFile(join(folder, file), "utf8");
  }
  return files;
}

describe("[unit] mockup questions: a DMS that knows no questions", () => {
  const served = serveMockupRoutes(JSON.stringify(SPEC));

  it("leaves every question file as it was through a save, a comment and a rename, as a DMS from before questions does (fails when a write of the mockup drops its questions/ folder)", async () => {
    const { owner, dir } = served();
    const folder = join(dir, "mockups", "desk", "questions");
    await mkdir(folder, { recursive: true });
    for (const [file, text] of Object.entries(QUESTIONS)) {
      await writeFile(join(folder, file), text);
    }

    const saved = await owner.put(`${BASE}/desk/spec`, {
      spec: { ...SPEC, title: "Desk" },
    });
    const noted = await owner.post(`${BASE}/desk/annotations`, {
      page: "home",
      offset: { x: 0.5, y: 0.5 },
      text: "Check this",
    });
    const renamed = await owner.patch(`${BASE}/desk`, { name: "front-desk" });

    expect([saved.status, noted.status, renamed.status]).to.deep.equal([
      200, 200, 200,
    ]);
    expect(
      await filesOf(join(dir, "mockups", "front-desk", "questions")),
    ).to.deep.equal(QUESTIONS);
  });
});
