import { GetModel } from "@antelopejs/interface-database-decorators";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { expect } from "chai";
import { runPurgeExpiredProposals } from "../../../crons";
import {
  type McpActionProposal,
  McpActionProposalModel,
  PROPOSAL_UNDO_WINDOW_MS,
} from "../../../db";

const MINUTE_MS = 60 * 1000;
const RATE_KEY = "token:proposals-unit";
const USER_ID = "proposals-unit-user";
const ACTION_ID = "/tasks#content#archive";
const INPUT = '{"rowIds":["a"]}';

function proposal(
  id: string,
  expiresAt: Date,
  patch: Partial<McpActionProposal> = {},
): Partial<McpActionProposal> {
  return {
    _id: id,
    revision: "r",
    userId: USER_ID,
    rateKey: RATE_KEY,
    actionId: ACTION_ID,
    kind: "archive",
    canonicalInput: INPUT,
    requests: [],
    preview: {},
    createdAt: new Date(expiresAt.getTime() - 10 * MINUTE_MS),
    expiresAt,
    ...patch,
  };
}

async function storedIds(): Promise<string[]> {
  const model = GetModel(McpActionProposalModel, DEFAULT_TENANT_ID);
  const ids = ["past-undo", "within-undo", "live", "used", "other-input"];
  const found = await Promise.all(ids.map((id) => model.find(id)));
  return found.flatMap((row) => (row === undefined ? [] : [row._id]));
}

describe("[unit] mcp action proposals — open lookup and purge", () => {
  const now = new Date();
  const model = () => GetModel(McpActionProposalModel, DEFAULT_TENANT_ID);

  before(async () => {
    const later = new Date(now.getTime() + 5 * MINUTE_MS);
    await model().insert(
      proposal(
        "past-undo",
        new Date(now.getTime() - PROPOSAL_UNDO_WINDOW_MS - MINUTE_MS),
      ),
    );
    await model().insert(
      proposal("within-undo", new Date(now.getTime() - MINUTE_MS)),
    );
    await model().insert(proposal("used", later, { usedAt: now }));
    await model().insert(
      proposal("other-input", later, { canonicalInput: "{}" }),
    );
    await model().insert(proposal("live", later));
  });

  it("finds the one proposal still open for the member, action and input (fails if a used, expired or other input's proposal is reused)", async () => {
    const open = await model().findOpen(
      {
        rateKey: RATE_KEY,
        userId: USER_ID,
        actionId: ACTION_ID,
        canonicalInput: INPUT,
      },
      now,
    );

    expect(open?._id).to.equal("live");
  });

  it("deletes the proposals expired past their undo window in the nightly purge, and keeps the rest (fails if expired proposals pile up or an undoable one is lost)", async () => {
    await runPurgeExpiredProposals(now);

    expect((await storedIds()).sort()).to.deep.equal([
      "live",
      "other-input",
      "used",
      "within-undo",
    ]);
  });

  it("deletes the expired proposals of a workspace that was deleted (fails if the purge visits the stored workspaces alone, which keeps a member's input forever)", async () => {
    const gone = GetModel(McpActionProposalModel, "proposals-unit-gone-tenant");
    const expiresAt = new Date(now.getTime() - 2 * PROPOSAL_UNDO_WINDOW_MS);
    await gone.insert([proposal("gone-tenant", expiresAt)]);

    await runPurgeExpiredProposals(now);

    expect(await gone.find("gone-tenant")).to.equal(undefined);
  });
});
