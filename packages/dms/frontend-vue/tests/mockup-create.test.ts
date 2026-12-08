// @vitest-environment jsdom
import { nextTick } from "vue";
import { expect, it, vi } from "vitest";
import {
  authFetch,
  availableAssistant,
  built,
  click,
  mountCards,
  navigateTo,
  presentError,
  refresh,
  startConversation,
} from "./helpers/mockup-cards-runtime";

const TITLE = "[data-dms-mockup-new-title]";
const DESCRIPTION = "[data-dms-mockup-new-description]";
const CREATE = "[data-dms-mockup-new-create]";
const FORM = "[data-dms-mockup-new-modal]";
const FILE_INPUT = "[data-dms-mockup-new-dropzone] input[type=file]";
const SKILL = "/antelopejs:dms-mockup";

async function type(
  root: HTMLElement,
  selector: string,
  value: string,
): Promise<void> {
  const field = root.querySelector(selector);
  if (!(
    field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement
  )) {
    throw new TypeError(`no field ${selector}`);
  }
  field.value = value;
  field.dispatchEvent(new Event("input"));
  await nextTick();
}

function submit(root: HTMLElement): void {
  root
    .querySelector(FORM)
    ?.dispatchEvent(new Event("submit", { cancelable: true }));
}

async function attach(root: HTMLElement, files: File[]): Promise<void> {
  const input = root.querySelector(FILE_INPUT);
  if (!(input instanceof HTMLInputElement)) throw new Error("no file input");
  Object.defineProperty(input, "files", { value: files, configurable: true });
  input.dispatchEvent(new Event("change"));
  await nextTick();
}

/** The calls the create form made to the mockups API, which the Database section's reads are left out of. */
const createCalls = () =>
  authFetch.mock.calls.filter(([url]) => url === "/api/mockup");

it("creates the mockup the form describes, hands the assistant a request that starts with the skill command, then opens the viewer under the name the server answered (fails on a request that does not start with /antelopejs:dms-mockup, a viewer opened before the assistant has the request, a body that keeps the template, or a viewer opened at the typed title)", async () => {
  const root = await mountCards(
    [built],
    {},
    { assistant: availableAssistant() },
  );
  authFetch.mockResolvedValue({
    name: "order-desk-2",
    references: ["mockups/order-desk-2/references/sketch.png"],
  });
  await click(root.querySelector("[data-dms-mockup-new]") ?? root);

  await type(root, TITLE, "  Order desk ");
  await type(root, DESCRIPTION, "A back office for orders");
  await attach(root, [new File(["png-bytes"], "sketch.png")]);
  expect(root.querySelector(CREATE)?.hasAttribute("disabled")).toBe(false);
  submit(root);
  await vi.waitFor(() => expect(navigateTo).toHaveBeenCalled());

  expect(createCalls()).toEqual([
    [
      "/api/mockup",
      {
        method: "POST",
        body: {
          title: "Order desk",
          references: [{ name: "sketch.png", data: btoa("png-bytes") }],
        },
      },
    ],
  ]);
  const [prompt, options] = startConversation.mock.calls[0] ?? [];
  expect(prompt.startsWith(SKILL)).toBe(true);
  expect(prompt).toContain("order-desk-2");
  expect(prompt).toContain("Order desk");
  expect(prompt).toContain("A back office for orders");
  expect(prompt).toContain("mockups/order-desk-2/references/sketch.png");
  expect(options).toEqual({ send: true });
  expect(navigateTo).toHaveBeenCalledExactlyOnceWith(
    "/mockup?name=order-desk-2",
  );
  expect(startConversation.mock.invocationCallOrder[0]).toBeLessThan(
    navigateTo.mock.invocationCallOrder[0] ?? 0,
  );
  expect(root.querySelector("[data-modal]")).toBeNull();
});

it("sends no connection and no references when the form attaches none, and still hands the assistant the request (fails on an empty references array or a null connection in the body, which the API would refuse, or on a request left out for want of files)", async () => {
  const root = await mountCards(
    [built],
    {},
    { assistant: availableAssistant() },
  );
  authFetch.mockResolvedValue({ name: "desk", references: [] });
  await click(root.querySelector("[data-dms-mockup-new]") ?? root);
  await type(root, TITLE, "Desk");

  submit(root);
  await vi.waitFor(() => expect(navigateTo).toHaveBeenCalled());

  expect(createCalls()[0]?.[1]).toEqual({
    method: "POST",
    body: { title: "Desk" },
  });
  expect(startConversation).toHaveBeenCalledOnce();
});

