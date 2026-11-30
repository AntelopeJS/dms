// @vitest-environment jsdom
import { nextTick } from "vue";
import { expect, it, vi } from "vitest";
import {
  authFetch,
  built,
  click,
  mountCards,
  navigateTo,
  presentError,
  refresh,
} from "./helpers/mockup-cards-runtime";

const TITLE = "[data-dms-mockup-new-title]";
const CREATE = "[data-dms-mockup-new-create]";
const FORM = "[data-dms-mockup-new-modal]";

async function type(root: HTMLElement, value: string): Promise<void> {
  const input = root.querySelector(TITLE);
  if (!(input instanceof HTMLInputElement)) throw new Error("no title input");
  input.value = value;
  input.dispatchEvent(new Event("input"));
  await nextTick();
}

function submit(root: HTMLElement): void {
  root
    .querySelector(FORM)
    ?.dispatchEvent(new Event("submit", { cancelable: true }));
}

it("creates the mockup the form describes and opens its viewer under the name the server answered (fails on a viewer opened at the typed title, a template choice that is not sent, or a trimmed title that is not)", async () => {
  const root = await mountCards([built]);
  authFetch.mockResolvedValue({ name: "order-desk-2" });
  await click(root.querySelector("[data-dms-mockup-new]") ?? root);

  await click(
    root.querySelector('[data-dms-mockup-new-template="example"]') ?? root,
  );
  await type(root, "  Order desk ");
  expect(root.querySelector(CREATE)?.hasAttribute("disabled")).toBe(false);
  submit(root);
  await vi.waitFor(() => expect(navigateTo).toHaveBeenCalled());

  expect(authFetch).toHaveBeenCalledExactlyOnceWith("/api/mockup", {
    method: "POST",
    body: { title: "Order desk", template: "example" },
  });
  expect(navigateTo).toHaveBeenCalledExactlyOnceWith(
    "/mockup?name=order-desk-2",
  );
  expect(root.querySelector("[data-modal]")).toBeNull();
});

it("starts from the blank template, and does not create until the title has a letter (fails on a default that is not blank, or a create with an empty title that the API would refuse)", async () => {
  const root = await mountCards([built]);
  authFetch.mockResolvedValue({ name: "desk" });
  await click(root.querySelector("[data-dms-mockup-new]") ?? root);
  const create = () => root.querySelector(CREATE);

  expect(create()?.hasAttribute("disabled")).toBe(true);
  await type(root, "   ");
  expect(create()?.hasAttribute("disabled")).toBe(true);
  submit(root);
  await nextTick();
  expect(authFetch).not.toHaveBeenCalled();

  await type(root, "Desk");
  expect(create()?.hasAttribute("disabled")).toBe(false);
  submit(root);
  await vi.waitFor(() => expect(navigateTo).toHaveBeenCalled());

  expect(authFetch.mock.calls[0]?.[1]?.body).toEqual({
    title: "Desk",
    template: "blank",
  });
});

it("keeps the form open and reports the failure when the API refuses, and opens no viewer (fails on a viewer opened after a refused create, or a form closed over the typed title)", async () => {
  const root = await mountCards([built]);
  authFetch.mockRejectedValue(new Error("conflict"));
  await click(root.querySelector("[data-dms-mockup-new]") ?? root);
  await type(root, "Desk");

  submit(root);
  await vi.waitFor(() => expect(presentError).toHaveBeenCalled());

  expect(presentError.mock.calls[0]?.[1]).toEqual({
    fallbackKey: "dms.mockup.new_failed",
  });
  expect(navigateTo).not.toHaveBeenCalled();
  expect(refresh).not.toHaveBeenCalled();
  expect(root.querySelector(FORM)).not.toBeNull();
});
