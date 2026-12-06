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

  it("creates a blank mockup that compiles with no issue and carries the given title (fails when the blank template breaks the spec or drops the title)", async () => {
    const { owner } = served();

    const answer = await owner.post(MOCKUP_API, {
      title: "  Front Desk ",
      template: "blank",
    });

    expect(answer.status).to.equal(200);
    expect(namedSchema.parse(answer.data).name).to.equal("front-desk");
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
    for (const template of ["blank", "example", "blank"]) {
      answers.push(await owner.post(MOCKUP_API, { title: "Orders", template }));
    }

    expect(
      answers.map(({ data }) => namedSchema.parse(data).name),
    ).to.deep.equal(["orders", "orders-2", "orders-3"]);
    expect(await specOf(served(), "orders"))
      .to.have.property("pages")
      .with.length(1);
    expect(await specOf(served(), "orders-2"))
      .to.have.property("pages")
      .with.length.greaterThan(1);
  });

  it("copies the example pages from the example template, under the given title (fails when the template is ignored or keeps the example's title)", async () => {
    const { owner } = served();

    const answer = await owner.post(MOCKUP_API, {
      title: "Order desk v2",
      template: "example",
    });

    expect(namedSchema.parse(answer.data).name).to.equal("order-desk-v2");
    expect(await specOf(served(), "order-desk-v2")).to.deep.equal({
      ...jsonObjectSchema.parse(shippedExampleSpec()),
      title: "Order desk v2",
    });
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
          template: index % 2 ? "blank" : "example",
        }),
      ),
    );

    const names = answers.map(({ data }) => namedSchema.parse(data).name);
    expect(new Set(names).size).to.equal(names.length);
    expect(await foldersOf(served())).to.deep.equal(["desk", ...names].sort());
  });

  it("falls back to `mockup` for a title with no letter, skips a reserved name, and keeps the letters of an accented title (fails on an empty or reserved name, or a slug that drops accented letters)", async () => {
    const { owner } = served();

    const names = [];
    for (const title of ["???", "Schema", "Example", "Équipe café"]) {
      const answer = await owner.post(MOCKUP_API, { title, template: "blank" });
      names.push(namedSchema.parse(answer.data).name);
    }

    expect(names).to.deep.equal([
      "mockup",
      "schema-2",
      "example-2",
      "equipe-cafe",
    ]);
  });
});

describe("[unit] POST /api/mockup: refusals", () => {
  const served = serveMockupRoutes(SPEC);

  beforeEach(() => resetMockups(served()));

  it("refuses a bad body and writes nothing (fails when an invalid title or template reaches the disk)", async () => {
    const { owner } = served();

    const refused = await Promise.all(
      [
        undefined,
        {},
        { title: "Desk" },
        { template: "blank" },
        { title: "   ", template: "blank" },
        { title: "x".repeat(121), template: "blank" },
        { title: "Desk", template: "gallery" },
        { title: "Desk", template: "blank", name: "other" },
        { title: 4, template: "blank" },
      ].map(async (body) => (await owner.post(MOCKUP_API, body)).status),
    );

    expect(refused).to.deep.equal(Array(refused.length).fill(400));
    expect(await foldersOf(served())).to.deep.equal(["desk"]);
  });

  it("refuses a caller that is not signed in, and writes nothing (fails when the route skips the owner check)", async () => {
    const answer = await createClient().post(MOCKUP_API, {
      title: "Sneaky",
      template: "blank",
    });

    expect(answer.status).to.be.oneOf([401, 403]);
    expect(await foldersOf(served())).to.deep.equal(["desk"]);
  });
});
