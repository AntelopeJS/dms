import { randomUUID } from "node:crypto";
import { assert } from "@antelopejs/interface-api-util";
import { BasicDataModel } from "@antelopejs/interface-database-decorators";
import {
  TenantLifecycle,
  tenantLifecycleTableName,
} from "./tenantLifecycle.table";

const LIFECYCLE_ID = "membership-and-invites";
const HTTP_CONFLICT = 409;

/**
 * What a write is refused with while a barrier is held on its workspace.
 *
 * @internal
 */
export const ADMISSION_PAUSED = "$dms.refusals.tenant.admission_paused";

/**
 * Admissions never expire while the process that took them runs; deletion
 * cannot overtake a suspended producer.
 *
 * @internal
 */
export class TenantLifecycleModel extends BasicDataModel(
  TenantLifecycle,
  tenantLifecycleTableName,
) {
  /** Initializes once; an existing closed row is never replaced or reopened. */
  async state(tenantId: string): Promise<TenantLifecycle> {
    const existing = await this.existing(tenantId);
    if (existing) return existing;
    const id = `${LIFECYCLE_ID}:${tenantId}`;
    let failure: unknown;
    try {
      await this.insert({
        _id: id,
        revision: randomUUID(),
        closed: false,
        activeAttemptIds: [],
      });
    } catch (error) {
      failure = error;
    }
    const current = await this.get(id);
    if (!current)
      throw (
        failure ?? new Error("Tenant lifecycle initialization indeterminate")
      );
    return current;
  }

  private async transition(
    state: TenantLifecycle,
    patch: Partial<TenantLifecycle>,
  ): Promise<boolean> {
    const outcome = await this.table
      .atomicMutation(state._id, {
        type: "update",
        revisionField: "revision",
        expectedRevision: state.revision,
        nextRevision: randomUUID(),
        patch,
      })
      .run();
    if (outcome === "unknown")
      throw new Error("Tenant lifecycle transition indeterminate");
    return outcome === "applied";
  }

  /** Only a confirmed admission permits effects; unknown outcomes fail closed. */
  async admit(tenantId: string, attemptId: string): Promise<void> {
    while (true) {
      const state = await this.state(tenantId);
      if (state.closed) throw new Error("Tenant lifecycle admission is closed");
      assert(!state.barrierId, HTTP_CONFLICT, ADMISSION_PAUSED);
      if (
        await this.transition(state, {
          activeAttemptIds: [...state.activeAttemptIds, attemptId],
        })
      )
        return;
    }
  }

  /** One CAS only: a delayed caller must not acquire against a newer revision. */
  async pause(
    tenantId: string,
    barrierId: string,
    expectedRevision: string,
  ): Promise<boolean> {
    if (!barrierId)
      throw new Error("Tenant lifecycle barrier requires an identity");
    const state = await this.state(tenantId);
    if (state.closed || state.barrierId || state.revision !== expectedRevision)
      return false;
    return this.transition(state, { barrierId });
  }

  /** Also revokes an in-flight acquisition when no barrier has landed yet. */
  async resume(tenantId: string, barrierId: string): Promise<boolean> {
    if (!barrierId)
      throw new Error("Tenant lifecycle barrier requires an identity");
    while (true) {
      const state = await this.state(tenantId);
      if (state.closed || (state.barrierId && state.barrierId !== barrierId))
        return false;
      if (await this.transition(state, { barrierId: null })) return true;
    }
  }

  /**
   * Called only by the invocation that has finished every awaited producer
   * effect, or by an operator who knows its effects are over. False when no
   * row holds the attempt; it never initializes a row.
   */
  async finish(tenantId: string, attemptId: string): Promise<boolean> {
    while (true) {
      const state = await this.existing(tenantId);
      if (!state?.activeAttemptIds.includes(attemptId)) return false;
      const activeAttemptIds = state.activeAttemptIds.filter(
        (id) => id !== attemptId,
      );
      if (await this.transition(state, { activeAttemptIds })) return true;
    }
  }

  /** Closes permanently before testing quiescence; active or uncertain work blocks deletion. */
  async close(tenantId: string): Promise<void> {
    while (true) {
      const state = await this.state(tenantId);
      if (!state.closed) {
        if (!(await this.transition(state, { closed: true }))) continue;
      }
      const current = await this.state(tenantId);
      if (!current.closed || current.activeAttemptIds.length) {
        throw new Error(
          "Tenant lifecycle deletion blocked by active or indeterminate attempts",
        );
      }
      return;
    }
  }

  /**
   * Gives `writeId` the turn, when `previous` still has it. The turn admits
   * nothing: a write to the workspace holds an admission too.
   *
   * @returns Whether `writeId` has the turn
   */
  async takeTurn(
    tenantId: string,
    turn: MembershipTurn,
    writeId: string,
    previous: string | null,
  ): Promise<boolean> {
    const state = await this.state(tenantId);
    if ((state[turn] ?? null) !== previous) return false;
    return this.transition(state, turnPatch(turn, writeId));
  }

  /** Ends the turn of `writeId`, unless another write took it over. */
  async endTurn(
    tenantId: string,
    turn: MembershipTurn,
    writeId: string,
  ): Promise<void> {
    while (true) {
      const state = await this.state(tenantId);
      if (state[turn] !== writeId) return;
      if (await this.transition(state, turnPatch(turn, null))) return;
    }
  }

  /** The tenant's row, without initializing one. */
  private async existing(
    tenantId: string,
  ): Promise<TenantLifecycle | undefined> {
    return this.get(`${LIFECYCLE_ID}:${tenantId}`);
  }
}

/**
 * The turns a workspace gives to one membership write at a time, by the field
 * that names the write whose turn it is.
 *
 * @internal
 */
export type MembershipTurn =
  | "memberAddId"
  | "membershipEditId"
  | "ownerChangeId";

function turnPatch(
  turn: MembershipTurn,
  writeId: string | null,
): Partial<TenantLifecycle> {
  const patch: Partial<TenantLifecycle> = {};
  patch[turn] = writeId;
  return patch;
}
