import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { expect } from "chai";
import { z } from "zod";
import { AUDITED_NOTES_LOCATION } from "../attachment-host/audited-notes";
import { registerUser } from "../helpers/auth";
import { resetDatabase } from "../helpers/db";
import {
  callTool,
  clientOf,
  memberTokenOf,
  type Person,
} from "../helpers/data-tools";

const NOTES_PAGE = "audited-notes";
const HTTP_OK = 200;
const TEST_TIMEOUT_MS = 30_000;
const EVERY_LANGUAGE = { "x-content-language": "*" };
const SHOES = { en: "Shoes", fr: "Chaussures" };
const HATS = { en: "Hats", fr: "Chapeaux" };
const TITLES = [SHOES, SHOES, HATS];

const PagesAnswer = z.object({
  pages: z.array(z.object({ path: z.string() })),
});
const TitleColumn = z.looseObject({
  field: z.literal("title"),
  localized: z.literal(true).optional(),
  sortable: z.boolean(),
  filterModes: z.array(z.string()),
});
const TablesAnswer = z.object({
  tables: z.array(
    z.object({ id: z.string(), columns: z.array(z.looseObject({})) }),
  ),
});
const RowsAnswer = z.object({
  rows: z.array(z.looseObject({ title: z.unknown() })),
  total: z.number(),
});
const LoadAnswer = z.looseObject({
  rowCount: z.number(),
  columns: z.array(
    z.looseObject({
      field: z.string(),
      localized: z.literal(true).optional(),
      valueTypes: z.array(z.string()),
    }),
  ),
});
const Computed = z.object({ result: z.json() });

interface Notes {
  token: string;
  page: string;
  table: string;
}

let seeding: Promise<Notes> | undefined;

async function seed(): Promise<Notes> {
  await resetDatabase();
  const registered = await registerUser({ owner: true });
  const owner: Person = { ...registered, tenantId: DEFAULT_TENANT_ID };
  for (const title of TITLES) {
    const created = await clientOf(owner).post(
      `${AUDITED_NOTES_LOCATION}/new`,
      { title, secretNote: "localized-data-secret", status: "open" },
      { headers: EVERY_LANGUAGE },
    );
    expect(created.status, JSON.stringify(created.data)).to.equal(HTTP_OK);
  }
  const token = await memberTokenOf(owner);
  const pages = PagesAnswer.parse(
    (await callTool(token, "data_list_pages")).body,
  );
  const page = pages.pages.find((p) => p.path.includes(NOTES_PAGE))?.path;
  expect(page, "the notes page is not readable").to.be.a("string");
  const described = await callTool(token, "data_describe_page", {
    page: page ?? "",
  });
  const [table] = TablesAnswer.parse(described.body).tables;
  return { token, page: page ?? "", table: table?.id ?? "" };
}

function notes(): Promise<Notes> {
  seeding ??= seed();
  return seeding;
}

describe("[integration] data tools on /dms/mcp read a @Localized field in every language", function () {
  this.timeout(TEST_TIMEOUT_MS);

  it("describes a localized column as localized, with no sort or filter the list route cannot serve in every language (fails if the column reads as plain sortable or filterable text)", async () => {
    const { token, page } = await notes();
    const described = await callTool(token, "data_describe_page", { page });
    const [table] = TablesAnswer.parse(described.body).tables;
    const title = TitleColumn.parse(
      table?.columns.find((column) => column.field === "title"),
    );
    expect(title).to.deep.include({
      localized: true,
      sortable: false,
      filterModes: [],
    });
  });

  it("reads a localized field's texts by language (fails if the rows are read without a content language)", async () => {
    const { token, page, table } = await notes();
    const answer = await callTool(token, "data_read_rows", { page, table });
    expect(answer.isError, answer.text).to.equal(false);
    const { rows, total } = RowsAnswer.parse(answer.body);
    expect(total).to.equal(TITLES.length);
    expect(rows.map((row) => row.title)).to.have.deep.members(TITLES);
  });

  it("loads a localized field by language and groups on it in data_compute (fails if the loaded texts are null)", async () => {
    const { token, page, table } = await notes();
    const loaded = await callTool(token, "data_load", {
      name: "notes",
      page,
      table,
    });
    expect(loaded.isError, loaded.text).to.equal(false);
    const { rowCount, columns } = LoadAnswer.parse(loaded.body);
    expect(rowCount).to.equal(TITLES.length);
    expect(columns.find((column) => column.field === "title")).to.deep.include({
      localized: true,
      valueTypes: ["object"],
    });
    const computed = await callTool(token, "data_compute", {
      code: "const counts = {}; for (const note of notes) { counts[note.title.fr] = (counts[note.title.fr] ?? 0) + 1; } return counts;",
    });
    expect(computed.isError, computed.text).to.equal(false);
    expect(Computed.parse(computed.body).result).to.deep.equal({
      Chaussures: 2,
      Chapeaux: 1,
    });
  });
});
