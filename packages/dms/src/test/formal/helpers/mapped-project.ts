import { ImplementInterface } from "@antelopejs/interface-core";
import * as Builder from "@antelopejs/interface-dms-builder";
import * as implementation from "../../../implementations/dms-builder";
import {
  setCatalogConnectionsForTests,
  setModuleReloadForTests,
} from "../../../implementations/dms-builder/engine";
import {
  createFixture,
  destroyFixture,
  snapshotFixture,
} from "../../unit/builder/harness";
import {
  CONNECTION,
  ERP_CONNECTION,
  mapOrders as mapOrderResource,
  type MappedOrders,
} from "../../unit/builder/helpers/mapped-orders";
import { readTree } from "./project-tree";
import { MODULE } from "../../unit/builder/mapped-database";
import { reloadedAtOnce } from "../../unit/builder/reload-stub";

/** A project that maps `erp.orders` from a connected database, restorable to the state right after the mapping. */
export interface MappedProject {
  /** What the mapping wrote. */
  orders: MappedOrders;
  /** Puts the project back as the mapping left it. */
  restore(): void;
  /** Every file of the project's sources, by relative path, with its text. */
  files(): Map<string, string>;
  /** Ends the project and the stubs it set. */
  destroy(): void;
}

/**
 * Connects the database whose rows hold the canary values, analyses it, maps `erp.orders` and
 * keeps that state to return to.
 */
export async function mapOrders(): Promise<MappedProject> {
  ImplementInterface(Builder, implementation);
  let fixture = createFixture({ modules: [MODULE] });
  setCatalogConnectionsForTests({ [CONNECTION]: ERP_CONNECTION });
  setModuleReloadForTests(reloadedAtOnce);
  const orders = await mapOrderResource();
  snapshotFixture();
  return {
    orders,
    restore() {
      fixture = createFixture({ modules: [MODULE], fromSnapshot: true });
    },
    files: () => readTree(fixture.root),
    destroy() {
      setCatalogConnectionsForTests();
      setModuleReloadForTests();
      destroyFixture();
    },
  };
}
