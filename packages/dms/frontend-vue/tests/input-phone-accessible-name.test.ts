// @vitest-environment jsdom
/**
 * The phone field's label names its number input, and its country selector
 * keeps a translated name of its own, so a screen reader and a role query
 * find each control.
 *
 * @packageDocumentation
 */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as vue from "vue";
import { defu } from "defu";
import { createI18n } from "vue-i18n";
import FormField from "@nuxt/ui/components/FormField.vue";
import Input from "@nuxt/ui/components/Input.vue";
import SelectMenu from "@nuxt/ui/components/SelectMenu.vue";
import coreEn from "../layers/dms-core/app/entries/i18n/locales/core-en-GB.json";
import coreFr from "../layers/dms-core/app/entries/i18n/locales/core-fr-FR.json";
import uiEn from "../layers/dms-ui/app/entries/i18n/locales/ui-en-GB.json";
import uiFr from "../layers/dms-ui/app/entries/i18n/locales/ui-fr-FR.json";

const i18n = createI18n({
  legacy: false,
  locale: "en-GB",
  fallbackLocale: "en-GB",
  messages: { "en-GB": defu(uiEn, coreEn), "fr-FR": defu(uiFr, coreFr) },
});

let app: vue.App | undefined;
let host: HTMLDivElement;

beforeEach(() => {
  for (const [name, value] of Object.entries(vue)) vi.stubGlobal(name, value);
  vi.stubGlobal("useI18n", () => i18n.global);
  i18n.global.locale.value = "en-GB";
  host = document.createElement("div");
  document.body.append(host);
});

afterEach(() => {
  app?.unmount();
  host.remove();
  vi.unstubAllGlobals();
});

async function mountField(): Promise<void> {
  const { default: InputPhone } =
    await import("../layers/dms-ui/app/components/form/components/InputPhone.vue");
  app = vue.createApp({
    render: () =>
      vue.h(
        FormField,
        { name: "phone", label: "Phone number" },
        { default: () => vue.h(InputPhone, { defaultCountry: "BE" }) },
      ),
  });
  app.component("UInput", Input);
  app.component("USelectMenu", SelectMenu);
  app.component(
    "UIcon",
    vue.defineComponent({ setup: () => () => vue.h("i") }),
  );
  app.mount(host);
  for (let tick = 0; tick < 4; tick++) await vue.nextTick();
}

function numberInput(): HTMLInputElement {
  const input = host.querySelector('input[type="tel"]');
  if (!(input instanceof HTMLInputElement))
    throw new Error("The phone field drew no number input");
  return input;
}

function countryButton(): HTMLElement {
  const button = host.querySelector("[data-phone-country]");
  if (!(button instanceof HTMLElement))
    throw new Error("The phone field drew no country selector");
  return button;
}

it("names the number input after the field's label, which a duplicate id on the selector would steal", async () => {
  await mountField();
  const label = host.querySelector("label");
  expect(label?.textContent).toContain("Phone number");
  expect(label?.htmlFor).toBe(numberInput().id);
  expect([...(numberInput().labels ?? [])]).toEqual([label]);
  expect(host.querySelectorAll(`[id="${numberInput().id}"]`)).toHaveLength(1);
});

it("gives the country selector an id of its own and its translated name", async () => {
  await mountField();
  expect(countryButton().id).not.toBe("");
  expect(countryButton().id).not.toBe(numberInput().id);
  expect(countryButton().getAttribute("aria-label")).toBe("Country");
});

it("names the country selector in French", async () => {
  i18n.global.locale.value = "fr-FR";
  await mountField();
  expect(countryButton().getAttribute("aria-label")).toBe("Pays");
});
