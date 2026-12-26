import { setTimeout } from "node:timers/promises";
import {
  Context,
  Controller,
  Post,
  type RequestContext,
} from "@antelopejs/interface-api";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { TenantMemberModel } from "@antelopejs/interface-dms/db";
import { ExecuteHooks, Hook } from "@antelopejs/interface-dms/hooks";
import { retireStoppedTenantLifecycleAttempts } from "@antelopejs/interface-dms/tenant-lifecycle";
import { changeTenantMembers } from "@antelopejs/interface-dms/tenant-members";

function queryOf({ url }: RequestContext, name: string): string {
  return url.searchParams.get(name) ?? "";
}

/** Makes a replica write and delete in a workspace when a test asks it to. */
export class ReplicaWorkspaceController extends Controller("replica") {
  /** A member leaves, their write taking `holdMs` once admitted. */
  @Post("leave")
  async leave(@Context() context: RequestContext): Promise<{ left: true }> {
    const tenantId = queryOf(context, "tenantId");
    await changeTenantMembers(tenantId, async () => ({
      changes: [],
      write: async () => {
        process.stdout.write("replica-host leaving\n");
        await setTimeout(Number(queryOf(context, "holdMs")));
        const members = GetModel(TenantMemberModel, tenantId);
        await members.delete(queryOf(context, "memberId"));
      },
    }));
    return { left: true };
  }

  @Post("retire-stopped")
  async retireStopped(
    @Context() context: RequestContext,
  ): Promise<{ retired: true }> {
    await retireStoppedTenantLifecycleAttempts(queryOf(context, "tenantId"));
    return { retired: true };
  }

  @Post("delete-workspace")
  async deleteWorkspace(
    @Context() context: RequestContext,
  ): Promise<{ deleted: boolean }> {
    try {
      await ExecuteHooks(Hook.TENANT_DELETED, queryOf(context, "tenantId"));
      return { deleted: true };
    } catch {
      return { deleted: false };
    }
  }
}
