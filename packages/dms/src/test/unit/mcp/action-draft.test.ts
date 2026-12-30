import { TABLE_VIEW_COMPONENT_NAME } from "@antelopejs/interface-dms/component-options/internal/page-layout";
import type { JsonValue } from "@antelopejs/interface-dms/json";
import { expect } from "chai";
import { catalogueOf, draft, previewOf, readRows } from "../../../mcp/actions";
import {
  DataRefusal,
  type MemberAnswer,
  type MemberClient,
} from "../../../mcp/data";

type JsonObject = { [key: string]: JsonValue };

const LOCATION = "/api/customers";
const HTTP_NOT_FOUND = 404;
const ADA = {
  _id: "1",
  name: "Ada",
  seats: 3,
  email: "ada@example.com",
  title: { en: "Countess", fr: "Comtesse" },
} satisfies JsonObject;
const BO = { _id: "2", name: "Bo", seats: 1 } satisfies JsonObject;

/** A member's client whose table answers `get` and `list` as given. */
function clientOf(
  get: (id: string) => MemberAnswer,
  list: MemberAnswer = { status: 200, body: { results: [] } },
): MemberClient {
  return {
    excludedFields: () => Promise.resolve(new Map()),
    get: () => Promise.reject(new Error("no route is read as a schema")),
    async send(_method, pathAndQuery) {
      const url = new URL(pathAndQuery, "http://dms.test");
      return url.pathname === `${LOCATION}/get`
        ? get(url.searchParams.get("id") ?? "")
        : list;
    },
  };
}

const stored = clientOf((id) => {
  const row = [ADA, BO].find(({ _id }) => _id === id);
  return row === undefined
    ? { status: HTTP_NOT_FOUND, body: undefined }
    : { status: 200, body: row };
});

function archiveOf(confirm: JsonObject) {
  const [archive] = catalogueOf(
    "/customers",
    {
      components: {
        content: {
          componentName: TABLE_VIEW_COMPONENT_NAME,
          options: {
            location: LOCATION,
            archiveMode: true,
            columns: [
              { id: "name", accessorKey: "name" },
              { id: "email", accessorKey: "email", ai: false },
            ],
            rowActions: { archive: { confirm } },
          },
        },
      },
    },
    new Map(),
  );
  if (archive === undefined) throw new Error("the table offers no archive");
  return archive;
}

async function dialogOf(confirm: JsonObject, rowIds: string[]) {
  const drafted = await draft(stored, archiveOf(confirm), { rowIds });
  return previewOf("proposal", new Date(0), drafted, undefined).dialog;
}

describe("[unit] the confirmation of an action an agent proposes", () => {
  it("fills its texts from the row, as the dashboard does (fails when the member must type the literal `{name}`)", async () => {
    expect(
      await dialogOf(
        {
          title: "Archive {name}?",
          description: "{title}, on {plan}: {seats} seats, {count} row, {gone}",
          params: { plan: "Pro" },
          impact: [{ label: "Seats of {name}", count: 3 }],
          confirmText: "{name}",
        },
        ["1"],
      ),
    ).to.deep.equal({
      title: "Archive Ada?",
      description: "Countess, on Pro: 3 seats, 1 row, {gone}",
      impact: [{ label: "Seats of Ada", count: 3 }],
      confirmText: "Ada",
    });
  });

  it("fills only the count for several rows, and leaves a translation key as it is (fails when the first row names them all)", async () => {
    expect(
      await dialogOf(
        { title: "Archive {count} of {name}?", description: "$archive.{name}" },
        ["1", "2"],
      ),
    ).to.deep.equal({
      title: "Archive 2 of {name}?",
      description: "$archive.{name}",
    });
  });

  it("leaves the placeholder of a field hidden from AI (fails when the preview shows the agent its value)", async () => {
    expect(await dialogOf({ title: "Archive {email}?" }, ["1"])).to.deep.equal({
      title: "Archive {email}?",
    });
  });
});

describe("[unit] the rows of an action an agent proposes", () => {
  const { table } = archiveOf({ title: "Archive?" });
  const found = { status: 200, body: { results: [ADA] } };
  const answering = (status: number): MemberAnswer => ({
    status,
    body: undefined,
  });

  async function read(get: number, list: MemberAnswer) {
    return readRows(
      clientOf(() => answering(get), list),
      table,
      ["1"],
      false,
    )
      .then((rows) => [...rows.keys()])
      .catch((error: unknown) => error);
  }

  it("refuses with the failure when the server could not answer for a row (fails when the row reads as one the member cannot see)", async () => {
    const empty = { status: 200, body: { results: [] } };
    for (const [get, list] of [
      [503, answering(503)],
      [403, answering(500)],
      [500, empty],
    ] as const) {
      const refusal = await read(get, list);
      expect(refusal, `${get}`).to.be.instanceOf(DataRefusal);
      expect(refusal).to.have.property("status").that.is.at.least(500);
    }
  });

  it("reads a row the list holds though `get` failed, and leaves out one both routes refuse", async () => {
    expect(await read(503, found)).to.deep.equal(["1"]);
    expect(await read(404, answering(403))).to.deep.equal([]);
  });
});
