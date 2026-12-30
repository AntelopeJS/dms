import { randomUUID } from "node:crypto";
import { GetModuleContext } from "@antelopejs/interface-core/modules";
import { ChartLine } from "@antelopejs/interface-dms/base/chart";
import { registerRealtimeMutationListener } from "@antelopejs/interface-dms/base/table-view";
import { Hook, RegisterHook } from "@antelopejs/interface-dms/hooks";
import { RegisterPageExtension } from "@antelopejs/interface-dms/page";

import {
  RELOAD_HOST_EXTENSION_KEY,
  RELOAD_HOST_EXTENSION_TOPIC,
  RELOAD_HOST_LOCATION,
  RELOAD_HOST_TENANT,
  type ReloadHostCallSource,
  reloadHostProbe,
} from "../helpers/reload-host";

const generation = randomUUID();
let databaseInitialized = false;
let started = false;

function record(source: ReloadHostCallSource): void {
  reloadHostProbe().calls.push({ generation, source });
}

function extendPages(): void {
  for (const targetPageId of reloadHostProbe().extendedPages) {
    class ReloadHostExtension {
      static [RELOAD_HOST_EXTENSION_KEY] = ChartLine({
        realtimeTopic: RELOAD_HOST_EXTENSION_TOPIC,
      }).meta({ name: "Injected trend" });
    }
    RegisterPageExtension(targetPageId)(ReloadHostExtension);
  }
}

/**
 * Registers the way a consumer module does, from `construct()`, and releases
 * nothing on the way out: taking down what a departing generation registered
 * is the registries' job, not each consumer's.
 */
export function construct(): void {
  const probe = reloadHostProbe();
  probe.generations.push(generation);
  probe.owners.push(GetModuleContext()?.owner ?? generation);
  RegisterHook(Hook.MEMBER_BEING_ADDED, (payload) => {
    if (payload.tenantId === RELOAD_HOST_TENANT) record("hook");
    return undefined;
  });
  RegisterHook(Hook.DATABASE_INITIALIZED, () => {
    databaseInitialized = true;
    record("database-initialized");
    return undefined;
  });
  RegisterHook(Hook.TENANT_BEING_PROVISIONED, ({ tenantId, userId }) => {
    probe.provisioned.push({
      tenantId,
      userId,
      afterDatabaseInitialized: databaseInitialized,
      afterStart: started,
    });
    return undefined;
  });
  registerRealtimeMutationListener((context) => {
    if (context.controllerLocation === RELOAD_HOST_LOCATION) record("listener");
  });
  extendPages();
}

export function start(): void {
  started = true;
}
