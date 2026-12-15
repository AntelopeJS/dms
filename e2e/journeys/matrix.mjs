import { isNumber, isRecord, listOf } from "../rows.mjs";

/**
 * @typedef {import("@antelopejs/dms/e2e").Ctx} Ctx
 * @typedef {import("@antelopejs/dms/e2e").Tab} Tab
 * @typedef {{ reference: string, quantity: number }} OrderRow
 */

const ORDERS = "/matrix/matrix-orders";
const ORDERS_API = "/api/playground/matrix/orders";
/** A quantity cell, named by its column, its row's reference and the value it shows. */
const QUANTITY_CELL = /^Quantity of (ORD-\d+): (.+)$/;

/**
 * @param {unknown} value
 * @returns {value is OrderRow} Whether it is an order row with its reference and quantity
 */
function isOrderRow(value) {
  return isRecord(value) && typeof value.reference === "string" && isNumber(value.quantity);
}

/**
 * The order of `reference` as the grid's list route answers it.
 *
 * @param {Ctx} ctx
 * @param {string} reference
 */
async function storedOrder(ctx, reference) {
  const answer = await ctx.api("admin", { method: "GET", path: `${ORDERS_API}?search=${reference}` });
  return listOf(answer.body, isOrderRow).find((order) => order.reference === reference);
}

/**
 * The first quantity cell of the grid: the reference of its row and the value it shows.
 *
 * @param {Tab} tab
 */
async function firstQuantity(tab) {
  const cell = tab.page.getByRole("button", { name: QUANTITY_CELL }).first();
  await cell.waitFor();
  const match = QUANTITY_CELL.exec((await cell.getAttribute("aria-label")) ?? "");
  if (!match) throw new Error("the grid draws no quantity cell");
  return { cell, reference: match[1], shown: match[2] };
}

/** A Matrix saves a typed cell through its own save route, and the value is still there after a reload. */
export const journeys = [
  {
    id: "matrix-cell-edit-persists",
    title: "a quantity typed in a Matrix cell is saved through the grid's save route and still shows after a reload",
    entryPoint: ORDERS,
    async run(/** @type {Ctx} */ ctx) {
      const tab = await ctx.tab("admin");
      await tab.signIn("admin");
      await tab.goto(ORDERS);
      const { cell, reference, shown } = await firstQuantity(tab);
      const typed = shown === "8" ? "9" : "8";

      await cell.focus();
      await tab.page.keyboard.press("Enter");
      const input = tab.page.locator("input:focus");
      await input.waitFor();
      await input.fill(typed);
      await tab.page.keyboard.press("Enter");
      const saved = tab.page.getByRole("button", { name: `Quantity of ${reference}: ${typed}` });
      await saved.waitFor();
      await tab.page.locator(`[data-matrix-cell][data-state="saving"]`).waitFor({ state: "detached" });
      const stored = await storedOrder(ctx, reference);

      await tab.page.reload();
      await saved.waitFor();
      await ctx.verify(`the quantity of ${reference} typed in the grid is stored and shown after a reload`, [
        ctx.holds("the save route stored the typed quantity", stored?.quantity === Number(typed), `stored ${stored?.quantity}`),
        ctx.holds(
          "the reloaded grid shows it in the same cell",
          (await saved.count()) === 1,
          `${await saved.count()} cells named Quantity of ${reference}: ${typed}`,
        ),
      ]);
    },
  },
];
