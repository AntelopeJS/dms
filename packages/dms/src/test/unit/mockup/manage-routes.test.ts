import {
  lstat,
  mkdir,
  readdir,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { expect } from "chai";
import { z } from "zod";
import { type Json, jsonObjectSchema } from "../../../mockup";
import { MOCKUP_API, serveMockupRoutes } from "../../helpers/mockup-routes";
import { itOnPosix } from "../../helpers/posix";

const BASE = MOCKUP_API;

const SPEC = {
  version: 1,
  title: "Desk",
  source: "chat",
  built: { at: "2026-11-13T10:00:00.000Z", pages: [{ path: "/desk" }] },
  pages: [
    {
      id: "home",
      title: "Home",
      tree: [{ type: "KpiCard", options: { title: "Revenue" } }],
    },
  ],
};

const NOTE = {
  page: "home",
  path: "/pages/0/tree/0",
  offset: { x: 0.5, y: 0.5 },
  text: "Check this",
};

const namedSchema = z.object({ name: z.string() });
const digestSchema = z.object({ digest: z.string() });
const summariesSchema = z.object({
  results: z.array(
    z.object({
      name: z.string(),
      title: z.string().optional(),
      status: z.enum(["draft", "built"]),
      openComments: z.number(),
    }),
  ),
});

/** The spec the file at `path` holds. */
async function specAt(path: string): Promise<Json> {
  return jsonObjectSchema.parse(JSON.parse(await readFile(path, "utf8")));
}

/** Serves a fresh `mockups/` that holds `desk` alone to each test, and lists the names it holds. */
function useDesk() {
  const served = serveMockupRoutes(JSON.stringify(SPEC));
  beforeEach(async () => {
    const root = join(served().dir, "mockups");
    await rm(root, { recursive: true, force: true });
    await mkdir(join(root, "desk"), { recursive: true });
    await writeFile(join(root, "desk", "spec.json"), JSON.stringify(SPEC));
  });
  const namesOf = async (): Promise<string[]> => {
    const listed = await served().owner.get(BASE);
    return summariesSchema.parse(listed.data).results.map(({ name }) => name);
  };
  return { served, namesOf };
}

describe("[unit] mockup routes: rename, duplicate and delete", () => {
  const { served, namesOf } = useDesk();

  it("renames the folder: the spec follows, the old name is gone", async () => {
    const { owner, dir } = served();

    const answer = await owner.patch(`${BASE}/desk`, { name: "front-desk" });

    expect(answer.status).to.equal(200);
    expect(namedSchema.parse(answer.data).name).to.equal("front-desk");
    expect(await namesOf()).to.deep.equal(["front-desk"]);
    expect((await owner.get(`${BASE}/desk`)).status).to.equal(404);
    expect(
      JSON.parse(
        await readFile(join(dir, "mockups", "front-desk", "spec.json"), "utf8"),
      ),
    ).to.deep.equal(SPEC);
  });

  it("renames the title and leaves the folder", async () => {
    const { owner, dir } = served();

    const answer = await owner.patch(`${BASE}/desk`, {
      title: "  Front desk ",
    });

    expect(namedSchema.parse(answer.data).name).to.equal("desk");
    expect(
      JSON.parse(
        await readFile(join(dir, "mockups", "desk", "spec.json"), "utf8"),
      ),
    ).to.deep.equal({ ...SPEC, title: "Front desk" });
  });

  it("refuses a rename to a taken name, a reserved one, an invalid one and an empty change", async () => {
    const { owner } = served();
    await owner.post(`${BASE}/desk/duplicate`, { name: "other" });

    const refused = await Promise.all(
      [
        { name: "other" },
        { name: "schema" },
        { name: "example" },
        { name: "new" },
        { name: "Not A Slug" },
        { name: "../escape" },
        {},
        { title: "   " },
      ].map(async (body) => (await owner.patch(`${BASE}/desk`, body)).status),
    );

    expect(refused).to.deep.equal([409, 400, 400, 400, 400, 400, 400, 400]);
    expect((await namesOf()).sort()).to.deep.equal(["desk", "other"]);
  });

  it("answers 404 for a mockup that does not exist, whatever the action", async () => {
    const { owner } = served();

    const answers = await Promise.all([
      owner.patch(`${BASE}/ghost`, { name: "phantom" }),
      owner.post(`${BASE}/ghost/duplicate`, {}),
      owner.delete(`${BASE}/ghost`),
      owner.delete(`${BASE}/schema`),
    ]);

    expect(answers.map(({ status }) => status)).to.deep.equal([
      404, 404, 404, 404,
    ]);
  });

  it("duplicates into the first free copy name, as a draft with no comments", async () => {
    const { owner } = served();
    await owner.post(`${BASE}/desk/annotations`, NOTE);

    const first = await owner.post(`${BASE}/desk/duplicate`, {});
    const second = await owner.post(`${BASE}/desk/duplicate`);

    expect(namedSchema.parse(first.data).name).to.equal("desk-copy");
    expect(namedSchema.parse(second.data).name).to.equal("desk-copy-2");
    const { results } = summariesSchema.parse((await owner.get(BASE)).data);
    const byName = new Map(results.map((entry) => [entry.name, entry]));
    expect(byName.get("desk")).to.include({ status: "built", openComments: 1 });
    expect(byName.get("desk-copy")).to.include({
      status: "draft",
      title: "Desk",
      openComments: 0,
    });
  });

  it("duplicates under the name asked, and refuses a taken or reserved one", async () => {
    const { owner } = served();

    const made = await owner.post(`${BASE}/desk/duplicate`, {
      name: "back-desk",
    });
    const taken = await owner.post(`${BASE}/desk/duplicate`, {
      name: "back-desk",
    });
    const reserved = await owner.post(`${BASE}/desk/duplicate`, {
      name: "example",
    });

    expect(namedSchema.parse(made.data).name).to.equal("back-desk");
    expect(taken.status).to.equal(409);
    expect(reserved.status).to.equal(400);
    expect((await namesOf()).sort()).to.deep.equal(["back-desk", "desk"]);
  });

  it("deletes a mockup with its comments, and only that mockup", async () => {
    const { owner, dir } = served();
    await owner.post(`${BASE}/desk/duplicate`, { name: "keep" });
    await owner.post(`${BASE}/desk/annotations`, NOTE);

    const deleted = await owner.delete(`${BASE}/desk`);

    expect(deleted.status).to.equal(200);
    expect(await namesOf()).to.deep.equal(["keep"]);
    expect(await readdir(join(dir, "mockups"))).to.deep.equal(["keep"]);
    expect((await owner.delete(`${BASE}/desk`)).status).to.equal(404);
  });
});

describe("[unit] mockup routes: rename, duplicate and delete of links, broken specs and plain files", () => {
  const { served, namesOf } = useDesk();

  itOnPosix(
    "duplicates a mockup whose spec or folder is a link into files of its own (fails when the copy keeps the link and the draft is written into the original)",
    async () => {
      const { owner, dir } = served();
      const root = join(dir, "mockups");
      const elsewhere = join(dir, "elsewhere");
      await mkdir(join(root, "linked"));
      await symlink("../desk/spec.json", join(root, "linked", "spec.json"));
      await mkdir(elsewhere, { recursive: true });
      await writeFile(join(elsewhere, "spec.json"), JSON.stringify(SPEC));
      await writeFile(join(elsewhere, "build.json"), "{}");
      await symlink(elsewhere, join(root, "folder"));

      const answers = [
        await owner.post(`${BASE}/linked/duplicate`, {}),
        await owner.post(`${BASE}/folder/duplicate`, {}),
      ];

      expect(answers.map(({ status }) => status)).to.deep.equal([200, 200]);
      const originals = await Promise.all(
        [join(root, "desk"), elsewhere].map((folder) =>
          specAt(join(folder, "spec.json")),
        ),
      );
      expect(originals).to.deep.equal([SPEC, SPEC]);
      const copies = await Promise.all(
        [
          join(root, "linked-copy", "spec.json"),
          join(root, "folder-copy"),
          join(root, "folder-copy", "spec.json"),
        ].map(async (path) => (await lstat(path)).isSymbolicLink()),
      );
      expect(copies).to.deep.equal([false, false, false]);
      expect(await readdir(join(root, "folder-copy"))).to.deep.equal([
        "spec.json",
      ]);
    },
  );

  it("refuses a new title for a spec that holds no JSON object, and still renames its folder (fails when it answers that the title was written)", async () => {
    const { owner, dir } = served();
    const broken = '{ "version": 1, "title": "Old", ';
    await writeFile(join(dir, "mockups", "desk", "spec.json"), broken);

    const titled = await owner.patch(`${BASE}/desk`, { title: "New" });
    const renamed = await owner.patch(`${BASE}/desk`, { name: "front" });

    expect([titled.status, renamed.status]).to.deep.equal([422, 200]);
    expect(
      await readFile(join(dir, "mockups", "front", "spec.json"), "utf8"),
    ).to.equal(broken);
  });

  it("gives a name two renames ask for at once to one, and leaves the other mockup as it was (fails when the second answers 500, or keeps its new title)", async () => {
    const { owner, dir } = served();
    await owner.post(`${BASE}/desk/duplicate`, { name: "other" });

    const answers = await Promise.all(
      ["desk", "other"].map((name) =>
        owner.patch(`${BASE}/${name}`, { name: "wanted", title: "Taken" }),
      ),
    );

    expect(answers.map(({ status }) => status)).to.have.members([200, 409]);
    const names = await namesOf();
    expect(names).to.have.length(2).and.to.include("wanted");
    const loser = names.find((name) => name !== "wanted") ?? "";
    expect(
      await specAt(join(dir, "mockups", loser, "spec.json")),
    ).to.have.property("title", "Desk");
  });

  it("answers 404 when it deletes a plain file of the mockups folder, and leaves it (fails when ENOTDIR answers 500)", async () => {
    const { owner, dir } = served();
    const path = join(dir, "mockups", "notes");
    await writeFile(path, "todo");

    const deleted = await owner.delete(`${BASE}/notes`);

    expect(deleted.status).to.equal(404);
    expect(await readFile(path, "utf8")).to.equal("todo");
  });

  it("refuses a write over a mockup deleted since the editor read it, and leaves it deleted (fails when the save makes the mockup again)", async () => {
    const { owner } = served();
    const { digest } = digestSchema.parse(
      (await owner.get(`${BASE}/desk/spec`)).data,
    );
    await owner.delete(`${BASE}/desk`);

    const late = await owner.put(`${BASE}/desk/spec`, { spec: SPEC, digest });

    expect(late.status).to.equal(404);
    expect(await namesOf()).to.deep.equal([]);
  });
});
