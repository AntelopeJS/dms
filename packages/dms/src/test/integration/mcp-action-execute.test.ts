import { GetModel } from "@antelopejs/interface-database-decorators";
import { expect } from "chai";
import { McpActionProposalModel } from "../../db";
import { SaleModel } from "../sales-host";
import { ListAuditEvents } from "../../implementations/dms/audit-trail";
import {
  AGENT_FLAGS_ROUTE,
  AGENT_TASKS_PAGE,
  FAILING_REASON,
} from "../attachment-host/agent-tasks";
import { actionTokenOf, setAgentActions } from "../helpers/action-tools";
import {
  clientOf,
  SALES_A,
  SALES_PAGE,
  SALES_ROUTE,
} from "../helpers/data-tools";
import { createClient } from "../helpers/http";
import {
  actionId,
  CHAT_CLIENT,
  execute,
  EXECUTES_PER_HOUR,
  FlagCalls,
  HOSTILE_LABEL,
  HOUR_MS,
  idOf,
  isArchived,
  MAX_ROWS,
  OutcomeAnswer,
  propose,
  proposed,
  refusalCode,
  SalesList,
  TEST_TIMEOUT_MS,
  world,
  freshWorld,
} from "../helpers/action-world";

async function previewsWithoutWritingEvenForARow(): Promise<void> {
  const w = await world();
  const archive = await actionId(
    w.ownerToken.token,
    AGENT_TASKS_PAGE,
    "archive",
  );
  const hostile = idOf(w, HOSTILE_LABEL);
  const preview = await proposed(w.ownerToken.token, {
    actionId: archive,
    input: { rowIds: [hostile] },
  });
  expect(preview.rows.named).to.deep.equal([
    { id: hostile, label: HOSTILE_LABEL },
  ]);
  expect(await isArchived(w, hostile)).to.equal(false);
}

async function givesTheSameProposalForInputsThat(): Promise<void> {
  const w = await world();
  const flag = await actionId(
    w.ownerToken.token,
    AGENT_TASKS_PAGE,
    "custom:flag",
  );
  const rowIds = [idOf(w, "T-two")];
  const first = await proposed(w.ownerToken.token, {
    actionId: flag,
    input: { rowIds, fields: { reason: "x" } },
  });
  const second = await proposed(w.ownerToken.token, {
    input: { fields: { reason: "x" }, rowIds },
    actionId: flag,
  });
  expect(second.proposalId).to.equal(first.proposalId);
}

async function refuses21Rows(): Promise<void> {
  const w = await world();
  const archive = await actionId(
    w.ownerToken.token,
    AGENT_TASKS_PAGE,
    "archive",
  );
  const rowIds = Array.from(
    { length: MAX_ROWS + 1 },
    (_, index) => `row-${index}`,
  );
  expect(
    refusalCode(
      await propose(w.ownerToken.token, {
        actionId: archive,
        input: { rowIds },
      }),
    ),
  ).to.equal("too_many_rows");
}

async function refusesAnActionWhoseConfirmFromDialog(): Promise<void> {
  const w = await world();
  const locked = await actionId(
    w.ownerToken.token,
    AGENT_TASKS_PAGE,
    "custom:locked",
  );
  const answer = await propose(w.ownerToken.token, {
    actionId: locked,
    input: { rowIds: [idOf(w, "T-one")] },
  });
  expect(refusalCode(answer)).to.equal("blocked");
  expect(answer.text).to.include("cannot be flagged");
}

async function refusesAHiddenValue(): Promise<void> {
  const w = await world();
  const add = await actionId(w.ownerToken.token, SALES_PAGE, "add");
  const answer = await propose(w.ownerToken.token, {
    actionId: add,
    input: {
      values: { label: { $hidden: true }, amount: 1, costPrice: 1 },
    },
  });
  expect(refusalCode(answer)).to.equal("hidden_value");
}

async function archivesTwoRowsOnTheClientS(): Promise<void> {
  const w = await world();
  const chat = await actionTokenOf(w.archiver, "read-write", CHAT_CLIENT);
  const archive = await actionId(chat.token, AGENT_TASKS_PAGE, "archive");
  const rowIds = [idOf(w, "T-one"), idOf(w, "T-two")];
  const preview = await proposed(chat.token, {
    actionId: archive,
    input: { rowIds },
  });
  const outcome = OutcomeAnswer.parse(
    (await execute(chat.token, preview.proposalId)).body,
  );
  expect(outcome.ok).to.equal(true);
  expect(await isArchived(w, rowIds[0] ?? "")).to.equal(true);
  const events = (
    await ListAuditEvents({ tenantId: w.tenant, limit: 50 })
  ).events.filter(
    (event) => event.action === "archive" && rowIds.includes(event.recordId),
  );
  expect(events).to.have.length(2);
  for (const event of events) {
    expect(event.actor.kind).to.equal("agent");
    expect(event.origin).to.include({
      surface: "mcp",
      client: CHAT_CLIENT,
      tokenId: chat.id,
    });
  }
  const undo = await proposed(chat.token, {
    undoOf: outcome.undoRef ?? "",
  });
  expect(
    OutcomeAnswer.parse((await execute(chat.token, undo.proposalId)).body).ok,
  ).to.equal(true);
  expect(await isArchived(w, rowIds[0] ?? "")).to.equal(false);
}

