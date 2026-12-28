import { setTimeout } from "node:timers/promises";
import { Hook, RegisterHook } from "@antelopejs/interface-dms/hooks";
import { registerMemberNotes } from "./member-notes";
import "./export-routes";
import "./workspace-routes";

const HOLD_MS = Number(process.env.REPLICA_HOST_HOLD_MS);

/** An address whose first two invitations each read that it has none before either is stored. */
export const INVITED_TWICE_AT_ONCE = "twice-at-once@replica-host.test";
const INVITED_AT_ONCE = 2;

function holdInvitationsUntilBothRead(): void {
  const { promise: bothRead, resolve: release } =
    Promise.withResolvers<undefined>();
  let arrived = 0;
  RegisterHook(Hook.INVITE_BEING_CREATED, async ({ email }) => {
    if (email !== INVITED_TWICE_AT_ONCE) return;
    arrived += 1;
    if (arrived === INVITED_AT_ONCE) release(undefined);
    await bothRead;
  });
}

/**
 * Stands in for a slow first provisioning in a replica process: it announces
 * itself on stdout, for the test that spawned the process to read. It also
 * stands in for a module that keeps data about members, and holds the
 * invitations of {@link INVITED_TWICE_AT_ONCE}.
 */
export function construct(): void {
  registerMemberNotes();
  holdInvitationsUntilBothRead();
  RegisterHook(Hook.TENANT_BEING_PROVISIONED, async ({ tenantId }) => {
    process.stdout.write(`replica-host provisioning ${tenantId}\n`);
    await setTimeout(HOLD_MS);
    process.stdout.write(`replica-host provisioned ${tenantId}\n`);
    return undefined;
  });
}
