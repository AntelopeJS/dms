import { expect } from "chai";
import { actionTokenOf } from "../helpers/action-tools";
import {
  actionId,
  CHAT_CLIENT,
  execute,
  freshWorld,
  HTTP_OK,
  OutcomeAnswer,
  proposed,
  SalesList,
  TEST_TIMEOUT_MS,
} from "../helpers/action-world";
import { clientOf, SALES_PAGE, SALES_ROUTE } from "../helpers/data-tools";

async function keepsTheRowsThatRanBeforeALostRequest(): Promise<void> {
  const w = await freshWorld();
  const { token } = await actionTokenOf(w.owner, "read-write", CHAT_CLIENT);
  const edit = await actionId(token, SALES_PAGE, "edit");
  const client = clientOf(w.owner);
  const sales = async () =>
    SalesList.parse((await client.get(`${SALES_ROUTE}/list?limit=100`)).data)
      .results;
  const [first, second] = await sales();
  const rowIds = [first?._id ?? "", second?._id ?? ""];
  const preview = await proposed(token, {
    actionId: edit,
    input: { rowIds, values: { amount: 4242 } },
  });
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    if (init?.method === "PUT" && String(input).includes(rowIds[1] ?? "")) {
      throw new Error("socket hang up");
    }
    return realFetch(input, init);
  };
  const answer = await execute(token, preview.proposalId).finally(() => {
    globalThis.fetch = realFetch;
  });
  const outcome = OutcomeAnswer.parse(answer.body);

  expect(outcome).to.deep.include({
    ok: false,
    code: "request_failed",
    results: [{ rowId: rowIds[0], ok: true, status: HTTP_OK }],
  });
  const undo = await proposed(token, {
    undoOf: outcome.undoRef ?? "",
  });
  expect(undo.rows.named.map(({ id }) => id)).to.deep.equal([rowIds[0]]);
  await execute(token, undo.proposalId);
  const restored = (await sales()).find((row) => row._id === rowIds[0]);
  expect(restored?.amount).to.equal(first?.amount);
}

describe("[integration] /dms/mcp dashboard actions: a request that gets no answer", function () {
  this.timeout(TEST_TIMEOUT_MS);

  it(
    "keeps the results of the rows that ran before a request got no answer, and undoes them (fails when the lost request takes the others' results and the undo with it)",
    keepsTheRowsThatRanBeforeALostRequest,
  );
});
