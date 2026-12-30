import {
  GetResponsibleModule,
  type InterfaceConnection,
} from "@antelopejs/interface-core";
import { internal } from "@antelopejs/interface-core/internal";

const CATALOG_INTERFACE = "@antelopejs/interface-database-catalog";
const OWN_MODULE = GetResponsibleModule() ?? "";

function declare(declared: InterfaceConnection[]): void {
  internal.interfaceConnections[OWN_MODULE] ??= {};
  internal.interfaceConnections[OWN_MODULE][CATALOG_INTERFACE] = declared;
}

/** Declares `connections` on the DMS's own catalog interface for each test and restores the prior entry after. */
export function useCatalogConnections(
  connections: readonly InterfaceConnection[],
): void {
  let kept: InterfaceConnection[] | undefined;

  beforeEach(() => {
    kept = internal.interfaceConnections[OWN_MODULE]?.[CATALOG_INTERFACE];
    declare([...connections]);
  });

  afterEach(() => {
    if (kept === undefined) {
      delete internal.interfaceConnections[OWN_MODULE]?.[CATALOG_INTERFACE];
    } else {
      declare(kept);
    }
  });
}
