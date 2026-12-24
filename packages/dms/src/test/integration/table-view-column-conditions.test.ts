import type { JsonValue } from "@antelopejs/interface-dms/base/types";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { z } from "zod";
import { authorizedClient, registerUser } from "../helpers/auth";
import { countRawDocuments, resetDatabase } from "../helpers/db";
import { parseBody } from "../helpers/parse-body";
import { defined } from "../helpers/defined";

const LOCATION = "/api/conditions/deals";
const HTTP_OK = 200;
const HTTP_BAD_REQUEST = 400;
const HTTP_NOT_FOUND = 404;

interface Deal {
  _id: string;
  title: string;
  stage: string;
  lostReason?: string | null;
  probability?: number | null;
  approver?: string | null;
  discount?: number | null;
}

interface SavedDocument {
  _id: string;
}

const SavedDocumentBody = z.object({
  _id: z.string(),
}) satisfies z.ZodType<SavedDocument>;

let client: AxiosInstance;

const signInOnEmptyDatabase = async () => {
  await resetDatabase();
  const owner = await registerUser({ owner: true });
  client = authorizedClient(owner.accessToken);
};

const create = (body: JsonValue) =>
  client.post(`${LOCATION}/new`, body, { validateStatus: () => true });
const edit = (id: string, body: JsonValue) =>
  client.put(`${LOCATION}/edit?id=${id}`, body, {
    validateStatus: () => true,
  });
const read = async (title: string): Promise<Deal> => {
  const response = await client.get<{ results: Deal[] }>(
    `${LOCATION}/list?limit=50`,
  );
  expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);
  const deal = response.data.results.find((entry) => entry.title === title);
  expect(deal, title).to.not.equal(undefined);
  return defined(deal);
};

describe("[integration] table view column conditions", () => {
  before(signInOnEmptyDatabase);

  it("creates an open deal without the hidden mandatory reason, ignoring the one sent", async () => {
    const created = await create({
      title: "Open",
      stage: "lead",
      lostReason: "price",
      probability: 30,
    });
    expect(created.status, JSON.stringify(created.data)).to.equal(HTTP_OK);
    const deal = await read("Open");
    expect(deal.lostReason ?? null).to.equal(null);
    expect(deal.probability).to.equal(30);
  });

  it("refuses a lost deal without its reason, and ignores its locked probability", async () => {
    const refused = await create({ title: "Lost", stage: "lost" });
    expect(refused.status).to.equal(HTTP_BAD_REQUEST);
    expect(refused.data).to.deep.equal({
      code: "missing_mandatory_fields",
      fields: ["lostReason"],
    });

    const created = await create({
      title: "Lost",
      stage: "lost",
      lostReason: "price",
      probability: 80,
    });
    expect(created.status, JSON.stringify(created.data)).to.equal(HTTP_OK);
    const deal = await read("Lost");
    expect(deal.lostReason).to.equal("price");
    expect(deal.probability ?? null).to.equal(null);
  });

  it("still applies the mandatory fields without a condition", async () => {
    const refused = await create({ stage: "lead" });
    expect(refused.status).to.equal(HTTP_BAD_REQUEST);
    expect(refused.data).to.deep.equal({
      code: "missing_mandatory_fields",
      fields: ["title"],
    });
  });

  it("reads an edit's conditions on the stored row under its body", async () => {
    const open = await read("Open");

    const refused = await edit(open._id, { stage: "lost" });
    expect(refused.status).to.equal(HTTP_BAD_REQUEST);
    expect(refused.data).to.deep.equal({
      code: "missing_mandatory_fields",
      fields: ["lostReason"],
    });

    const lost = await edit(open._id, { stage: "lost", lostReason: "timing" });
    expect(lost.status, JSON.stringify(lost.data)).to.equal(HTTP_OK);

    const locked = await edit(open._id, { probability: 90 });
    expect(locked.status, JSON.stringify(locked.data)).to.equal(HTTP_OK);
    const deal = await read("Open");
    expect(deal).to.include({ stage: "lost", lostReason: "timing" });
    expect(deal.probability).to.equal(30);
  });

  it("refuses an edit of a row that does not exist", async () => {
    const refused = await edit("no-such-deal", { stage: "lost" });
    expect(refused.status).to.equal(HTTP_NOT_FOUND);
    expect(refused.data).to.equal("$dms.refusals.table.row_not_found");
  });

  it("clears the value a field stored once an edit hides it", async () => {
    const customers = "/api/conditions/customers";
    const created = await client.post(`${customers}/new`, {
      name: "Acme",
      kind: "business",
      vatNumber: "BE0123456749",
    });
    expect(created.status, JSON.stringify(created.data)).to.equal(HTTP_OK);
    const { _id: id } = parseBody(SavedDocumentBody, created);
    expect(
      await countRawDocuments("condition-customers", {
        vatNumber: "BE0123456749",
      }),
    ).to.equal(1);

    const household = await client.put(`${customers}/edit?id=${id}`, {
      kind: "residential",
    });
    expect(household.status, JSON.stringify(household.data)).to.equal(HTTP_OK);
    expect(
      await countRawDocuments("condition-customers", { name: "Acme" }),
    ).to.equal(1);
    expect(
      await countRawDocuments("condition-customers", {
        vatNumber: { $nin: [null] },
      }),
    ).to.equal(0);
  });

  it("keeps the value a disabled field stored", async () => {
    expect(
      await countRawDocuments("condition-deals", {
        title: "Open",
        probability: 30,
      }),
    ).to.equal(1);
  });
});

