// @vitest-environment jsdom
/**
 * A form takes no edit while its save is on the way: the answer would replace
 * what was typed meanwhile, or mark it saved though it was never sent.
 *
 * @packageDocumentation
 */
import * as Vue from "vue";
import { expect, it, vi } from "vitest";
import UForm from "@nuxt/ui/components/Form.vue";
import UFormField from "@nuxt/ui/components/FormField.vue";
import UInput from "@nuxt/ui/components/Input.vue";
import { defined } from "./helpers/defined";
import { host, mountForm } from "./helpers/form-runtime";

const nameInput = () => defined(host.querySelector("input"));

it("locks its fields until the save is answered", async () => {
  let answer: (body: { success: boolean }) => void = () => undefined;
  const send = vi.fn(
    () => new Promise<{ success: boolean }>((resolve) => (answer = resolve)),
  );
  vi.stubGlobal("useAuthFetch", () => ({ $authFetch: send }));
  vi.stubGlobal("useEventedAction", () => ({
    execute: <Result>(action: () => Promise<Result>) => action(),
  }));
  vi.stubGlobal("resolveDmsComponent", () => UInput);
  await mountForm({}, undefined, (app) => {
    app.component("UForm", UForm);
    app.component("UFormField", UFormField);
  });
  nameInput().value = "Grace";
  nameInput().dispatchEvent(new Event("input", { bubbles: true }));
  await Vue.nextTick();

  defined(host.querySelector("form")).dispatchEvent(
    new Event("submit", { bubbles: true, cancelable: true }),
  );
  await vi.waitFor(() => expect(send).toHaveBeenCalledOnce());
  await Vue.nextTick();
  expect(nameInput().disabled).toBe(true);

  answer({ success: true });
  await vi.waitFor(() => expect(nameInput().disabled).toBe(false));
});
