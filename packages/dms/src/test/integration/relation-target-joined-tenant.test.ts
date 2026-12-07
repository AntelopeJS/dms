import { GetModel } from "@antelopejs/interface-database-decorators";
import { expect } from "chai";
import { z } from "zod";
import { TEST_TIMEOUT_MS } from "../helpers/action-world";
import {
  clientOf,
  freshTenantId,
  newMember,
  type Person,
} from "../helpers/data-tools";
import { resetDatabase } from "../helpers/db";
import { ReceiptModel, RefundModel, ShopModel } from "../sales-host/receipts";

const RECEIPTS_ROUTE = "/api/data-tools-test/receipts";
const REFUNDS_ROUTE = "/api/data-tools-test/refunds";
const SHOP = "zq-shop-name";

const ShopName = z.string().nullable();
const Receipts = z.object({
  results: z.array(z.object({ shopName: ShopName })),
});
const Refunds = z.object({
  results: z.array(z.object({ receiptId: z.object({ shopName: ShopName }) })),
});

describe("[integration] a relation to a tenant-scoped controller leaves its @Joined fields resolved in a non-default tenant", function () {
  this.timeout(TEST_TIMEOUT_MS);
  let owner: Person;

  before(async () => {
    await resetDatabase();
    const tenantId = freshTenantId("receipts");
    owner = await newMember(tenantId, "owner");
    const [shopId] = await GetModel(ShopModel, tenantId).insert({ name: SHOP });
    const [receiptId] = await GetModel(ReceiptModel, tenantId).insert({
      shopId,
    });
    await GetModel(RefundModel, tenantId).insert({ receiptId });
  });

  it("lists each receipt with the name of the shop it joins", async () => {
    const listed = await clientOf(owner).get(`${RECEIPTS_ROUTE}/list`);
    const names = Receipts.parse(listed.data).results.map(
      (row) => row.shopName,
    );
    expect(names).to.deep.equal([SHOP]);
  });

  it("resolves each refund's receipt with the name of the shop it joins", async () => {
    const listed = await clientOf(owner).get(`${REFUNDS_ROUTE}/list`);
    const names = Refunds.parse(listed.data).results.map(
      (row) => row.receiptId.shopName,
    );
    expect(names).to.deep.equal([SHOP]);
  });
});
