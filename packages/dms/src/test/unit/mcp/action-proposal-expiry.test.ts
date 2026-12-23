import { GetModel } from "@antelopejs/interface-database-decorators";
import type { StoredAuditEvent } from "@antelopejs/interface-dms/audit-trail";
import { UserModel } from "@antelopejs/interface-dms/auth/db";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { TenantModel } from "@antelopejs/interface-dms/db";
import { expect } from "chai";
import { runSweepExpiredProposals } from "../../../crons";
import {
  AuditEventModel,
  ERASED_AUDIT_ACTOR_ID,
  type McpActionProposal,
  McpActionProposalModel,
} from "../../../db";

const MINUTE_MS = 60 * 1000;
const TABLE = "expiry_tasks";
const ACTION_ID = `/expiry#${TABLE}#archive`;
const CLIENT = "expiry-agent";
const TOKEN_ID = "expiry-token";
const MEMBER_NAME = "Expiry Member";
const GONE_USER_ID = "expiry-gone-user";
const OTHER_TENANT_ID = "expiry-other-tenant";
const GONE_TENANT_ID = "expiry-gone-tenant";

function proposal(
  id: string,
  userId: string,
  expiresAt: Date,
  patch: Partial<McpActionProposal> = {},
): Partial<McpActionProposal> {
  return {
    _id: id,
    revision: "r",
    userId,
    tokenId: TOKEN_ID,
    client: CLIENT,
    rateKey: `token:${TOKEN_ID}`,
    actionId: ACTION_ID,
    kind: "archive",
    canonicalInput: `{"id":"${id}"}`,
    requests: [{ method: "POST", path: "/archive", rowIds: [`${id}-row`] }],
    preview: {},
    createdAt: new Date(expiresAt.getTime() - 10 * MINUTE_MS),
    expiresAt,
    ...patch,
  };
}

async function eventsOf(
  proposalId: string,
  tenantId = DEFAULT_TENANT_ID,
): Promise<StoredAuditEvent[]> {
  const { events } = await new AuditEventModel(tenantId).page({
    tenantId,
    table: TABLE,
    recordId: `${proposalId}-row`,
    limit: 10,
  });
  return events;
}

describe("[unit] mcp action proposals — the expiry sweep", () => {
  const now = new Date();
  const expiredAt = new Date(now.getTime() - 2 * MINUTE_MS);
  const model = () => GetModel(McpActionProposalModel, DEFAULT_TENANT_ID);
  let memberId = "";

  before(async () => {
    const [id] = await GetModel(UserModel).insert({
      email: "expiry-member@example.test",
      name: MEMBER_NAME,
    });
    memberId = String(id);
    await model().insert([
      proposal("sweep-expired", memberId, expiredAt),
      proposal("sweep-gone-member", GONE_USER_ID, expiredAt),
      proposal("sweep-live", memberId, new Date(now.getTime() + MINUTE_MS)),
      proposal("sweep-just-expired", memberId, new Date(now.getTime() - 1000)),
      proposal("sweep-spent", memberId, expiredAt, { usedAt: expiredAt }),
    ]);
    await GetModel(TenantModel).table.insert({ _id: OTHER_TENANT_ID }).run();
    await GetModel(McpActionProposalModel, OTHER_TENANT_ID).insert([
      proposal("sweep-other-tenant", memberId, expiredAt),
    ]);
    await GetModel(McpActionProposalModel, GONE_TENANT_ID).insert([
      proposal("sweep-gone-tenant", memberId, expiredAt),
    ]);
    await runSweepExpiredProposals(now);
  });

  it("records one expired event for a proposal nobody ran, dated when it expired and naming the member's agent (fails if an unexecuted proposal leaves no trace)", async () => {
    const events = await eventsOf("sweep-expired");

    expect(events).to.have.length(1);
    expect(events[0]).to.deep.include({
      action: "action",
      actionId: ACTION_ID,
      outcome: "expired",
      at: expiredAt,
    });
    expect(events[0].actor).to.deep.equal({
      kind: "agent",
      id: memberId,
      name: MEMBER_NAME,
    });
    expect(events[0].origin).to.deep.equal({
      surface: "mcp",
      client: CLIENT,
      tokenId: TOKEN_ID,
    });
    expect((await model().find("sweep-expired"))?.outcome).to.deep.equal({
      ok: false,
      code: "expired",
    });
  });

  it("records an expired proposal once, however often the sweep runs (fails if a second sweep records it again)", async () => {
    await runSweepExpiredProposals(now);

    expect(await eventsOf("sweep-expired")).to.have.length(1);
  });

  it("records an expired proposal in the trail of its own workspace, and none for a workspace that was deleted (fails if the sweep covers one workspace alone or writes to a purged trail)", async () => {
    expect(
      await eventsOf("sweep-other-tenant", OTHER_TENANT_ID),
    ).to.have.length(1);
    expect(await eventsOf("sweep-other-tenant")).to.have.length(0);
    expect(await eventsOf("sweep-gone-tenant", GONE_TENANT_ID)).to.have.length(
      0,
    );
  });

  it("leaves a live proposal, one expired under a minute ago and one already spent unrecorded (fails if the sweep records a proposal still open, still running or already recorded)", async () => {
    expect(await eventsOf("sweep-live")).to.have.length(0);
    expect(await eventsOf("sweep-just-expired")).to.have.length(0);
    expect((await model().find("sweep-just-expired"))?.usedAt).to.equal(
      undefined,
    );
    expect(await eventsOf("sweep-spent")).to.have.length(0);
    expect((await model().find("sweep-live"))?.usedAt).to.equal(undefined);
  });

  it("names the erased member, without their token and client, for a proposal whose member was deleted (fails if the sweep writes what names a deleted member back into the trail)", async () => {
    const [event] = await eventsOf("sweep-gone-member");

    expect(event?.actor).to.deep.equal({
      kind: "agent",
      id: ERASED_AUDIT_ACTOR_ID,
      name: "",
    });
    expect(event?.origin).to.deep.equal({ surface: "mcp" });
  });
});
