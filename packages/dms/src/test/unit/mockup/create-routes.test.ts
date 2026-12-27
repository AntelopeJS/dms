import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect } from "chai";
import { z } from "zod";
import {
  compileSpec,
  type JsonObject,
  jsonObjectSchema,
  mockupNameSchema,
  parseSpec,
  readVersions,
  recordVersion,
} from "../../../mockup";
import { createClient } from "../../helpers/http";
import { stubPages } from "../../helpers/live-page";
import { shippedExampleSpec } from "../../helpers/mockup";
import {
  MOCKUP_API,
  type ServedMockups,
  serveMockupRoutes,
} from "../../helpers/mockup-routes";

const SPEC = JSON.stringify({
  version: 1,
  title: "Desk",
  pages: [{ id: "home", title: "Home", tree: [] }],
});

const namedSchema = z.object({ name: z.string() });
const createdSchema = z.object({
  name: z.string(),
  references: z.array(z.string()),
});

async function resetMockups({ dir }: ServedMockups): Promise<void> {
  const root = join(dir, "mockups");
  await rm(root, { recursive: true, force: true });
  await mkdir(join(root, "desk"), { recursive: true });
  await writeFile(join(root, "desk", "spec.json"), SPEC);
}

async function foldersOf({ dir }: ServedMockups): Promise<string[]> {
  return (await readdir(join(dir, "mockups"))).sort();
}

async function specOf(
  { dir }: ServedMockups,
  name: string,
): Promise<JsonObject> {
  return jsonObjectSchema.parse(
    JSON.parse(await readFile(join(dir, "mockups", name, "spec.json"), "utf8")),
  );
}

