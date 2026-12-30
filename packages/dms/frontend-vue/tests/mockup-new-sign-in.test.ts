// @vitest-environment jsdom
import { defineComponent, h, nextTick, reactive } from "vue";
import { expect, it, vi } from "vitest";
import {
  authFetch,
  mountNewPage,
  startConversation,
} from "./helpers/mockup-cards-runtime";
import { FakeBuilder } from "./helpers/fake-builder";

const SLOT = "[data-dms-mockup-new-assistant-slot]";
const DATABASE = "[data-dms-mockup-new-database]";

const SignInBlock = defineComponent({
  setup: () => () => h("div", { "data-fake-sign-in": "" }, "Connect"),
});

it("draws the component dms-assistant provides inside the slot at the top of the page (fails on a block drawn outside the slot, or one never drawn)", async () => {
  const root = await mountNewPage({ signIn: SignInBlock });

  const slot = root.querySelector(SLOT);
  expect(slot?.querySelector("[data-fake-sign-in]")).not.toBeNull();
  expect(root.querySelectorAll("[data-fake-sign-in]")).toHaveLength(1);
  const form = root.querySelector("[data-dms-mockup-new-page]");
  expect(
    slot &&
      form &&
      slot.compareDocumentPosition(form) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
});

it("leaves the slot empty when no module provides a block, and the page still works (fails on a slot that draws a placeholder, or a page that needs the module)", async () => {
  const root = await mountNewPage();

  expect(root.querySelector(SLOT)?.children).toHaveLength(0);
  expect(root.querySelector("[data-dms-mockup-new-create]")).not.toBeNull();
});

it("shows the database section and hands the request to the assistant once sign-in works, with no remount (fails on a section that needs a reload, a page that remounts and loses the typed fields, or a request still left to the own agent)", async () => {
  const assistant = reactive({ isAvailable: false, startConversation });
  const builder = new FakeBuilder({ connections: [] });
  authFetch.mockImplementation(async (url, options) =>
    url.startsWith("/api/builder")
      ? builder.answer(url, options)
      : { name: "desk", references: [] },
  );
  const root = await mountNewPage({ assistant, signIn: SignInBlock });
  const description = root.querySelector("[data-dms-mockup-new-description]");
  if (!(description instanceof HTMLTextAreaElement)) throw new Error("none");
  description.value = "A desk";
  description.dispatchEvent(new Event("input"));
  await nextTick();
  expect(root.querySelector(DATABASE)).toBeNull();

  assistant.isAvailable = true;
  await vi.waitFor(() => expect(root.querySelector(DATABASE)).not.toBeNull());

  expect(
    root.querySelector("[data-dms-mockup-new-database-source]"),
  ).not.toBeNull();
  expect(root.querySelector("[data-dms-mockup-new-description]")).toBe(
    description,
  );
  expect(description.value).toBe("A desk");
});