async function refusesASecondExecuteAMadeUp(): Promise<void> {
  const w = await world();
  const archive = await actionId(
    w.ownerToken.token,
    AGENT_TASKS_PAGE,
    "archive",
  );
  const preview = await proposed(w.ownerToken.token, {
    actionId: archive,
    input: { rowIds: [idOf(w, HOSTILE_LABEL)] },
  });
  const ownerB = await actionTokenOf(w.ownerB, "read-write");
  expect(refusalCode(await execute(ownerB.token, preview.proposalId))).to.equal(
    "no_proposal",
  );
  const other = await actionTokenOf(w.archiver, "read-write");
  expect(refusalCode(await execute(other.token, preview.proposalId))).to.equal(
    "no_proposal",
  );
  expect(
    OutcomeAnswer.parse(
      (await execute(w.ownerToken.token, preview.proposalId)).body,
    ).ok,
  ).to.equal(true);
  expect(
    refusalCode(await execute(w.ownerToken.token, preview.proposalId)),
  ).to.equal("used");
  expect(
    refusalCode(await execute(w.ownerToken.token, "0".repeat(32))),
  ).to.equal("no_proposal");
  const restore = await actionId(
    w.ownerToken.token,
    AGENT_TASKS_PAGE,
    "restore",
  );
  await execute(
    w.ownerToken.token,
    (
      await proposed(w.ownerToken.token, {
        actionId: restore,
        input: { rowIds: [idOf(w, HOSTILE_LABEL)] },
      })
    ).proposalId,
  );
}

async function refusesAnExpiredProposal(): Promise<void> {
  const w = await world();
  const archive = await actionId(
    w.ownerToken.token,
    AGENT_TASKS_PAGE,
    "archive",
  );
  const preview = await proposed(w.ownerToken.token, {
    actionId: archive,
    input: { rowIds: [idOf(w, "T-two")] },
  });
  const model = GetModel(McpActionProposalModel, w.tenant);
  const stored = await model.find(preview.proposalId);
  expect(stored).to.not.equal(undefined);
  if (stored !== undefined)
    await model.transition(stored, { expiresAt: new Date(Date.now() - 1) });
  expect(
    refusalCode(await execute(w.ownerToken.token, preview.proposalId)),
  ).to.equal("expired");
}

async function spendsAProposalWhoseRunFails(): Promise<void> {
  const w = await world();
  const flag = await actionId(
    w.ownerToken.token,
    AGENT_TASKS_PAGE,
    "custom:flag",
  );
  const preview = await proposed(w.ownerToken.token, {
    actionId: flag,
    input: {
      rowIds: [idOf(w, "T-one")],
      fields: { reason: FAILING_REASON },
    },
  });
  const failed = await execute(w.ownerToken.token, preview.proposalId);
  expect(OutcomeAnswer.parse(failed.body).ok).to.equal(false);
  expect(
    refusalCode(await execute(w.ownerToken.token, preview.proposalId)),
  ).to.equal("used");
}

async function refusesThe31stExecuteInAnHour(): Promise<void> {
  const w = await world();
  const first = await actionTokenOf(w.lister, "read-write", CHAT_CLIENT);
  const model = GetModel(McpActionProposalModel, w.tenant);
  const now = new Date();
  for (let index = 0; index < EXECUTES_PER_HOUR; index += 1) {
    await model.insert({
      _id: `used-${index}-${now.getTime()}`,
      revision: "r",
      userId: w.lister.userId,
      rateKey: `${CHAT_CLIENT}:${w.lister.userId}`,
      actionId: "x",
      kind: "archive",
      canonicalInput: "{}",
      requests: [],
      preview: {},
      createdAt: now,
      expiresAt: new Date(now.getTime() + HOUR_MS),
      usedAt: now,
      ranAt: now,
    });
  }
  const second = await actionTokenOf(w.lister, "read-write", CHAT_CLIENT);
  expect(second.id).to.not.equal(first.id);
  const flag = await actionId(second.token, AGENT_TASKS_PAGE, "custom:flag");
  const preview = await proposed(second.token, {
    actionId: flag,
    input: { rowIds: [idOf(w, "T-two")], fields: { reason: "limit" } },
  });
  expect(refusalCode(await execute(second.token, preview.proposalId))).to.equal(
    "rate_limited",
  );
}

