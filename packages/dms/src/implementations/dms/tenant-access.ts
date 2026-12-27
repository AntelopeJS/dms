import { signalModulesChanged } from "../../store";
import { answerOncePerRequest } from "./request-access";
import {
  internal as interfaceInternal,
  type TenantAccessDenial,
  type TenantAccessGateInfo,
  type TenantAccessResult,
} from "@antelopejs/interface-dms/tenant-access";

const gates: TenantAccessGateInfo[] = [];

export namespace internal {
  export const RegisterTenantAccessGate = {
    register: (info: TenantAccessGateInfo): void => {
      const existingIndex = gates.findIndex((g) => g.id === info.id);
      if (existingIndex >= 0) {
        gates[existingIndex] = info;
      } else {
        gates.push(info);
      }
      gates.sort((a, b) => a.order - b.order);
      signalModulesChanged();
    },
    unregister: (info: TenantAccessGateInfo): void => {
      const index = gates.findIndex((gate) =>
        interfaceInternal.gateIdentity.isSame(gate, info),
      );
      if (index >= 0) gates.splice(index, 1);
      signalModulesChanged();
    },
  };
}

/** The gates registered now, in the order they run. */
export function listTenantAccessGates(): readonly TenantAccessGateInfo[] {
  return gates.slice();
}

async function runGates(
  userId: string | undefined,
  tenantId: string,
): Promise<TenantAccessResult> {
  for (const { gate } of listTenantAccessGates()) {
    const result = await gate(userId, tenantId);
    if (!result.allowed) return result;
  }
  return { allowed: true };
}

export async function CheckTenantAccess(
  userId: string | undefined,
  tenantId: string,
): Promise<TenantAccessResult> {
  return answerOncePerRequest(
    ({ tenantAccess }) => tenantAccess,
    [userId, tenantId],
    () => runGates(userId, tenantId),
    (result) => ({ ...result }),
  );
}

export async function EvaluateTenantAccess(
  userId: string | undefined,
  tenantId: string,
): Promise<TenantAccessDenial[]> {
  const denials: TenantAccessDenial[] = [];

  const registeredGates = gates.slice();
  for (const { id, gate } of registeredGates) {
    const result = await gate(userId, tenantId);
    if (!result.allowed) denials.push({ gateId: id, code: result.code });
  }
  return denials;
}
