import type {
  MappedField,
  MappedResource,
  MapResourcesInput,
} from "@antelopejs/interface-dms-builder";
import type { RelationDescription } from "@antelopejs/interface-database-catalog";
import { MODULE } from "../mapped-database";
import {
  mappedRelation,
  openShopCatalog,
  removeCatalog,
} from "./mapped-catalog";
import { SHOP } from "./shop-orders";

export { removeCatalog as closeShop };

let described = SHOP;

/** Makes the shop connection describe these relations until the next `openShop`. */
export function describeShopAs(relations: RelationDescription[]): void {
  described = relations;
}

export function customers(
  overrides: Partial<MappedResource> = {},
): MappedResource {
  return {
    relation: "shop.customers",
    label: "name",
    tableView: true,
    writable: false,
    fields: [{ column: "name" }],
    ...overrides,
  };
}

export function orders(fields: MappedField[]): MappedResource {
  return {
    relation: "shop.orders",
    label: "reference",
    tableView: true,
    writable: false,
    fields,
  };
}

export function inputOf(...resources: MappedResource[]): MapResourcesInput {
  return { module: MODULE, connection: "shop", resources };
}

export const LEFT_OUT: MappedField[] = [
  { column: "reference" },
  { column: "customer_id", relation: "shop.customers" },
  { column: "status" },
];

export async function labelsOfOrders(): Promise<Record<string, string>> {
  const entry = await mappedRelation("shop.orders");
  return Object.fromEntries(
    entry.resource.fields.map((field) => [field.column, field.label.value]),
  );
}

/** A fresh app and a shop connection whose profile always times out. */
export function openShop(): void {
  described = SHOP;
  openShopCatalog(
    () => described,
    async () => {
      throw new Error("the profile timed out");
    },
  );
}