describe("[unit] POST /api/mockup: create a mockup", () => {
  const served = serveMockupRoutes(SPEC, undefined, stubPages([]));

  beforeEach(() => resetMockups(served()));

  it("creates a blank mockup that compiles with no issue and carries the given title (fails when the blank spec breaks or drops the title)", async () => {
    const { owner } = served();

    const answer = await owner.post(MOCKUP_API, {
      title: "  Front Desk ",
    });

    expect(answer.status).to.equal(200);
    expect(createdSchema.parse(answer.data)).to.deep.equal({
      name: "front-desk",
      references: [],
    });
    const spec = await specOf(served(), "front-desk");
    expect(spec).to.deep.equal({
      version: 1,
      title: "Front Desk",
      pages: [{ id: "home", title: "Home", tree: [] }],
    });
    const read = parseSpec(JSON.stringify(spec));
    if (!read.ok) throw new Error(JSON.stringify(read.issues));
    expect(
      compileSpec(mockupNameSchema.parse("front-desk"), read.spec).issues,
    ).to.deep.equal([]);
    expect((await owner.get(`${MOCKUP_API}/front-desk`)).status).to.equal(200);
  });

  it("gives a second create of one title the next free number and leaves the first spec as it was (fails when a create overwrites a mockup of the same name)", async () => {
    const { owner } = served();

    const answers = [];
    for (const title of ["Orders", "Orders", "Orders"]) {
      answers.push(await owner.post(MOCKUP_API, { title }));
    }

    expect(
      answers.map(({ data }) => namedSchema.parse(data).name),
    ).to.deep.equal(["orders", "orders-2", "orders-3"]);
    expect(await specOf(served(), "orders")).to.deep.equal({
      version: 1,
      title: "Orders",
      pages: [{ id: "home", title: "Home", tree: [] }],
    });
  });

  it("starts with no history where a mockup of that name was removed by hand, a copy too (fails when the new mockup lists the versions of the old one)", async () => {
    const { owner, dir } = served();
    const mockups = join(dir, "mockups");
    const old = { version: 1, title: "Old", pages: [] };
    const names = ["orders", "desk-copy"].map((name) =>
      mockupNameSchema.parse(name),
    );
    for (const name of names) {
      await recordVersion(mockups, name, old, { by: "you" });
    }

    await owner.post(MOCKUP_API, { title: "Orders" });
    await owner.post(`${MOCKUP_API}/desk/duplicate`, {});

    expect(await foldersOf(served())).to.deep.equal([
      "desk",
      "desk-copy",
      "orders",
    ]);
    for (const name of names) {
      expect(
        (await readVersions(mockups, name)).map(({ spec }) => spec.title),
        name,
      ).to.not.include("Old");
    }
  });

  it("ignores a template in the body: the example is no longer a starting point (fails when the route still reads or accepts `template`)", async () => {
    const { owner } = served();

    const answer = await owner.post(MOCKUP_API, {
      title: "Order desk v2",
      template: "example",
    });

    expect(answer.status).to.equal(400);
    expect(await foldersOf(served())).to.deep.equal(["desk"]);
  });

  it("starts a mockup from the example template with no issue and no warning (fails when the shipped example carries a compiler warning)", () => {
    const read = parseSpec(JSON.stringify(shippedExampleSpec()));
    if (!read.ok) throw new Error(JSON.stringify(read.issues));

    const compiled = compileSpec(
      mockupNameSchema.parse("order-desk"),
      read.spec,
    );

    expect([...compiled.issues, ...compiled.warnings]).to.deep.equal([]);
  });

  it("never lets two creates of one title share a folder (fails when parallel creates race on one name)", async () => {
    const { owner } = served();

    const answers = await Promise.all(
      Array.from({ length: 6 }, (_, index) =>
        owner.post(MOCKUP_API, {
          title: "Race",
          references: [{ name: `r${index}.txt`, data: "aGk=" }],
        }),
      ),
    );

    const names = answers.map(({ data }) => namedSchema.parse(data).name);
    expect(new Set(names).size).to.equal(names.length);
    expect(await foldersOf(served())).to.deep.equal(["desk", ...names].sort());
  });

  it("falls back to `mockup` for a title with no letter, skips a reserved name, `new` included, which is the Studio's page that creates a mockup, and keeps the letters of an accented title (fails on an empty or reserved name, or a slug that drops accented letters)", async () => {
    const { owner } = served();

    const names = [];
    for (const title of ["???", "Schema", "Example", "New", "Équipe café"]) {
      const answer = await owner.post(MOCKUP_API, { title });
      names.push(namedSchema.parse(answer.data).name);
    }

    expect(names).to.deep.equal([
      "mockup",
      "schema-2",
      "example-2",
      "new-2",
      "equipe-cafe",
    ]);
  });
});

describe("[unit] POST /api/mockup: refusals", () => {
  const served = serveMockupRoutes(SPEC);

  beforeEach(() => resetMockups(served()));

  it("refuses a bad body and writes nothing (fails when an invalid title, connection or reference reaches the disk)", async () => {
    const { owner } = served();

    const refused = await Promise.all(
      [
        undefined,
        {},
        { template: "blank" },
        { title: "   " },
        { title: "x".repeat(121) },
        { title: "Desk", name: "other" },
        { title: 4 },
        { title: "Desk", connection: { id: "", access: "read" } },
        { title: "Desk", connection: { id: "crm" } },
        { title: "Desk", connection: { id: "crm", access: "write" } },
        { title: "Desk", connection: { id: "crm", access: "read", x: 1 } },
        { title: "Desk", references: "a.png" },
        { title: "Desk", references: [{ name: "a.png" }] },
        { title: "Desk", references: [{ name: "a.png", data: "***" }] },
        { title: "Desk", references: [{ name: "a.png", data: "aGk" }] },
      ].map(async (body) => (await owner.post(MOCKUP_API, body)).status),
    );

    expect(refused).to.deep.equal(Array(refused.length).fill(400));
    expect(await foldersOf(served())).to.deep.equal(["desk"]);
  });

  it("refuses a caller that is not signed in, and writes nothing (fails when the route skips the owner check)", async () => {
    const answer = await createClient().post(MOCKUP_API, {
      title: "Sneaky",
    });

    expect(answer.status).to.be.oneOf([401, 403]);
    expect(await foldersOf(served())).to.deep.equal(["desk"]);
  });
});
