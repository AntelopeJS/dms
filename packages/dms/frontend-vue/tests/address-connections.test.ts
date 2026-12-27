// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { createApp, h, nextTick, ref, Suspense, type App } from "vue";
import Input from "@nuxt/ui/components/Input.vue";
import SelectMenu from "@nuxt/ui/components/SelectMenu.vue";
import InputAddress from "../layers/dms-ui/app/components/form/components/InputAddress.vue";
import RowButton from "../layers/dms-ui/app/components/row-button/RowButton.vue";
import { isBlankValue } from "../layers/dms-core/app/composables/useFormValidation";
import { host, i18n, t } from "./helpers/form-runtime";
import { browserRuntime, stubApiData } from "./helpers/api-data-runtime";
import { defined } from "./helpers/defined";

let app: App | undefined;
afterEach(() => app?.unmount());

type AddressProps = InstanceType<typeof InputAddress>["$props"];

const address = ref<AddressProps["modelValue"]>();

async function mountAddress(
  props: AddressProps = { autocomplete: { enabled: true } },
) {
  address.value = undefined;
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal("useI18n", () => ({
    t,
    tm: () => ({ BE: "Belgium", FR: "France" }),
    locale: i18n.global.locale,
  }));
  const fetch = vi.fn<() => Promise<typeof places>>();
  vi.stubGlobal("$fetch", fetch);
  app = createApp({
    render: () =>
      h(Suspense, null, {
        default: () =>
          h(InputAddress, {
            id: "street",
            ...props,
            modelValue: address.value,
            "onUpdate:modelValue": (value: AddressProps["modelValue"]) => {
              address.value = value;
            },
          }),
      }),
  });
  browserRuntime(app);
  app.component("UInput", Input);
  app.component("USelectMenu", SelectMenu);
  app.component("DmsRowButton", RowButton);
  app.mount(host);
  await vi.waitFor(() => expect(host.querySelector("#street")).not.toBeNull());
  return fetch;
}

const places = {
  features: [
    {
      properties: { street: "Station Road", city: "London", countrycode: "gb" },
    },
  ],
};

function typeStreet(value: string) {
  const input = defined(host.querySelector<HTMLInputElement>("#street"));
  input.focus();
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  return input;
}

const suggestion = () =>
  host.querySelector<HTMLButtonElement>('[data-dms-atom="rowButton"]');

const afterBlurDelay = () => new Promise((resolve) => setTimeout(resolve, 170));

it("keeps the suggestions open under the keyboard focus, and applies the one pressed", async () => {
  const fetch = await mountAddress();
  fetch.mockResolvedValue(places);
  const street = typeStreet("Station");
  await vi.waitFor(() => expect(suggestion()).not.toBeNull());
  suggestion()?.focus();
  await afterBlurDelay();
  expect(document.activeElement).toBe(defined(suggestion()));
  suggestion()?.click();
  await nextTick();
  expect(address.value).toMatchObject({
    streetName: "Station Road",
    city: "London",
  });
  expect(suggestion()).toBeNull();
  expect(document.activeElement).toBe(street);
});

it("closes the suggestions once the keyboard focus leaves them, or on Escape", async () => {
  const fetch = await mountAddress();
  fetch.mockResolvedValue(places);
  const street = typeStreet("Station");
  await vi.waitFor(() => expect(suggestion()).not.toBeNull());
  suggestion()?.focus();
  suggestion()?.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
  );
  await nextTick();
  expect(suggestion()).toBeNull();
  expect(document.activeElement).toBe(street);
  typeStreet("Station R");
  await vi.waitFor(() => expect(suggestion()).not.toBeNull());
  suggestion()?.focus();
  defined(host.querySelectorAll("input")[1]).focus();
  await afterBlurDelay();
  expect(suggestion()).toBeNull();
});

const countryTrigger = () =>
  defined(
    host.querySelector<HTMLButtonElement>(
      '[id="street.countryCode"][aria-haspopup="listbox"]',
    ),
  );

const countryNames = () =>
  [...document.querySelectorAll('[role="option"]')].map((option) =>
    option.textContent?.trim(),
  );

it("offers the module's own countries as soon as the menu opens, and searches them", async () => {
  const listed = { results: [{ label: "Wallonia", value: "WA" }], total: 1 };
  const authFetch =
    vi.fn<
      (
        url: string,
        options: { params: { search?: string } },
      ) => Promise<typeof listed>
    >();
  authFetch.mockResolvedValue(listed);
  stubApiData(authFetch);
  await mountAddress({ searchUrl: "/api/countries/select" });
  countryTrigger().click();
  await vi.waitFor(() => expect(countryNames()).toEqual(["Wallonia"]));
  const search = defined(
    document.querySelector<HTMLInputElement>('[data-slot="content"] input'),
  );
  search.value = "Wal";
  search.dispatchEvent(new Event("input", { bubbles: true }));
  await vi.waitFor(() => expect(authFetch).toHaveBeenCalledTimes(2));
  expect(authFetch.mock.lastCall?.[1].params).toEqual({ search: "Wal" });
});

