// @vitest-environment jsdom
import { nextTick } from "vue";
import { expect, it } from "vitest";
import { mountNewPage } from "./helpers/mockup-cards-runtime";

const TITLE = "[data-dms-mockup-new-title]";
const DESCRIPTION = "[data-dms-mockup-new-description]";

const field = (root: HTMLElement, selector: string) => {
  const found = root.querySelector(selector);
  if (!(
    found instanceof HTMLInputElement || found instanceof HTMLTextAreaElement
  )) {
    throw new TypeError(`no field ${selector}`);
  }
  return found;
};

async function type(
  root: HTMLElement,
  selector: string,
  value: string,
): Promise<void> {
  const input = field(root, selector);
  input.value = value;
  input.dispatchEvent(new Event("input"));
  await nextTick();
}

it("prefills the title and the description from the query, with or without an assistant (fails on a prefill that is dropped, put in the wrong field, or dropped for want of an assistant)", async () => {
  const root = await mountNewPage({
    query: { title: "Order desk", description: "A back office for orders" },
  });

  expect(field(root, TITLE).value).toBe("Order desk");
  expect(field(root, DESCRIPTION).value).toBe("A back office for orders");
});

it("cuts a title of the query to the length the API takes (fails when a long one is refused on Create without saying why)", async () => {
  const root = await mountNewPage({ query: { title: "x".repeat(121) } });

  expect(field(root, TITLE).value).toBe("x".repeat(120));
});

it("proposes the title from the prefilled description when the query has no title (fails on a title left blank under a description)", async () => {
  const root = await mountNewPage({
    query: { description: "a back office for orders. With charts" },
  });

  expect(field(root, TITLE).value).toBe("A back office for orders");
});

it("follows the description with the title until the title is typed, then keeps what was typed (fails on a title that stays blank, one that keeps following after it was edited, or one that refills over a field the user emptied)", async () => {
  const root = await mountNewPage();

  await type(root, DESCRIPTION, "Order desk for the shop. More detail");
  expect(field(root, TITLE).value).toBe("Order desk for the shop");
  await type(root, DESCRIPTION, "Stock counting app");
  expect(field(root, TITLE).value).toBe("Stock counting app");

  await type(root, TITLE, "Inventory");
  await type(root, DESCRIPTION, "Something else entirely");
  expect(field(root, TITLE).value).toBe("Inventory");

  await type(root, TITLE, "");
  await type(root, DESCRIPTION, "Yet another idea");
  expect(field(root, TITLE).value).toBe("");
});
