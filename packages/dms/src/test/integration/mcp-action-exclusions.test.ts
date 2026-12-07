import { expect } from "chai";
import { z } from "zod";
import {
  restoreAiConfig,
  actionTokenOf,
  setAgentActions,
} from "../helpers/action-tools";
import {
  actionsOf,
  execute,
  OutcomeAnswer,
  propose,
  proposed,
  refusalCode,
  TEST_TIMEOUT_MS,
  CHAT_CLIENT,
} from "../helpers/action-world";
import {
  addCustomers,
  clientOf,
  CUSTOMERS_PAGE,
  CUSTOMERS_ROUTE,
  type CustomerRow,
  freshTenantId,
  hideFromAi,
  newMember,
  type Person,
} from "../helpers/data-tools";
import { resetDatabase } from "../helpers/db";
import { CUSTOMER_VISIT_ACTION } from "../sales-host";

const HTTP_OK = 200;
const CUSTOMERS: CustomerRow[] = [1, 2].map((n) => ({
  name: `zq-act-name-${n}`,
  email: `zq-act-mail-${n}@example.test`,
  city: `Zqactcity-${n}`,
}));
const HIDDEN_VALUES = CUSTOMERS.flatMap((c) => [c.name, c.email, c.city]);

const Customer = z.looseObject({ _id: z.string(), name: z.string() });
const Customers = z.object({ results: z.array(Customer) });
const ValuesInput = z.object({
  properties: z.object({
    values: z.object({ properties: z.record(z.string(), z.unknown()) }),
  }),
});
const Listed = z.array(
  z.looseObject({ id: z.string(), kind: z.string(), input: z.unknown() }),
);
const Named = z.object({
  rows: z.object({ named: z.array(z.object({ label: z.string() })) }),
  diff: z.array(z.object({ label: z.string() })),
});

let owner: Person;
let token: string;
let ids: string[];

function actionOf(actions: z.infer<typeof Listed>, suffix: string) {
  return actions.find((action) => action.id.endsWith(`#${suffix}`));
}

function offeredFields(actions: z.infer<typeof Listed>, suffix: string) {
  const input = ValuesInput.parse(actionOf(actions, suffix)?.input);
  return Object.keys(input.properties.values.properties).sort();
}

async function customerActions() {
  return Listed.parse(await actionsOf(token, CUSTOMERS_PAGE));
}

async function proposeEdit(rowId: string, values: { [key: string]: string }) {
  const edit = actionOf(await customerActions(), "edit");
  return propose(token, {
    actionId: edit?.id ?? "",
    input: { rowIds: [rowId], values },
  });
}

async function storedName(rowId: string): Promise<string> {
  const stored = await clientOf(owner).get(
    `${CUSTOMERS_ROUTE}/get?id=${rowId}`,
  );
  return Customer.parse(stored.data).name;
}

async function hide(fields: string[]): Promise<void> {
  expect(await hideFromAi(owner, CUSTOMERS_ROUTE, fields)).to.equal(HTTP_OK);
}

function expectNone(text: string): void {
  for (const value of HIDDEN_VALUES) expect(text).to.not.include(value);
}

describe("[integration] /dms/mcp dashboard actions never read, write or filter on a field hidden from AI", function () {
  this.timeout(TEST_TIMEOUT_MS);

  before(async () => {
    await resetDatabase();
    owner = await newMember(freshTenantId("act-hide"), "owner");
    await addCustomers(owner, CUSTOMERS);
    token = (await actionTokenOf(owner, "read-write", CHAT_CLIENT)).token;
    const listed = await clientOf(owner).get(`${CUSTOMERS_ROUTE}/list`);
    ids = CUSTOMERS.map(
      (customer) =>
        Customers.parse(listed.data).results.find(
          (row) => row.name === customer.name,
        )?._id ?? "",
    );
  });

  beforeEach(async () => {
    setAgentActions(true);
    await hide(["city"]);
  });

  after(async () => {
    restoreAiConfig();
  });

  it("offers no hidden field in an add or an edit, and no action whose rule reads one (fails if list_actions hands out the form and the rule as they are)", async () => {
    const hidden = await customerActions();
    expect(offeredFields(hidden, "add")).to.deep.equal(["name"]);
    expect(offeredFields(hidden, "edit")).to.deep.equal(["name"]);
    expect(actionOf(hidden, `custom:${CUSTOMER_VISIT_ACTION}`)).to.equal(
      undefined,
    );

    await hide([]);
    const shown = await customerActions();
    expect(offeredFields(shown, "edit")).to.deep.equal(["city", "name"]);
    expect(actionOf(shown, `custom:${CUSTOMER_VISIT_ACTION}`)).to.not.equal(
      undefined,
    );
  });

  it("refuses an edit or an add that writes a hidden field, without answering its value (fails if the preview shows the value before the change)", async () => {
    const [id = ""] = ids;
    const writes: Array<{ [key: string]: string }> = [
      { city: "Elsewhere" },
      { email: "a@b.test" },
    ];
    for (const values of writes) {
      const answer = await proposeEdit(id, values);
      expect(refusalCode(answer)).to.equal("redacted");
      expectNone(answer.text);
    }
    const add = actionOf(await customerActions(), "add");
    const added = await propose(token, {
      actionId: add?.id ?? "",
      input: { values: { name: "zq-new", email: "zq-new@example.test" } },
    });
    expect(refusalCode(added)).to.equal("redacted");
  });

  it("names a row by its id when its label field is hidden (fails if the preview names it by that field)", async () => {
    const [id = ""] = ids;
    await hide(["name", "email"]);
    const answer = await proposeEdit(id, { city: "Elsewhere" });
    expect(answer.isError, answer.text).to.equal(false);
    const preview = Named.parse(answer.body);
    expect(preview.rows.named).to.deep.equal([{ label: id }]);
    expect(preview.diff.map((row) => row.label)).to.deep.equal([id]);
    for (const { name } of CUSTOMERS) expect(answer.text).to.not.include(name);
  });

  it("refuses to undo an edit of a field hidden since (fails if the undo's preview shows the field's values)", async () => {
    const [, id = ""] = ids;
    const preview = await proposed(token, {
      actionId: actionOf(await customerActions(), "edit")?.id ?? "",
      input: { rowIds: [id], values: { name: "zq-act-renamed" } },
    });
    const ran = OutcomeAnswer.parse(
      (await execute(token, preview.proposalId)).body,
    );
    expect(ran.ok, JSON.stringify(ran)).to.equal(true);

    await hide(["name"]);
    const undo = await propose(token, { undoOf: ran.undoRef ?? "" });
    expect(refusalCode(undo)).to.equal("redacted");
    expect(undo.text).to.not.include("zq-act-renamed");
    expectNone(undo.text);
  });

  it("refuses to run an edit of a field hidden after it was proposed, and writes nothing (fails if execute_action sends what was proposed)", async () => {
    const [id = ""] = ids;
    await hide([]);
    const before = await storedName(id);
    const preview = await proposed(token, {
      actionId: actionOf(await customerActions(), "edit")?.id ?? "",
      input: { rowIds: [id], values: { name: "zq-act-late" } },
    });

    await hide(["name"]);
    const ran = await execute(token, preview.proposalId);
    expect(refusalCode(ran)).to.equal("redacted");
    expect(await storedName(id)).to.equal(before);
  });
});