it("keeps naming the address's country once the module's list, which lacks it, is loaded", async () => {
  const authFetch = vi.fn(() =>
    Promise.resolve({
      results: [{ label: "Wallonia", value: "WA" }],
      total: 1,
    }),
  );
  stubApiData(authFetch);
  await mountAddress({
    searchUrl: "/api/countries/select",
    defaultCountry: "BE",
  });
  const name = t("country.BE");
  expect(countryTrigger().textContent).toContain(name);
  countryTrigger().click();
  await vi.waitFor(() => expect(countryNames()).toEqual([name, "Wallonia"]));
  expect(countryTrigger().textContent).toContain(name);
});

it("reads as empty again once the only part typed is erased, whatever its default country", async () => {
  await mountAddress({ defaultCountry: "BE" });
  typeStreet("R");
  await nextTick();
  expect(address.value).toMatchObject({ streetName: "R", countryCode: "BE" });
  typeStreet("");
  await nextTick();
  expect(isBlankValue(address.value, "address")).toBe(true);
  expect(countryTrigger().textContent).toContain(t("country.BE"));
});

it("keeps a country picked other than the default one when nothing else is filled", async () => {
  await mountAddress({ defaultCountry: "BE" });
  countryTrigger().click();
  await vi.waitFor(() => expect(countryNames()).toContain(t("country.FR")));
  defined(
    [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
      (option) => option.textContent?.includes(t("country.FR")),
    ),
  ).click();
  await vi.waitFor(() =>
    expect(address.value).toMatchObject({ countryCode: "FR" }),
  );
});

function holdAnswers(fetch: Awaited<ReturnType<typeof mountAddress>>) {
  let answer: (value: typeof places) => void = () => {};
  fetch.mockImplementation(
    () =>
      new Promise((resolve) => {
        answer = resolve;
      }),
  );
  return async () => {
    answer(places);
    await nextTick();
    await nextTick();
  };
}

it("shows no suggestion for a street erased while its search was running", async () => {
  const fetch = await mountAddress();
  const answer = holdAnswers(fetch);
  typeStreet("Station");
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
  typeStreet("");
  await nextTick();
  expect(host.querySelector(".animate-spin")).toBeNull();
  await answer();
  expect(suggestion()).toBeNull();
});

it("ends the search under way when a suggestion is picked", async () => {
  const fetch = await mountAddress();
  fetch.mockResolvedValue(places);
  typeStreet("Station");
  await vi.waitFor(() => expect(suggestion()).not.toBeNull());
  const answer = holdAnswers(fetch);
  typeStreet("Station R");
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  await nextTick();
  expect(host.querySelector(".animate-spin")).not.toBeNull();
  suggestion()?.click();
  await answer();
  expect(host.querySelector(".animate-spin")).toBeNull();
  expect(suggestion()).toBeNull();
});

it("does not search the street again after a suggestion picked right after a keystroke", async () => {
  const fetch = await mountAddress();
  fetch.mockResolvedValue(places);
  typeStreet("Station");
  await vi.waitFor(() => expect(suggestion()).not.toBeNull());
  typeStreet("Station R");
  await nextTick();
  suggestion()?.click();
  await new Promise((resolve) => setTimeout(resolve, 250));
  expect(suggestion()).toBeNull();
  expect(fetch).toHaveBeenCalledOnce();
});

it("rejects street suggestions reopened by an answer arriving after focus left", async () => {
  const fetch = await mountAddress();
  const answer = holdAnswers(fetch);
  const street = typeStreet("Station");
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
  const house = defined(host.querySelectorAll("input")[1]);
  house.focus();
  await afterBlurDelay();
  await answer();
  expect(document.activeElement).toBe(house);
  expect(host.textContent).not.toContain("Station Road");
  street.focus();
  await nextTick();
  expect(host.textContent).toContain("Station Road");
});

it("rejects Escape wired to a different key or allowed to close the enclosing form", async () => {
  const fetch = await mountAddress();
  fetch.mockResolvedValue(places);
  const street = typeStreet("Station");
  await vi.waitFor(() => expect(host.textContent).toContain("Station Road"));
  const escaped = vi.fn();
  host.addEventListener("keydown", escaped);
  street.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
  );
  await nextTick();
  expect(host.textContent).not.toContain("Station Road");
  expect(escaped).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(street);
  host.removeEventListener("keydown", escaped);
});

it("keeps the country trigger free of an aria-label that would hide its content, 'Show options' being its description", async () => {
  await mountAddress();
  const trigger = countryTrigger();
  expect(trigger.getAttribute("aria-label")).toBeNull();
  expect(trigger.getAttribute("aria-description")).toBe(
    t("dms.a11y.show_options"),
  );
});
