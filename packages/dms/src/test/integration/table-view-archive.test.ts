import { GetModel } from "@antelopejs/interface-database-decorators";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { RoleModel } from "@antelopejs/interface-dms/db";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { authorizedClient, registerUser } from "../helpers/auth";
import { resetDatabase } from "../helpers/db";
import { defined } from "../helpers/defined";

const LOCATION = "/api/archive/notes";
const HTTP_OK = 200;
const HTTP_BAD_REQUEST = 400;
const HTTP_FORBIDDEN = 403;
const TABLE_PERMISSION = "archive-notes.content";

interface Note {
  _id: string;
  title: string;
  isArchived?: boolean;
}

describe("[integration] table view archive mode", () => {
  let client: AxiosInstance;

  before(async () => {
    await resetDatabase();
    const owner = await registerUser({ owner: true });
    client = authorizedClient(owner.accessToken);
  });

  async function list(query = ""): Promise<Note[]> {
    const response = await client.get<{ results: Note[] }>(
      `${LOCATION}/list?limit=50${query}`,
    );
    expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);
    return response.data.results;
  }

  const titles = async (showArchived: boolean) =>
    (await list(`&showArchived=${showArchived}`))
      .map((note) => note.title)
      .sort();
  const ACTIVE = false;
  const ARCHIVED = true;

  it("lists a row whose archive field was never written as active", async () => {
    for (const title of ["Draft", "Plan"]) {
      const created = await client.post(`${LOCATION}/new`, { title });
      expect(created.status, JSON.stringify(created.data)).to.equal(HTTP_OK);
    }
    expect(await titles(ACTIVE)).to.deep.equal(["Draft", "Plan"]);
    expect(await titles(ARCHIVED)).to.deep.equal([]);
    expect(await list()).to.have.length(2);
  });

  it("moves a row to the archived list and back", async () => {
    const draft = (await list("&showArchived=false")).find(
      (note) => note.title === "Draft",
    );
    const archived = await client.put(
      `${LOCATION}/archive?ids=${defined(draft)._id}`,
    );
    expect(archived.status, JSON.stringify(archived.data)).to.equal(HTTP_OK);
    expect(await titles(ACTIVE)).to.deep.equal(["Plan"]);
    expect(await titles(ARCHIVED)).to.deep.equal(["Draft"]);

    const [archivedNote] = await list("&showArchived=true");
    expect(archivedNote?.isArchived).to.equal(true);

    const restored = await client.put(
      `${LOCATION}/restore?ids=${defined(draft)._id}`,
    );
    expect(restored.status, JSON.stringify(restored.data)).to.equal(HTTP_OK);
    expect(await titles(ACTIVE)).to.deep.equal(["Draft", "Plan"]);
    expect(await titles(ARCHIVED)).to.deep.equal([]);
  });

  it("filters the archive field by the boolean a list filter spells", async () => {
    const plan = (await list()).find((note) => note.title === "Plan");
    const archived = await client.put(
      `${LOCATION}/archive?ids=${defined(plan)._id}`,
    );
    expect(archived.status, JSON.stringify(archived.data)).to.equal(HTTP_OK);

    const filtered = async (filter: string) =>
      (await list(`&filter_isArchived=${filter}`))
        .map((note) => note.title)
        .sort();
    expect(await filtered("eq:true")).to.deep.equal(["Plan"]);
    expect(await filtered("ne:true")).to.deep.equal(["Draft"]);
    expect(await filtered("eq:false")).to.deep.equal(["Draft"]);
  });

  it("refuses an archive or a restore that names no row (fails when the row rules answer a success of zero rows first)", async () => {
    for (const action of ["archive", "restore"]) {
      const response = await client.put(`${LOCATION}/${action}`);
      expect(response.status, action).to.equal(HTTP_BAD_REQUEST);
    }
  });

  it("serves an archived row by its id only to a caller who holds viewArchived (fails when the get route checks view alone)", async () => {
    const statuses: Record<string, number[]> = {};
    const [active] = await list("&showArchived=false");
    const [archived] = await list("&showArchived=true");
    for (const actions of [
      ["list", "view"],
      ["list", "view", "viewArchived"],
    ]) {
      const [role] = await GetModel(RoleModel, DEFAULT_TENANT_ID).insert({
        name: actions.join(" "),
        permissions: [
          "archive-notes",
          TABLE_PERMISSION,
          ...actions.map((action) => `${TABLE_PERMISSION}.${action}`),
        ],
      });
      const member = await registerUser({ roles_ids: [role] });
      const reader = authorizedClient(member.accessToken);
      statuses[actions.join(" ")] = await Promise.all(
        [active, archived].map(
          async (note) =>
            (await reader.get(`${LOCATION}/get?id=${defined(note)._id}`))
              .status,
        ),
      );
    }
    expect(statuses).to.deep.equal({
      "list view": [HTTP_OK, HTTP_FORBIDDEN],
      "list view viewArchived": [HTTP_OK, HTTP_OK],
    });
  });

  it("refuses an archive filter that is not true or false", async () => {
    const response = await client.get(
      `${LOCATION}/list?filter_isArchived=eq:yes`,
      { validateStatus: () => true },
    );
    expect(response.status).to.equal(HTTP_BAD_REQUEST);
  });
});
