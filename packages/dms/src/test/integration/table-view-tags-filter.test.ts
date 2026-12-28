import { GetModel } from "@antelopejs/interface-database-decorators";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { ArchiveNoteModel } from "../attachment-host/archive";
import { authorizedClient, registerUser } from "../helpers/auth";
import { resetDatabase } from "../helpers/db";

const LOCATION = "/api/archive/notes";
const HTTP_OK = 200;

interface Note {
  title: string;
}

/** The titles of the notes the list keeps under a filter on `field`, sorted. */
async function titlesOf(
  client: AxiosInstance,
  field: string,
  filter: string,
): Promise<string[]> {
  const response = await client.get<{ results: Note[] }>(`${LOCATION}/list`, {
    params: { limit: 50, [`filter_${field}`]: filter },
  });
  expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);
  return response.data.results.map((note) => note.title).sort();
}

describe("[integration] table view tags filter", () => {
  let client: AxiosInstance;

  before(async () => {
    await resetDatabase();
    const owner = await registerUser({ owner: true });
    client = authorizedClient(owner.accessToken);
    const notes = [
      {
        title: "Install",
        labels: ["battery specialists", "solar"],
        topics: ["grid", "solar"],
      },
      { title: "Survey", labels: ["solar"], topics: ["solar"] },
      { title: "Draft" },
    ];
    for (const note of notes) {
      const created = await client.post(`${LOCATION}/new`, note);
      expect(created.status, JSON.stringify(created.data)).to.equal(HTTP_OK);
    }
  });

  const titles = (filter: string, field = "labels") =>
    titlesOf(client, field, filter);

  it("keeps the rows holding a tag", async () => {
    expect(
      await titles("array_contains_string:battery specialists"),
    ).to.deep.equal(["Install"]);
    expect(await titles("array_contains_string:solar")).to.deep.equal([
      "Install",
      "Survey",
    ]);
  });

  it("still keeps the rows with no tag", async () => {
    expect(await titles("is_empty:")).to.deep.equal(["Draft"]);
  });

  it("matches no row through a registered mode the tags type does not list", async () => {
    expect(await titles("include:solar")).to.deep.equal([]);
  });

  it("keeps the rows whose multiple select holds the item a mode-less quick filter picks", async () => {
    expect(await titles("array_contains_string:grid", "topics")).to.deep.equal([
      "Install",
    ]);
    expect(await titles("include:solar", "topics")).to.deep.equal([
      "Install",
      "Survey",
    ]);
  });
});

describe("[integration] table view filter on a text that spells another value", () => {
  let client: AxiosInstance;

  before(async () => {
    await resetDatabase();
    const owner = await registerUser({ owner: true });
    client = authorizedClient(owner.accessToken);
    await GetModel(ArchiveNoteModel).insert([
      {
        title: "Paris",
        postcode: "75001",
        phone: "+33612345678",
        grade: "1",
        topics: ["2024", "grid"],
        floor: 1,
      },
      {
        title: "Test",
        postcode: "true",
        phone: "+3225550000",
        grade: "2",
        topics: ["solar"],
        floor: 2,
      },
      { title: "Day", postcode: "2024-01-01" },
      { title: "Void", postcode: "null" },
      { title: "Object", postcode: "{}" },
    ]);
  });

  const kept = [
    { field: "postcode", filter: "is:75001", rows: ["Paris"] },
    { field: "postcode", filter: "is:true", rows: ["Test"] },
    { field: "postcode", filter: "is:2024-01-01", rows: ["Day"] },
    { field: "postcode", filter: "is:null", rows: ["Void"] },
    { field: "postcode", filter: "is:{}", rows: ["Object"] },
    {
      field: "postcode",
      filter: "is_not:75001",
      rows: ["Day", "Object", "Test", "Void"],
    },
    { field: "phone", filter: "is:+33612345678", rows: ["Paris"] },
    { field: "grade", filter: "is:1", rows: ["Paris"] },
    { field: "topics", filter: "include:2024", rows: ["Paris"] },
    {
      field: "topics",
      filter: "exclude:2024",
      rows: ["Day", "Object", "Test", "Void"],
    },
  ];
  for (const { field, filter, rows } of kept) {
    it(`keeps the rows whose ${field} answers ${filter} (fails when the typed text is only compared as the number, boolean, date or null it spells)`, async () => {
      expect(await titlesOf(client, field, filter)).to.deep.equal(rows);
    });
  }

  it("still finds the number a choice is drawn over (fails when the typed text is only compared as text)", async () => {
    expect(await titlesOf(client, "floor", "is:1")).to.deep.equal(["Paris"]);
    expect(await titlesOf(client, "floor", "is_not:1")).to.include("Test");
    expect(await titlesOf(client, "floor", "is_not:1")).to.not.include("Paris");
  });
});
