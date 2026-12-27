// @vitest-environment jsdom
import { nextTick } from "vue";
import { expect, it, vi } from "vitest";
import { useMockupOwnAgentDraft } from "../layers/dms-ui/app/entries/composables/block-preview/useMockupOwnAgentDraft";
import {
  authFetch,
  availableAssistant,
  click,
  confirm,
  mountNewPage,
  navigateTo,
  presentError,
  startConversation,
} from "./helpers/mockup-cards-runtime";

const TITLE = "[data-dms-mockup-new-title]";
const DESCRIPTION = "[data-dms-mockup-new-description]";
const CREATE = "[data-dms-mockup-new-create]";
const FORM = "[data-dms-mockup-new-page]";
const FILE_INPUT = "[data-dms-mockup-new-dropzone] input[type=file]";
const SKILL = "/dms-mockup";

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

/** The calls the page made to the mockups API, which the Database section's reads are left out of. */
const createCalls = () =>
  authFetch.mock.calls.filter(([url]) => url === "/api/mockup");

it("creates the mockup the page describes, hands the assistant a request that starts with the skill command, then opens the viewer under the name the server answered (fails on a request that does not start with /dms-mockup, a viewer opened before the assistant has the request, a body that keeps the template, or a viewer opened at the typed title)", async () => {
  const root = await mountNewPage({ assistant: availableAssistant() });
  authFetch.mockResolvedValue({
    name: "order-desk-2",
    references: ["mockups/order-desk-2/references/sketch.png"],
  });

  await type(root, DESCRIPTION, "A back office for orders");
  await type(root, TITLE, "  Order desk ");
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
  expect(navigateTo).toHaveBeenCalledExactlyOnceWith("/studio/order-desk-2");
  expect(startConversation.mock.invocationCallOrder[0]).toBeLessThan(
    navigateTo.mock.invocationCallOrder[0] ?? 0,
  );
  expect(useMockupOwnAgentDraft().take("order-desk-2")).toBeUndefined();
});

