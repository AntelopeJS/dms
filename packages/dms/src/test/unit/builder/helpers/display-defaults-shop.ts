import type {
  MappedField,
  MappedResource,
  MapResourcesInput,
} from "@antelopejs/interface-dms-builder";
import { AnalyseDatabase } from "../../../../implementations/dms-builder";
import { Profiled } from "../analysis-catalog";
import { expectOk } from "../harness";
import { MODULE } from "../mapped-database";
import { finished } from "./analysis-job";
import { moduleFile, openShopCatalog, removeCatalog } from "./mapped-catalog";
import { ordersInput, SHOP } from "./shop-orders";

export { moduleFile, removeCatalog as closeShop };

/** Set `down` to make the shop's profile fail for the rest of the test. */
export const profiles = { down: false };

const PROFILES = new Map([
  [
    "shop.customers",
    Profiled("shop.customers", 4, { name: { traits: ["label-candidate"] } }),
  ],
  [
    "shop.orders",
    Profiled("shop.orders", 10, {
      reference: { traits: ["label-candidate"] },
      status: {
        traits: ["enum-like"],
        categories: { paid: 5, pending: 3, cancelled: 2 },
      },
    }),
  ],
]);

/** What an assistant sends when its example shows no `display` and no `tabs`. */
export function bareInput(
  overrides: Partial<MappedResource> = {},
  total: Partial<MappedField> = {},
): MapResourcesInput {
  return ordersInput({
    fields: [
      { column: "reference" },
      { column: "customer_id", relation: "shop.customers", label: "Customer" },
      { column: "status", filterable: true },
      { column: "total", ...total },
    ],
    tabs: undefined,
    ...overrides,
  });
}

/** Runs an analysis of the shop connection and waits for it to settle. */
export async function analysed(): Promise<void> {
  await finished(
    expectOk(
      await AnalyseDatabase({ connection: "shop", module: MODULE }),
      "AnalyseDatabase",
    ),
  );
}

/** A fresh app, and a shop connection whose profiles come from `profiles`. */
export function openShop(): void {
  profiles.down = false;
  openShopCatalog(
    () => SHOP,
    async (request) => {
      if (profiles.down) {
        throw new Error("the profile timed out");
      }
      const profile = PROFILES.get(request.relation);
      if (!profile) {
        throw new Error(`no profile of ${request.relation}`);
      }
      return profile;
    },
  );
}
