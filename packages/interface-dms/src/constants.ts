/** Schema of the tables that exist once for the whole backend. */
export const CORE_SCHEMA_NAME = "dms-core";
/** Schema of the tables that exist once per tenant. */
export const TENANT_SCHEMA_NAME = "dms-tenant";

/**
 * The tenant the DMS creates on its first start. A request with no verified
 * credential resolves to it, and a single-tenant project has no other.
 */
export const DEFAULT_TENANT_ID = "default";
/** Name the DMS gives that tenant when it creates it. */
export const DEFAULT_TENANT_NAME = "Default";