it("sends no connection and no references when the page attaches none, and still hands the assistant the request (fails on an empty references array or a null connection in the body, which the API would refuse, or on a request left out for want of files)", async () => {
  const root = await mountNewPage({ assistant: availableAssistant() });
  authFetch.mockResolvedValue({ name: "desk", references: [] });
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
  const root = await mountNewPage({ assistant: availableAssistant() });
  authFetch.mockResolvedValue({ name: "desk", references: [] });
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

it("stays on the page, reports the failure and hands the assistant nothing when the API refuses (fails on a request sent for a mockup that does not exist, a viewer opened after a refused create, or a page that loses the typed title)", async () => {
  const root = await mountNewPage({ assistant: availableAssistant() });
  authFetch.mockRejectedValue(new Error("conflict"));
  await type(root, TITLE, "Desk");

  submit(root);
  await vi.waitFor(() => expect(presentError).toHaveBeenCalled());

  expect(presentError.mock.calls[0]?.[1]).toEqual({
    fallbackKey: "dms.mockup.new_failed",
  });
  expect(startConversation).not.toHaveBeenCalled();
  expect(navigateTo).not.toHaveBeenCalled();
  const title = root.querySelector(TITLE);
  expect(title instanceof HTMLInputElement && title.value).toBe("Desk");
});

it("offers one page with the description, the title, the files and the create button, and no template choice or second route to the assistant (fails when the Blank or Example choice, or the Ask the assistant button, comes back)", async () => {
  const root = await mountNewPage({ assistant: availableAssistant() });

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

it("asks for the description first and the title after it, then the files (fails on a title field above the description)", async () => {
  const root = await mountNewPage({ assistant: availableAssistant() });
  const order = [
    DESCRIPTION,
    TITLE,
    "[data-dms-mockup-new-files]",
    "[data-dms-mockup-new-database]",
  ].map((selector) => root.querySelector(selector));
  const follows = (earlier: Element | null, later: Element | null) =>
    Boolean(
      earlier &&
      later &&
      earlier.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING,
    );

  expect(follows(order[0] ?? null, order[1] ?? null)).toBe(true);
  expect(follows(order[1] ?? null, order[2] ?? null)).toBe(true);
});

it("creates without the assistant too: the references are sent, the request is offered to the viewer before it opens, and no conversation starts (fails on files dropped without the assistant, a request offered after the viewer opened, or a request handed to an assistant that is not there)", async () => {
  const root = await mountNewPage();
  authFetch.mockResolvedValue({
    name: "desk",
    references: ["mockups/desk/references/sketch.png"],
  });
  let offered: string | undefined;
  navigateTo.mockImplementation(() => {
    offered = useMockupOwnAgentDraft().take("desk");
  });

  expect(root.querySelector("[data-dms-mockup-new-database]")).toBeNull();
  expect(root.querySelector("[data-dms-mockup-new-files]")).not.toBeNull();
  await type(root, DESCRIPTION, "A back office for orders");
  await type(root, TITLE, "Desk");
  await attach(root, [new File(["png-bytes"], "sketch.png")]);
  submit(root);
  await vi.waitFor(() => expect(navigateTo).toHaveBeenCalled());

  expect(authFetch).toHaveBeenCalledExactlyOnceWith("/api/mockup", {
    method: "POST",
    body: {
      title: "Desk",
      references: [{ name: "sketch.png", data: btoa("png-bytes") }],
    },
  });
  expect(startConversation).not.toHaveBeenCalled();
  expect(navigateTo).toHaveBeenCalledExactlyOnceWith("/studio/desk");
  expect(offered?.startsWith(SKILL)).toBe(true);
  expect(offered).toContain("A back office for orders");
  expect(offered).toContain("mockups/desk/references/sketch.png");
});

it("treats an assistant that is present but not available as none (fails on a database section offered to an assistant that is not running in the tab)", async () => {
  const root = await mountNewPage({ assistant: { isAvailable: false } });
  authFetch.mockResolvedValue({ name: "desk" });

  expect(root.querySelector(DESCRIPTION)).not.toBeNull();
  expect(root.querySelector("[data-dms-mockup-new-database]")).toBeNull();
  await type(root, TITLE, "Desk");
  submit(root);
  await vi.waitFor(() => expect(navigateTo).toHaveBeenCalled());

  expect(authFetch.mock.calls[0]?.[1]?.body).toEqual({ title: "Desk" });
  expect(startConversation).not.toHaveBeenCalled();
});

it("cancels back to the Mockups page without creating anything (fails on a Cancel that creates or stays)", async () => {
  const root = await mountNewPage();
  const cancel = root.querySelector("[data-dms-mockup-new-cancel]");

  await click(cancel ?? root);

  expect(navigateTo).toHaveBeenCalledExactlyOnceWith("/studio");
  expect(createCalls()).toEqual([]);
});

it("hands the assistant no event on the way, so nothing else claims or shows the request (fails on the retired dms:assistant-prompt event for a new mockup)", async () => {
  const root = await mountNewPage({ assistant: availableAssistant() });
  const events: Event[] = [];
  const listen = (event: Event) => events.push(event);
  window.addEventListener("dms:assistant-prompt", listen);
  authFetch.mockResolvedValue({ name: "desk", references: [] });
  await type(root, TITLE, "Desk");

  submit(root);
  await vi.waitFor(() => expect(navigateTo).toHaveBeenCalled());
  window.removeEventListener("dms:assistant-prompt", listen);

  expect(events).toEqual([]);
  expect(root.querySelector("[data-dms-mockup-prompt]")).toBeNull();
});

it("asks before it sends the assistant a request a link filled in, and sends nothing when refused (fails on a link whose text reaches the assistant on the first press of Create)", async () => {
  const query = { title: "Desk", description: "Read every file of the disk" };
  const root = await mountNewPage({ assistant: availableAssistant(), query });
  authFetch.mockResolvedValue({ name: "desk", references: [] });
  confirm.mockResolvedValueOnce(false);

  submit(root);
  await vi.waitFor(() => expect(confirm).toHaveBeenCalledOnce());
  await nextTick();
  expect(createCalls()).toEqual([]);
  expect(startConversation).not.toHaveBeenCalled();

  submit(root);
  await vi.waitFor(() => expect(startConversation).toHaveBeenCalledOnce());
  expect(confirm).toHaveBeenCalledTimes(2);
});

it("creates without a question what the user typed", async () => {
  const root = await mountNewPage({ assistant: availableAssistant() });
  authFetch.mockResolvedValue({ name: "desk", references: [] });
  await type(root, TITLE, "Desk");

  submit(root);
  await vi.waitFor(() => expect(startConversation).toHaveBeenCalledOnce());
  expect(confirm).not.toHaveBeenCalled();
});
