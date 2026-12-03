import { isString } from "../../../../dms-core/app/utils/type-check";
import { isOptionalString, isRecord } from "./recordGuards";

/** A workspace of the mockup's SaaS mode: one of `fixtures.tenants` of the spec. */
export interface MockupTenant {
  id: string;
  name: string;
  plan?: string;
}

function isTenant(value: unknown): value is MockupTenant {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isString(value.name) &&
    isOptionalString(value.plan)
  );
}

/** Whether `value` is a list of tenants, each read. */
export function isMockupTenants(value: unknown): value is MockupTenant[] {
  return Array.isArray(value) && value.every(isTenant);
}
