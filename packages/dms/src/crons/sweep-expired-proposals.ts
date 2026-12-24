import { runAsCron } from "@antelopejs/interface-dms/audit-trail";
import { Logging } from "@antelopejs/interface-core/logging";
import { CROSS_INSTANCE } from "@antelopejs/interface-database";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { UserModel } from "@antelopejs/interface-dms/auth/db";
import cron, { type ScheduledTask } from "node-cron";
import {
  AuditEventModel,
  ERASED_AUDIT_ACTOR_ID,
  forEachTenantId,
  type McpActionProposal,
  McpActionProposalModel,
  type Proposer,
  unrunEventsOf,
} from "../db";

export const SWEEP_EXPIRED_PROPOSALS_CRON_NAME = "sweep-expired-proposals";

const SWEEP_EXPIRED_PROPOSALS_SCHEDULE = "*/5 * * * *";
/**
 * How long after its expiry a proposal is left to `execute_action`, which may
 * still run one the member accepted just before it expired.
 */
const EXPIRY_GRACE_MS = 60 * 1000;

/**
 * The member who proposed `proposal`, or the erased member once their account
 * is gone, without the token and client that would name them.
 */
async function proposerOf(
  tenantId: string,
  proposal: McpActionProposal,
): Promise<Proposer> {
  const user = await GetModel(UserModel).get(proposal.userId);
  if (!user)
    return { tenantId, user: { _id: ERASED_AUDIT_ACTOR_ID, name: "" } };
  const proposer: Proposer = {
    tenantId,
    user: { _id: user._id, name: user.name },
  };
  if (proposal.client !== undefined) proposer.client = proposal.client;
  if (proposal.tokenId !== undefined) proposer.tokenId = proposal.tokenId;
  return proposer;
}

async function sweepTenant(
  tenantId: string,
  now: Date,
  before: Date,
): Promise<void> {
  const model = GetModel(McpActionProposalModel, tenantId);
  for (const proposal of await model.expiredUnspent(before)) {
    const spent = await model.transition(proposal, {
      usedAt: now,
      outcome: { ok: false, code: "expired" },
    });
    if (!spent) continue;
    await new AuditEventModel(tenantId).appendAll(
      unrunEventsOf(
        await proposerOf(tenantId, proposal),
        proposal,
        "expired",
        proposal.expiresAt,
      ),
    );
  }
}

/**
 * Spends, in every tenant, the agent action proposals that expired a minute
 * ago or more without being run or answered, and records each in the audit
 * trail as `expired`, dated when it expired. A proposal `execute_action` spent first is left to
 * the event it recorded.
 */
export async function runSweepExpiredProposals(
  now = new Date(),
): Promise<void> {
  const before = new Date(now.getTime() - EXPIRY_GRACE_MS);
  const due = await GetModel(
    McpActionProposalModel,
    CROSS_INSTANCE,
  ).tenantsWithExpiredUnspent(before);
  if (due.size === 0) return;
  await forEachTenantId(async (tenantId) => {
    if (due.has(tenantId)) await sweepTenant(tenantId, now, before);
  });
}

export function scheduleSweepExpiredProposals(): ScheduledTask {
  return cron.schedule(SWEEP_EXPIRED_PROPOSALS_SCHEDULE, () => {
    void runAsCron(
      SWEEP_EXPIRED_PROPOSALS_CRON_NAME,
      runSweepExpiredProposals,
    ).catch((error: unknown) => {
      Logging.Error(
        `Cron '${SWEEP_EXPIRED_PROPOSALS_CRON_NAME}' failed:`,
        error,
      );
    });
  });
}
