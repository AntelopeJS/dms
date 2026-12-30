import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { authorizedClient, memberHolding, registerUser } from "../helpers/auth";
import { resetDatabase } from "../helpers/db";

const TARGETS = "/api/picker/targets";
const HTTP_OK = 200;
const HTTP_FORBIDDEN = 403;

describe("[integration] table view select access", () => {
  before(async () => {
    await resetDatabase();
    const owner = authorizedClient(
      (await registerUser({ owner: true })).accessToken,
    );
    const created = await owner.post(`${TARGETS}/new`, { title: "Alpha" });
    expect(created.status, JSON.stringify(created.data)).to.equal(HTTP_OK);
  });

  const status = async (client: AxiosInstance, location: string) =>
    (await client.get(`${location}/select?limit=10`)).status;

  it("refuses a member who holds no page that reaches the table", async () => {
    const member = await memberHolding([]);
    expect(await status(member, TARGETS)).to.equal(HTTP_FORBIDDEN);
  });

  it("refuses a member whose page picks from another table", async () => {
    const member = await memberHolding([
      "archive-notes",
      "archive-notes.content",
    ]);
    expect(await status(member, TARGETS)).to.equal(HTTP_FORBIDDEN);
  });

  it("serves a member who holds the page of the table", async () => {
    const member = await memberHolding([
      "picker-targets",
      "picker-targets.content",
    ]);
    const response = await member.get(`${TARGETS}/select?limit=10`);
    expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);
  });

  it("serves the options to a member who holds a page whose picker targets the table", async () => {
    const member = await memberHolding([
      "picker-hosts",
      "picker-hosts.content",
    ]);
    const response = await member.get<{ results: { title: string }[] }>(
      `${TARGETS}/select?limit=10`,
    );
    expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);
    expect(response.data.results.map((row) => row.title)).to.deep.equal([
      "Alpha",
    ]);
  });

  it("keeps the table the picker belongs to closed to that member", async () => {
    const member = await memberHolding([
      "picker-hosts",
      "picker-hosts.content",
    ]);
    expect(await status(member, "/api/archive/notes")).to.equal(HTTP_FORBIDDEN);
  });
});