async function runsACustomActionWithItsDialog(): Promise<void> {
  const w = await world();
  const flag = await actionId(
    w.ownerToken.token,
    AGENT_TASKS_PAGE,
    "custom:flag",
  );
  const row = idOf(w, "T-two");
  const preview = await proposed(w.ownerToken.token, {
    actionId: flag,
    input: { rowIds: [row], fields: { reason: "audit" } },
  });
  expect(
    OutcomeAnswer.parse(
      (await execute(w.ownerToken.token, preview.proposalId)).body,
    ).ok,
  ).to.equal(true);
  const calls = FlagCalls.parse(
    (await createClient().get(`${AGENT_FLAGS_ROUTE}/calls`)).data,
  ).calls;
  expect(
    calls.some(
      (call) => call.ids.includes(row) && call.body.reason === "audit",
    ),
  ).to.equal(true);
  const entries = (
    await ListAuditEvents({ tenantId: w.tenant, limit: 50 })
  ).events.filter(
    (event) => event.action === "action" && event.recordId === row,
  );
  expect(entries).to.have.length.greaterThan(0);
  expect(entries[0]).to.include({ actionId: flag, table: "content" });
  expect(entries[0]?.origin).to.include({
    surface: "mcp",
    tokenId: w.ownerToken.id,
  });
}

async function editsARowPreviewsTheDiffAnd(): Promise<void> {
  const w = await world();
  const edit = await actionId(w.ownerToken.token, SALES_PAGE, "edit");
  const sales = SalesList.parse(
    (await clientOf(w.owner).get(`${SALES_ROUTE}/list?limit=100`)).data,
  ).results;
  const sale = sales.find((row) => row.label === SALES_A[0]?.label);
  const before = sale?.amount;
  const preview = await proposed(w.ownerToken.token, {
    actionId: edit,
    input: { rowIds: [sale?._id ?? ""], values: { amount: 7 } },
  });
  expect(JSON.stringify(preview)).to.include(`"before":${before}`);
  const outcome = OutcomeAnswer.parse(
    (await execute(w.ownerToken.token, preview.proposalId)).body,
  );
  expect(outcome.ok).to.equal(true);
  const undo = await proposed(w.ownerToken.token, {
    undoOf: outcome.undoRef ?? "",
  });
  expect(
    OutcomeAnswer.parse(
      (await execute(w.ownerToken.token, undo.proposalId)).body,
    ).ok,
  ).to.equal(true);
  const after = SalesList.parse(
    (await clientOf(w.owner).get(`${SALES_ROUTE}/list?limit=100`)).data,
  ).results;
  expect(after.find((row) => row._id === sale?._id)?.amount).to.equal(before);
}

async function undoesOnlyTheEditsThatSucceeded(): Promise<void> {
  const w = await world();
  const edit = await actionId(w.ownerToken.token, SALES_PAGE, "edit");
  const stamp = Date.now();
  const labels = [`kept-${stamp}`, `gone-${stamp}`];
  for (const label of labels) {
    await clientOf(w.owner).post(`${SALES_ROUTE}/new`, {
      label,
      amount: 1,
      costPrice: 1,
    });
  }
  const sales = SalesList.parse(
    (await clientOf(w.owner).get(`${SALES_ROUTE}/list?limit=100`)).data,
  ).results;
  const [kept, gone] = labels.map(
    (label) => sales.find((row) => row.label === label)?._id ?? "",
  );
  const preview = await proposed(w.ownerToken.token, {
    actionId: edit,
    input: { rowIds: [kept ?? "", gone ?? ""], values: { amount: 9 } },
  });
  await GetModel(SaleModel, w.tenant).delete(gone ?? "");
  const outcome = OutcomeAnswer.parse(
    (await execute(w.ownerToken.token, preview.proposalId)).body,
  );
  expect(outcome.ok).to.equal(false);
  expect(outcome.undoRef).to.equal(preview.proposalId);
  const undo = await proposed(w.ownerToken.token, {
    undoOf: outcome.undoRef ?? "",
  });
  expect(undo.rows.named.map((row) => row.id)).to.deep.equal([kept]);
  expect(
    OutcomeAnswer.parse(
      (await execute(w.ownerToken.token, undo.proposalId)).body,
    ).ok,
  ).to.equal(true);
  const after = SalesList.parse(
    (await clientOf(w.owner).get(`${SALES_ROUTE}/list?limit=100`)).data,
  ).results;
  expect(after.find((row) => row._id === kept)?.amount).to.equal(1);
}