it("does not create until the title is not blank (fails on a create with an empty title that the API would refuse, or a request handed to the assistant without a mockup)", async () => {
  const root = await mountCards(
    [built],
    {},
    { assistant: availableAssistant() },
  );
  authFetch.mockResolvedValue({ name: "desk", references: [] });
  await click(root.querySelector("[data-dms-mockup-new]") ?? root);
  const create = () => root.querySelector(CREATE);

  expect(create()?.hasAttribute("disabled")).toBe(true);
  await type(root, TITLE, "   ");
  expect(create()?.hasAttribute("disabled")).toBe(true);
  submit(root);
  await nextTick();
  expect(createCalls()).toEqual([]);
  expect(startConversation).not.toHaveBeenCalled();

  await type(root, TITLE, "Desk");
  expect(create()?.hasAttribute("disabled")).toBe(false);
  submit(root);
  await vi.waitFor(() => expect(navigateTo).toHaveBeenCalled());

  expect(createCalls()[0]?.[1]?.body).toEqual({ title: "Desk" });
});

it("keeps the form open, reports the failure and hands the assistant nothing when the API refuses (fails on a request sent for a mockup that does not exist, a viewer opened after a refused create, or a form closed over the typed title)", async () => {
  const root = await mountCards(
    [built],
    {},
    { assistant: availableAssistant() },
  );
  authFetch.mockRejectedValue(new Error("conflict"));
  await click(root.querySelector("[data-dms-mockup-new]") ?? root);
  await type(root, TITLE, "Desk");

  submit(root);
  await vi.waitFor(() => expect(presentError).toHaveBeenCalled());

  expect(presentError.mock.calls[0]?.[1]).toEqual({
    fallbackKey: "dms.mockup.new_failed",
  });
  expect(startConversation).not.toHaveBeenCalled();
  expect(navigateTo).not.toHaveBeenCalled();
  expect(refresh).not.toHaveBeenCalled();
  expect(root.querySelector(FORM)).not.toBeNull();
});

it("offers one form, with no template choice and no Ask the assistant button (fails when the Blank or Example choice, or the second route to the assistant, comes back)", async () => {
  const root = await mountCards(
    [built],
    {},
    { assistant: availableAssistant() },
  );

  await click(root.querySelector("[data-dms-mockup-new]") ?? root);

  expect(root.querySelector("[data-dms-mockup-new-template]")).toBeNull();
  expect(root.querySelector("[data-dms-mockup-new-assistant]")).toBeNull();
  for (const hook of [
    TITLE,
    DESCRIPTION,
    "[data-dms-mockup-new-files]",
    CREATE,
  ]) {
    expect(root.querySelector(hook)).not.toBeNull();
  }
});

it("asks for the title alone when no assistant runs, and creates with the title alone (fails on a description, files or a database asked of a form nobody reads them, or a request handed to an assistant that is not there)", async () => {
  const root = await mountCards([built]);
  authFetch.mockResolvedValue({ name: "desk" });
  await click(root.querySelector("[data-dms-mockup-new]") ?? root);

  expect(root.querySelector(DESCRIPTION)).toBeNull();
  expect(root.querySelector("[data-dms-mockup-new-files]")).toBeNull();
  expect(root.querySelector("[data-dms-mockup-new-database]")).toBeNull();
  await type(root, TITLE, "Desk");
  submit(root);
  await vi.waitFor(() => expect(navigateTo).toHaveBeenCalled());

  expect(authFetch).toHaveBeenCalledExactlyOnceWith("/api/mockup", {
    method: "POST",
    body: { title: "Desk" },
  });
  expect(startConversation).not.toHaveBeenCalled();
  expect(navigateTo).toHaveBeenCalledExactlyOnceWith("/mockup?name=desk");
});

it("treats an assistant that is present but not available as none (fails on a full form offered to an assistant that is not running in the tab)", async () => {
  const root = await mountCards(
    [built],
    {},
    { assistant: { isAvailable: false } },
  );
  authFetch.mockResolvedValue({ name: "desk" });
  await click(root.querySelector("[data-dms-mockup-new]") ?? root);

  expect(root.querySelector(DESCRIPTION)).toBeNull();
  await type(root, TITLE, "Desk");
  submit(root);
  await vi.waitFor(() => expect(navigateTo).toHaveBeenCalled());

  expect(authFetch.mock.calls[0]?.[1]?.body).toEqual({ title: "Desk" });
});

it("hands the assistant no event on the way, so nothing else claims or shows the request (fails on the retired dms:assistant-prompt event for a new mockup)", async () => {
  const root = await mountCards(
    [built],
    {},
    { assistant: availableAssistant() },
  );
  const events: Event[] = [];
  const listen = (event: Event) => events.push(event);
  window.addEventListener("dms:assistant-prompt", listen);
  authFetch.mockResolvedValue({ name: "desk", references: [] });
  await click(root.querySelector("[data-dms-mockup-new]") ?? root);
  await type(root, TITLE, "Desk");

  submit(root);
  await vi.waitFor(() => expect(navigateTo).toHaveBeenCalled());
  window.removeEventListener("dms:assistant-prompt", listen);

  expect(events).toEqual([]);
  expect(root.querySelector("[data-dms-mockup-prompt]")).toBeNull();
});
