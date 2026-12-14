// @vitest-environment jsdom
import { nextTick } from "vue";
import { expect, it } from "vitest";
import {
  built,
  mountCards,
  mountNewPage,
  replaceRoute,
} from "./helpers/mockup-cards-runtime";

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

it("replaces /mockups?new=1 with /mockups/new, carrying the title and the description and dropping every other key (fails on a link that stays on the list, a table page, sort or search carried to the new page, or a prefill that is dropped)", async () => {
  await mountCards(
    [built],
    {},
    {
      query: {
        new: "1",
        title: "Order desk",
        description: "A back office for orders",
        page: "2",
        q: "bike",
      },
    },
  );

  expect(replaceRoute).toHaveBeenCalledExactlyOnceWith({
    path: "/mockups/new",
    query: { title: "Order desk", description: "A back office for orders" },
  });
});

it("redirects with an empty query when the link carries neither prefill (fails on a redirect that invents a title or keeps new=1)", async () => {
  await mountCards([built], {}, { query: { new: "1" } });

  expect(replaceRoute).toHaveBeenCalledExactlyOnceWith({
    path: "/mockups/new",
    query: {},
  });
});

it("does not redirect for another value of new, or without it (fails on a list that leaves for the new page on any query)", async () => {
  const queries: Record<string, string>[] = [
    {},
    { new: "0" },
    { new: "" },
    { page: "2" },
  ];
  for (const query of queries) {
    const root = await mountCards([built], {}, { query });

    expect(root.querySelector("[data-dms-mockup-cards]")).not.toBeNull();
    expect(replaceRoute).not.toHaveBeenCalled();
  }
});

it("redirects again when a link to /mockups?new=1 is followed while the list is open (fails on a watcher that never sees the second link)", async () => {
  await mountCards([built], {}, { query: { new: "1" } });
  expect(replaceRoute).toHaveBeenCalledTimes(1);

  await replaceRoute({
    path: "/mockups",
    query: { new: "1", title: "Second" },
  });
  await nextTick();

  expect(replaceRoute).toHaveBeenLastCalledWith({
    path: "/mockups/new",
    query: { title: "Second" },
  });
});

it("prefills the title and the description from the query, with or without an assistant (fails on a prefill that is dropped, put in the wrong field, or dropped for want of an assistant)", async () => {
  const root = await mountNewPage({
    query: { title: "Order desk", description: "A back office for orders" },
  });

  expect(field(root, TITLE).value).toBe("Order desk");
  expect(field(root, DESCRIPTION).value).toBe("A back office for orders");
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