async function restoresOnlyTheArchivedRows(): Promise<void> {
  const w = await world();
  const archive = await actionId(
    w.ownerToken.token,
    AGENT_TASKS_PAGE,
    "archive",
  );
  const rowIds = [idOf(w, "T-one"), idOf(w, "T-two")];
  const preview = await proposed(w.ownerToken.token, {
    actionId: archive,
    input: { rowIds },
  });
  const outcome = OutcomeAnswer.parse(
    (await execute(w.ownerToken.token, preview.proposalId)).body,
  );
  const model = GetModel(McpActionProposalModel, w.tenant);
  const stored = await model.find(preview.proposalId);
  expect(stored).to.not.equal(undefined);
  if (stored !== undefined) {
    await model.transition(stored, {
      outcome: {
        ok: false,
        results: [
          { rowId: rowIds[0] ?? "", ok: true, status: 200 },
          { rowId: rowIds[1] ?? "", ok: false, status: 403 },
        ],
        undoRef: preview.proposalId,
      },
    });
  }
  const undo = await proposed(w.ownerToken.token, {
    undoOf: outcome.undoRef ?? "",
  });
  expect(undo.rows.named.map((row) => row.id)).to.deep.equal([rowIds[0]]);
  await execute(w.ownerToken.token, undo.proposalId);
  expect(await isArchived(w, rowIds[0] ?? "")).to.equal(false);
  expect(await isArchived(w, rowIds[1] ?? "")).to.equal(true);
  const restore = await actionId(
    w.ownerToken.token,
    AGENT_TASKS_PAGE,
    "restore",
  );
  await execute(
    w.ownerToken.token,
    (
      await proposed(w.ownerToken.token, {
        actionId: restore,
        input: { rowIds: [rowIds[1] ?? ""] },
      })
    ).proposalId,
  );
}

describe("[integration] /dms/mcp dashboard actions: proposals and execute", function () {
  this.timeout(TEST_TIMEOUT_MS);

  before(freshWorld);

  beforeEach(async () => {
    await setAgentActions(true);
  });

  after(async () => {
    await setAgentActions(false);
  });

  describe("proposals", () => {
    it(
      "previews without writing, even for a row whose text tells the agent to run it (fails if propose writes or the row text reaches beyond the preview)",
      previewsWithoutWritingEvenForARow,
    );

    it(
      "gives the same proposal for inputs that differ only in key order (fails if canonical input keeps key order)",
      givesTheSameProposalForInputsThat,
    );

    it("refuses 21 rows (fails if the row cap is not enforced)", refuses21Rows);

    it(
      "refuses an action whose confirm.from dialog is blocked, with its text (fails if a blocked dialog is proposed)",
      refusesAnActionWhoseConfirmFromDialog,
    );

    it(
      "refuses a $hidden value (fails if a hidden value can be proposed)",
      refusesAHiddenValue,
    );
  });

  describe("execute", () => {
    it(
      "archives two rows on the client's own approval and undoes it, recording agent writes with the token id and client (fails if the audit misses the agent, or undo does not restore)",
      archivesTwoRowsOnTheClientS,
    );

    it(
      "refuses a second execute, a made-up id, another tenant's and another member's proposal (fails if a proposal is not single use and bound)",
      refusesASecondExecuteAMadeUp,
    );

    it(
      "refuses an expired proposal (fails if expiry is not checked)",
      refusesAnExpiredProposal,
    );

    it(
      "spends a proposal whose run fails (fails if a failed execute can be repeated)",
      spendsAProposalWhoseRunFails,
    );

    it(
      "refuses the 31st execute in an hour of one token, counting every chat token of the member as one (fails if the limit is per chat token)",
      refusesThe31stExecuteInAnHour,
    );

    it(
      "runs a custom action with its dialog's field and records one audit entry per row naming the action (fails if the field is lost or the entry is missing)",
      runsACustomActionWithItsDialog,
    );

    it(
      "edits a row, previews the diff, and undoes it to the previous value (fails if the diff or the undo is wrong)",
      editsARowPreviewsTheDiffAnd,
    );

    it(
      "offers an undo of an edit with one failed row that writes back only the row that changed (fails if a partly failed run has no undo, or its undo writes the failed row)",
      undoesOnlyTheEditsThatSucceeded,
    );

    it(
      "restores only the rows an archive's outcome records as archived (fails if the undo is drafted from the requests rather than the outcome)",
      restoresOnlyTheArchivedRows,
    );
  });
});
