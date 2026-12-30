// @vitest-environment jsdom
import { expect, it } from "vitest";
import { defineComponent, h } from "vue";
import {
  createControlInputHarness,
  flushControl as flush,
} from "./helpers/control-input-harness";

const {
  i18n,
  model,
  reported,
  host,
  shown,
  type: typeNumber,
  blur: blurNumber,
  mount: mountInput,
} = createControlInputHarness("phone", "data-number");

let pickCountry: (code: string) => void = () => {};

interface CountryItem {
  value: string;
  label: string;
}

const USelectMenuStub = defineComponent({
  props: {
    modelValue: { type: String, default: undefined },
    items: { type: Array<CountryItem>, default: () => [] },
  },
  emits: ["update:modelValue"],
  setup(props, { emit, slots }) {
    pickCountry = (code) => emit("update:modelValue", code);
    return () => [
      h(
        "button",
        { "data-country": props.modelValue ?? "" },
        slots.default?.(),
      ),
      h(
        "ul",
        props.items.map((item) =>
          h("li", { "data-item": item.value }, [
            h("span", { "data-label": "" }, item.label),
            slots["item-trailing"]?.({ item }),
          ]),
        ),
      ),
      h("p", { "data-empty": "" }, slots.empty?.({ searchTerm: "zz" })),
    ];
  },
});

async function mount(props: {
  defaultCountry?: string;
  requiredPrefix?: boolean;
}): Promise<void> {
  const { default: InputPhone } =
    await import("../layers/dms-ui/app/components/form/components/InputPhone.vue");
  await mountInput(InputPhone, props, (mountedApp) => {
    mountedApp.component("USelectMenu", USelectMenuStub);
    mountedApp.component(
      "UIcon",
      defineComponent({ setup: () => () => h("i") }),
    );
  });
}

const selected = () =>
  host().querySelector("[data-country]")?.getAttribute("data-country");
const trigger = () =>
  host().querySelector("[data-country]")?.textContent?.trim();
const listed = (code: string) =>
  host().querySelector(`[data-item="${code}"] [data-label]`)?.textContent;

it("starts on defaultCountry and stores a national number in E.164", async () => {
  await mount({ defaultCountry: "BE" });
  expect(selected()).toBe("BE");

  typeNumber("0494669443");
  await flush();
  expect(model.value).toBe("+32494669443");
  expect(shown()).toBe("0494 66 94 43");

  blurNumber();
  await flush();
  expect(shown()).toBe("+32 494 66 94 43");
  expect(reported.get("phone")).toBeUndefined();
});

it("shows a stored value internationally, on its country", async () => {
  model.value = "+33123456789";
  await mount({ defaultCountry: "BE" });
  expect(shown()).toBe("+33 1 23 45 67 89");
  expect(selected()).toBe("FR");
});

it("selects the country a typed prefix names", async () => {
  await mount({ defaultCountry: "BE" });
  typeNumber("0033 1 23 45 67 89");
  await flush();
  expect(selected()).toBe("FR");
  expect(shown()).toBe("+33 1 23 45 67 89");
  expect(model.value).toBe("+33123456789");
});

it("keeps a number it cannot read as typed and refuses it on blur", async () => {
  await mount({ defaultCountry: "BE" });
  typeNumber("12");
  await flush();
  blurNumber();
  await flush();
  expect(model.value).toBe("12");
  expect(reported.get("phone")).toBe(
    "Enter a valid phone number, with its country.",
  );

  typeNumber("0494669443");
  await flush();
  expect(reported.get("phone")).toBeUndefined();
});

it("drops the refusal of a typed number once the form sets another value", async () => {
  model.value = "+32494669443";
  await mount({ defaultCountry: "BE" });
  typeNumber("12");
  await flush();
  blurNumber();
  await flush();
  expect(reported.get("phone")).toBeDefined();

  model.value = "+32494669443";
  await flush();
  expect(shown()).toBe("+32 494 66 94 43");
  expect(reported.get("phone")).toBeUndefined();
});

it("goes back to defaultCountry with a stored number that names no country (fails when a discarded edit leaves the number in the country picked)", async () => {
  model.value = "0494 66 94 43";
  await mount({ defaultCountry: "BE" });
  pickCountry("FR");
  await flush();
  expect(selected()).toBe("FR");

  model.value = "0494 66 94 43";
  await flush();
  expect(shown()).toBe("0494 66 94 43");
  expect(selected()).toBe("BE");
});

it("refuses nothing it cannot read without defaultCountry or requiredPrefix", async () => {
  await mount({});
  typeNumber("0494669443");
  await flush();
  blurNumber();
  await flush();
  expect(model.value).toBe("0494669443");
  expect(reported.get("phone")).toBeUndefined();
});

it("reads the number again in the country picked", async () => {
  await mount({ requiredPrefix: true });
  typeNumber("0494669443");
  await flush();
  expect(model.value).toBe("0494669443");

  pickCountry("BE");
  await flush();
  expect(model.value).toBe("+32494669443");
});

it("keeps what the user deleted instead of formatting it back", async () => {
  await mount({ defaultCountry: "US" });
  typeNumber("2025550");
  await flush();
  const formatted = shown() ?? "";
  typeNumber(formatted.slice(0, -1));
  await flush();
  expect(shown()).toBe(formatted.slice(0, -1));
});

it("shows the selected country's code and calling code, and lists each country with its calling code", async () => {
  await mount({ defaultCountry: "BE" });
  expect(trigger()).toBe("BE +32");
  expect(host().querySelector('[data-item="BE"]')?.textContent).toBe(
    "Belgium+32",
  );
});

it("names the countries as the DMS translations do, and offers none they leave out", async () => {
  await mount({ defaultCountry: "BE" });
  expect(listed("BA")).toBe("Bosnia and Herzegovina");
  expect(host().querySelector('[data-item="XK"]')).toBeNull();
});

it("speaks the user's language: French message and country names", async () => {
  i18n.global.locale.value = "fr-FR";
  await mount({ defaultCountry: "BE" });
  expect(listed("BE")).toBe("Belgique");
  expect(listed("DE")).toBe("Allemagne");
  expect(host().querySelector("[data-empty]")?.textContent).toBe(
    "Aucun pays ne correspond à « zz ».",
  );

  typeNumber("12");
  await flush();
  blurNumber();
  await flush();
  expect(reported.get("phone")).toBe(
    "Saisissez un numéro de téléphone valide, avec son pays.",
  );
});
