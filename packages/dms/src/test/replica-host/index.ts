import { setTimeout } from "node:timers/promises";
import { Hook, RegisterHook } from "@antelopejs/interface-dms/hooks";
import { registerMemberNotes } from "./member-notes";
import "./export-routes";
import "./workspace-routes";

const HOLD_MS = Number(process.env.REPLICA_HOST_HOLD_MS);

/**
 * Stands in for a slow first provisioning in a replica process: it announces
 * itself on stdout, for the test that spawned the process to read. It also
 * stands in for a module that keeps data about members.
 */
export function construct(): void {
  registerMemberNotes();
  RegisterHook(Hook.TENANT_BEING_PROVISIONED, async ({ tenantId }) => {
    process.stdout.write(`replica-host provisioning ${tenantId}\n`);
    await setTimeout(HOLD_MS);
    process.stdout.write(`replica-host provisioned ${tenantId}\n`);
    return undefined;
  });
}
