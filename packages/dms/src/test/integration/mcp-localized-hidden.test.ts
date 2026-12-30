import { expect } from "chai";
import { z } from "zod";
import { AUDITED_NOTES_LOCATION } from "../attachment-host/audited-notes";
import {
  restoreAiConfig,
  actionTokenOf,
  setAgentActions,
} from "../helpers/action-tools";
import {
  actionId,
  type DescribedTable,
  expectRefusedAsRedacted,
  propose,
  proposed,
  readTableRows as read,
  refusalCode,
  tableOf,
  CHAT_CLIENT,
} from "../helpers/action-world";
import { resetDatabase } from "../helpers/db";
import {
  callTool,
  clientOf,
  freshTenantId,
  hideFromAi,
  newMember,
  type Person,
  type ToolAnswer,
} from "../helpers/data-tools";

const NOTES_PAGE = "audited-notes";
const HTTP_OK = 200;
const TEST_TIMEOUT_MS = 60_000;
const EVERY_LANGUAGE = { "x-content-language": "*" };
const TITLE = { en: "zq-hidden-title", fr: "zq-titre-cache" };
const TITLE_TEXTS = Object.values(TITLE);

const Column = z.looseObject({ field: z.string() });
const TablesAnswer = z.object({
  tables: z.array(z.object({ id: z.string(), columns: z.array(Column) })),
});
const RowsAnswer = z.object({ rows: z.array(z.looseObject({})) });
const LoadAnswer = z.looseObject({
  columns: z.array(z.object({ field: z.string() })),
});
const Created = z.looseObject({ _id: z.string() });

let owner: Person;
let notes: DescribedTable;
let noteId: string;

async function seed(): Promise<void> {
  await resetDatabase();
  owner = await newMember(freshTenantId("loc-hide"), "owner");
  const created = await clientOf(owner).post(
    `${AUDITED_NOTES_LOCATION}/new`,
    { title: TITLE, secretNote: "zq-note", status: "open" },
    { headers: EVERY_LANGUAGE },
  );
  expect(created.status, JSON.stringify(created.data)).to.equal(HTTP_OK);
  noteId = Created.parse(created.data)._id;
  expect(await hideFromAi(owner, AUDITED_NOTES_LOCATION, ["title"])).to.equal(
    HTTP_OK,
  );
  notes = await tableOf(owner, NOTES_PAGE);
}

function expectNoTitle(answer: ToolAnswer): void {
  for (const text of TITLE_TEXTS) expect(answer.text).to.not.include(text);
}

describe("[integration] /dms/mcp never answers a @Localized field hidden from AI, in any language", function () {
  this.timeout(TEST_TIMEOUT_MS);

  before(seed);

  after(async () => {
    restoreAiConfig();
  });

  it("describes it as redacted, not localized, and leaves every language of it out of rows, loads and computations (fails if the localized read answers the hidden field's texts)", async () => {
    const described = await callTool(notes.token, "data_describe_page", {
      page: notes.page,
    });
    const title = TablesAnswer.parse(described.body).tables[0]?.columns.find(
      (column) => column.field === "title",
    );
    expect(title).to.deep.include({
      redacted: true,
      sortable: false,
      filterModes: [],
    });
    expect(title).to.not.have.property("localized");
    const rows = await read(notes);
    expect(rows.isError, rows.text).to.equal(false);
    const [row] = RowsAnswer.parse(rows.body).rows;
    expect(row).to.not.have.property("title");
    const loaded = await callTool(notes.token, "data_load", {
      name: "notes",
      page: notes.page,
      table: notes.table,
    });
    expect(loaded.isError, loaded.text).to.equal(false);
    expect(
      LoadAnswer.parse(loaded.body).columns.map((c) => c.field),
    ).to.not.include("title");
    const computed = await callTool(notes.token, "data_compute", {
      code: "return notes.map((note) => note.title);",
    });
    expect(computed.isError, computed.text).to.equal(false);
    for (const answer of [described, rows, loaded, computed]) {
      expectNoTitle(answer);
    }
  });

  it("refuses a filter and a sort on it as redacted, not as localized (fails if the localized refusal names the hidden field's texts)", async () => {
    const filter = { field: "title", mode: "contains", value: "zq" };
    expectRefusedAsRedacted(await read(notes, { filters: [filter] }));
    expectRefusedAsRedacted(await read(notes, { sortField: "title" }));
  });

  it("refuses an agent action that writes any language of it, and previews another edit without it (fails if the action writes or answers the hidden field by language)", async () => {
    setAgentActions(true);
    const agent = (await actionTokenOf(owner, "read-write", CHAT_CLIENT)).token;
    const edit = await actionId(agent, NOTES_PAGE, "edit");
    const written = await propose(agent, {
      actionId: edit,
      input: { rowIds: [noteId], values: { title: { en: "zq-renamed" } } },
    });
    expect(refusalCode(written)).to.equal("redacted");
    const preview = await proposed(agent, {
      actionId: edit,
      input: { rowIds: [noteId], values: { status: "done" } },
    });
    const text = JSON.stringify(preview);
    for (const title of TITLE_TEXTS) expect(text).to.not.include(title);
  });
});
