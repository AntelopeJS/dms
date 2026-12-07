// @vitest-environment jsdom
import { nextTick } from "vue";
import { expect, it } from "vitest";
import {
  availableAssistant,
  built,
  click,
  mountCards,
  replaceRoute,
} from "./helpers/mockup-cards-runtime";

const FORM = "[data-dms-mockup-new-modal]";
const TITLE = "[data-dms-mockup-new-title]";
const DESCRIPTION = "[data-dms-mockup-new-description]";

const value = (root: HTMLElement, selector: string) => {
  const field = root.querySelector(selector);
  if (!(
    field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement
  )) {
    throw new TypeError(`no field ${selector}`);
  }
  return field.value;
};

it("opens the form once from /mockups?new=1 and strips the query from the address (fails on a form that stays closed, or a query left in place that would reopen it on every refresh)", async () => {
  const root = await mountCards([built], {}, { query: { new: "1" } });

  expect(root.querySelector(FORM)).not.toBeNull();
  expect(replaceRoute).toHaveBeenCalledExactlyOnceWith({ query: {} });
});

it("does not open the form for another value of new, or without it (fails on a form opened by any query)", async () => {
  const queries: Record<string, string>[] = [
    {},
    { new: "0" },
    { new: "" },
    { page: "2" },
  ];
  for (const query of queries) {
    const root = await mountCards([built], {}, { query });

    expect(root.querySelector(FORM)).toBeNull();
    expect(replaceRoute).not.toHaveBeenCalled();
  }
});

it("prefills the title and the description from the query, with an assistant (fails on a prefill that is dropped, or one put in the wrong field)", async () => {
  const root = await mountCards(
    [built],
    {},
    {
      assistant: availableAssistant(),
      query: {
        new: "1",
        title: "Order desk",
        description: "A back office for orders",
      },
    },
  );

  expect(value(root, TITLE)).toBe("Order desk");
  expect(value(root, DESCRIPTION)).toBe("A back office for orders");
});

it("prefills the title alone when no assistant runs, which has no description to fill (fails on a form that breaks over a description it does not draw)", async () => {
  const root = await mountCards(
    [built],
    {},
    { query: { new: "1", title: "Order desk", description: "ignored" } },
  );

  expect(value(root, TITLE)).toBe("Order desk");
  expect(root.querySelector(DESCRIPTION)).toBeNull();
});

it("keeps the other query keys of the page when it strips its own (fails on a replace that drops the table's page, sort or search)", async () => {
  await mountCards(
    [built],
    {},
    { query: { new: "1", title: "Desk", page: "2", q: "bike" } },
  );

  expect(replaceRoute).toHaveBeenCalledExactlyOnceWith({
    query: { page: "2", q: "bike" },
  });
});

it("opens the form again when a link to /mockups?new=1 is followed while the page is open, then strips it again (fails on a watcher that never sees the second link, or one that reopens the form once the query is stripped)", async () => {
  const root = await mountCards([built], {}, { query: { new: "1" } });
  const cancel = [...root.querySelectorAll("button")].find(
    (button) => button.textContent?.trim() === "Cancel",
  );
  await click(cancel ?? root);
  expect(root.querySelector(FORM)).toBeNull();
  expect(replaceRoute).toHaveBeenCalledTimes(1);

  await replaceRoute({ query: { new: "1", title: "Second" } });
  await nextTick();

  expect(root.querySelector(FORM)).not.toBeNull();
  expect(value(root, TITLE)).toBe("Second");
  expect(replaceRoute).toHaveBeenLastCalledWith({ query: {} });
  expect(replaceRoute).toHaveBeenCalledTimes(3);
});
