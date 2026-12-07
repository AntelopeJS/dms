import { expect } from "chai";
import { z } from "zod";
import {
  restoreAiConfig,
  actionTokenOf,
  setAgentActions,
} from "../helpers/action-tools";
import {
  actionsOf,
  propose,
  refusalCode,
  TEST_TIMEOUT_MS,
  CHAT_CLIENT,
} from "../helpers/action-world";
import {
  addDossiers,
  addFilings,
  addVault,
  callTool,
  clientOf,
  DOSSIERS_PAGE,
  DOSSIERS_ROUTE,
  FILINGS_PAGE,
  FILINGS_ROUTE,
  freshTenantId,
  memberTokenOf,
  newMember,
  type Person,
  STRONGBOX_PAGE,
  type ToolAnswer,
  VAULT_PAGE,
  VAULT_ROUTE,
  type VaultRow,
} from "../helpers/data-tools";
import { resetDatabase } from "../helpers/db";

const VAULT: VaultRow[] = [1, 2].map((n) => ({
  label: `zq-vault-label-${n}`,
  code: `zq-vault-code-${n}`,
}));
const CODES = VAULT.map((row) => row.code);
const TABLE_VIEWS = [
  { page: VAULT_PAGE, dataset: "vault" },
  { page: STRONGBOX_PAGE, dataset: "strongbox" },
];

const PagesAnswer = z.object({
  pages: z.array(z.object({ path: z.string() })),
});
const Column = z.object({
  field: z.string(),
  redacted: z.literal(true).optional(),
});
const TablesAnswer = z.object({
  tables: z.array(z.object({ id: z.string(), columns: z.array(Column) })),
});
const RowsAnswer = z.object({ rows: z.array(z.looseObject({})) });
const Refusal = z.object({ error: z.object({ error: z.string() }) });
const ValuesInput = z.object({
  properties: z.object({
    values: z.object({ properties: z.record(z.string(), z.unknown()) }),
  }),
});
const RowIds = z.object({ results: z.array(z.object({ _id: z.string() })) });
const Listed = z.array(z.looseObject({ id: z.string(), input: z.unknown() }));

interface Table {
  token: string;
  page: string;
  table: string;
  columns: z.infer<typeof Column>[];
}

async function tableOf(person: Person, pageName: string): Promise<Table> {
  const token = await memberTokenOf(person);
  const pages = PagesAnswer.parse(
    (await callTool(token, "data_list_pages")).body,
  );
  const page = pages.pages.find((p) => p.path.includes(pageName))?.path ?? "";
  const described = await callTool(token, "data_describe_page", { page });
  expect(described.isError, described.text).to.equal(false);
  const [table] = TablesAnswer.parse(described.body).tables;
  return {
    token,
    page,
    table: table?.id ?? "",
    columns: table?.columns ?? [],
  };
}

function read(table: Table, args: { [key: string]: string | object[] } = {}) {
  return callTool(table.token, "data_read_rows", {
    page: table.page,
    table: table.table,
    ...args,
  });
}

function expectRefusedAsRedacted(answer: ToolAnswer): void {
  expect(answer.isError, answer.text).to.equal(true);
  expect(Refusal.parse(answer.body).error.error).to.equal("redacted");
}

function expectNoCode(text: string): void {
  for (const code of CODES) expect(text).to.not.include(code);
}

function redactedFields(table: Table): string[] {
  return table.columns
    .filter((column) => column.redacted === true)
    .map((column) => column.field);
}

describe("[integration] data tools on /dms/mcp never answer a field its model declares hiddenFromAi, in any table view", function () {
  this.timeout(TEST_TIMEOUT_MS);
  let owner: Person;

  before(async () => {
    await resetDatabase();
    owner = await newMember(freshTenantId("model-flag"), "owner");
    await addVault(owner, VAULT);
    await addDossiers(owner);
  });

  for (const { page, dataset } of TABLE_VIEWS) {
    it(`${page} marks the column redacted and answers no code from rows, loads or computations (fails if the column serializes without ai: false)`, async () => {
      const table = await tableOf(owner, page);
      expect(redactedFields(table)).to.deep.equal(["code"]);
      const rows = await read(table);
      expect(rows.isError, rows.text).to.equal(false);
      expect(RowsAnswer.parse(rows.body).rows).to.have.length(2);
      const loaded = await callTool(table.token, "data_load", {
        name: dataset,
        page: table.page,
        table: table.table,
      });
      expect(loaded.isError, loaded.text).to.equal(false);
      const computed = await callTool(table.token, "data_compute", {
        code: `return { rows: datasets.${dataset}, codes: ${dataset}.map((row) => row.code) };`,
      });
      expect(computed.isError, computed.text).to.equal(false);
      for (const answer of [rows, loaded, computed]) expectNoCode(answer.text);
    });

    it(`${page} refuses a filter and a sort on the column (fails if the column serializes without ai: false)`, async () => {
      const table = await tableOf(owner, page);
      const filter = { field: "code", mode: "contains", value: "zq" };
      expectRefusedAsRedacted(await read(table, { filters: [filter] }));
      expectRefusedAsRedacted(await read(table, { sortField: "code" }));
    });
  }

  it("marks a column that joins the hidden field redacted, and answers no code from its rows (fails if a @Joined column serializes without ai: false)", async () => {
    const route = await clientOf(owner).get(`${DOSSIERS_ROUTE}/list`);
    expect(JSON.stringify(route.data)).to.include(CODES[0]);
    const table = await tableOf(owner, DOSSIERS_PAGE);
    expect(redactedFields(table)).to.deep.equal(["vaultCode"]);
    const rows = await read(table);
    expect(rows.isError, rows.text).to.equal(false);
    expect(RowsAnswer.parse(rows.body).rows).to.have.length(2);
    expectNoCode(rows.text);
  });
});