describe("[integration] table view column conditions, combined and compared", () => {
  before(signInOnEmptyDatabase);

  it("holds a new deal to its nested conditions on the amount and the stage", async () => {
    const refused = await create({ title: "Big", stage: "lead", amount: 1e5 });
    expect(refused.status).to.equal(HTTP_BAD_REQUEST);
    expect(refused.data).to.deep.equal({
      code: "missing_mandatory_fields",
      fields: ["approver"],
    });

    const sent = { stage: "lead", approver: "Ada", discount: 5 };
    const small = { ...sent, title: "Small", amount: 999 };
    const medium = { ...sent, title: "Medium", amount: 99999 };
    const big = { ...sent, title: "Big", amount: 100000 };
    for (const deal of [small, medium, big]) {
      const created = await create(deal);
      expect(created.status, JSON.stringify(created.data)).to.equal(HTTP_OK);
    }
    const stored = async (title: string) => {
      const { approver, discount } = await read(title);
      return { approver: approver ?? null, discount: discount ?? null };
    };
    expect(await stored("Small")).to.deep.equal({
      approver: null,
      discount: null,
    });
    expect(await stored("Medium")).to.deep.equal({
      approver: null,
      discount: 5,
    });
    expect(await stored("Big")).to.deep.equal({ approver: "Ada", discount: 5 });
  });

  it("reads a nested condition of an edit on the stored date and amount", async () => {
    const { _id: id } = await read("Big");
    const past = await edit(id, { closesOn: "2026-01-31", discount: 10 });
    expect(past.status, JSON.stringify(past.data)).to.equal(HTTP_OK);
    const locked = await edit(id, { discount: 20 });
    expect(locked.status, JSON.stringify(locked.data)).to.equal(HTTP_OK);
    expect(await read("Big")).to.include({ approver: "Ada", discount: 5 });

    const reopened = await edit(id, { closesOn: "2026-02-01", discount: 20 });
    expect(reopened.status, JSON.stringify(reopened.data)).to.equal(HTTP_OK);
    expect(await read("Big")).to.include({ approver: "Ada", discount: 20 });

    const lower = await edit(id, { amount: 99999, approver: "Eve" });
    expect(lower.status, JSON.stringify(lower.data)).to.equal(HTTP_OK);
    expect((await read("Big")).approver ?? null).to.equal(null);
  });
});