describe("[integration] data tools on /dms/mcp never answer a field its model declares hiddenFromAi through the @Joined fields a relation resolves", function () {
  this.timeout(TEST_TIMEOUT_MS);
  let owner: Person;

  before(async () => {
    await resetDatabase();
    owner = await newMember(freshTenantId("model-flag-relation"), "owner");
    await addFilings(VAULT);
  });

  it("marks the relation column redacted, though its rows resolve the related dossier's vault code, and answers no code from rows, loads or computations (fails if the relation's joined fields are ignored)", async () => {
    const route = await clientOf(owner).get(`${FILINGS_ROUTE}/list`);
    expect(JSON.stringify(route.data)).to.include(CODES[0]);
    const table = await tableOf(owner, FILINGS_PAGE);
    expect(redactedFields(table)).to.deep.equal(["dossierId"]);
    const rows = await read(table);
    expect(rows.isError, rows.text).to.equal(false);
    expect(RowsAnswer.parse(rows.body).rows).to.have.length(2);
    const loaded = await callTool(table.token, "data_load", {
      name: "filings",
      page: table.page,
      table: table.table,
    });
    expect(loaded.isError, loaded.text).to.equal(false);
    const computed = await callTool(table.token, "data_compute", {
      code: "return { rows: datasets.filings, dossiers: filings.map((row) => row.dossierId) };",
    });
    expect(computed.isError, computed.text).to.equal(false);
    for (const answer of [rows, loaded, computed]) expectNoCode(answer.text);
  });
});

describe("[integration] /dms/mcp dashboard actions never offer or write a field its model declares hiddenFromAi, in any table view", function () {
  this.timeout(TEST_TIMEOUT_MS);
  let token: string;
  let rowId: string;

  before(async () => {
    await resetDatabase();
    const owner = await newMember(freshTenantId("model-flag-act"), "owner");
    await addVault(owner, VAULT);
    const listed = await clientOf(owner).get(`${VAULT_ROUTE}/list?limit=100`);
    [rowId = ""] = RowIds.parse(listed.data).results.map((row) => row._id);
    setAgentActions(true);
    token = (await actionTokenOf(owner, "read-write", CHAT_CLIENT)).token;
  });

  after(async () => {
    restoreAiConfig();
  });

  for (const { page } of TABLE_VIEWS) {
    it(`${page} leaves the field out of add and edit, and refuses an add or an edit that writes it (fails if the form offers the field or the proposal accepts it)`, async () => {
      const actions = Listed.parse(await actionsOf(token, page));
      for (const kind of ["add", "edit"]) {
        const action = actions.find((candidate) =>
          candidate.id.endsWith(`#${kind}`),
        );
        const input = ValuesInput.parse(action?.input);
        expect(
          Object.keys(input.properties.values.properties).sort(),
          kind,
        ).to.deep.equal(["label"]);
      }
      const add = actions.find((candidate) => candidate.id.endsWith("#add"));
      const added = await propose(token, {
        actionId: add?.id ?? "",
        input: { values: { label: "zq-new", code: "zq-vault-code-new" } },
      });
      expect(refusalCode(added)).to.equal("redacted");
      expect(added.text).to.not.include("zq-vault-code-new");
      const edit = actions.find((candidate) => candidate.id.endsWith("#edit"));
      const edited = await propose(token, {
        actionId: edit?.id ?? "",
        input: { rowIds: [rowId], values: { code: "zq-vault-code-new" } },
      });
      expect(refusalCode(edited)).to.equal("redacted");
      expect(edited.text).to.not.include("zq-vault-code-new");
      expectNoCode(edited.text);
    });
  }
});
