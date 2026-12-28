// @vitest-environment jsdom
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  expectTypeOf,
  it,
  vi,
} from "vitest";
import type { FormComponents } from "@antelopejs/interface-dms/base/form-schema";
import {
  type App,
  computed,
  createApp,
  defineComponent,
  h,
  inject,
  nextTick,
  provide,
  ref,
  watch,
} from "vue";
import { defu } from "defu";
import type { DataType } from "../layers/dms-core/app/composables/data-types/useDataType";
import { isObject } from "../layers/dms-core/app/utils/type-check";
import { createI18n } from "vue-i18n";
import coreEn from "../layers/dms-core/app/entries/i18n/locales/core-en-GB.json";
import coreFr from "../layers/dms-core/app/entries/i18n/locales/core-fr-FR.json";
import uiEn from "../layers/dms-ui/app/entries/i18n/locales/ui-en-GB.json";
import uiFr from "../layers/dms-ui/app/entries/i18n/locales/ui-fr-FR.json";
import { formFieldInjectionKey } from "@nuxt/ui/composables/useFormField";
import { FORM_CONTROL_ERRORS_KEY } from "../layers/dms-ui/app/entries/composables/form/formControlErrors";
import {
  formatIdentifier,
  type IdentifierKind,
  type IdentifierRule,
  readIdentifier,
} from "../layers/dms-ui/app/entries/utils/legalIdentifier";

const i18n = createI18n({
  legacy: false,
  locale: "en-GB",
  fallbackLocale: "en-GB",
  messages: { "en-GB": defu(uiEn, coreEn), "fr-FR": defu(uiFr, coreFr) },
});

describe("the identifier input's options", () => {
  it("need a country for a company number, and take a defaultCountry only for a VAT number (fails on one options shape for every identifier)", () => {
    type Options = FormComponents.InputIdentifierOptions;
    expectTypeOf<{ identifier: "company_number" }>().not.toExtend<Options>();
    expectTypeOf<{
      identifier: "company_number";
      country: "XX";
    }>().not.toExtend<Options>();
    expectTypeOf<{
      identifier: "company_number";
      country: "BE";
    }>().toExtend<Options>();
    expectTypeOf<{
      identifier: "iban";
      defaultCountry: string;
    }>().not.toExtend<Options>();
    expectTypeOf<{
      identifier: "bic";
      country: "BE";
    }>().not.toExtend<Options>();
    expectTypeOf<{
      identifier: "vat_number";
      defaultCountry: string;
    }>().toExtend<Options>();
  });

  it("are what the browser reads a value with (fails when the server and the browser name the identifiers apart)", () => {
    expectTypeOf<IdentifierKind>().toEqualTypeOf<FormComponents.IdentifierKind>();
    expectTypeOf<FormComponents.InputIdentifierOptions>().toExtend<IdentifierRule>();
  });
});

describe("the identifier rules the input checks with", () => {
  const cases: [IdentifierRule, string, string | undefined][] = [
    [{ identifier: "iban" }, "be68 5390 0754 7034", "BE68539007547034"],
    [
      { identifier: "iban" },
      "FR14 2004 1010 0505 0001 3M02 606",
      "FR1420041010050500013M02606",
    ],
    [{ identifier: "iban" }, "BE68 5390 0754 7035", undefined],
    [{ identifier: "iban" }, "BE68 5390 0754", undefined],
    [{ identifier: "bic" }, "exam be bb", "EXAMBEBB"],
    [{ identifier: "bic" }, "EXAM BE BB 123", "EXAMBEBB123"],
    [{ identifier: "bic" }, "EXAM1EBB", undefined],
    [{ identifier: "vat_number" }, "be 0123.456.749", "BE0123456749"],
    [{ identifier: "vat_number" }, "BE0123456789", undefined],
    [{ identifier: "vat_number" }, "DE 123 456 788", "DE123456788"],
    [{ identifier: "vat_number" }, "DE123456789", undefined],
    [{ identifier: "vat_number" }, "FR 11 123 456 782", "FR11123456782"],
    [{ identifier: "vat_number" }, "FR12123456782", undefined],
    [{ identifier: "vat_number" }, "IT 1234 5678 903", "IT12345678903"],
    [{ identifier: "vat_number" }, "LU 1234 5613", "LU12345613"],
    [{ identifier: "vat_number" }, "GR 123456789", "EL123456789"],
    [{ identifier: "vat_number" }, "0123456749", undefined],
    [
      { identifier: "vat_number", defaultCountry: "BE" },
      "0123.456.749",
      "BE0123456749",
    ],
    [{ identifier: "vat_number", defaultCountry: "GB" }, "GD001", "GBGD001"],
    [
      { identifier: "vat_number", defaultCountry: "FR" },
      "AB 123 456 789",
      "FRAB123456789",
    ],
    [
      { identifier: "company_number", country: "BE" },
      "BE 123 456 749",
      "0123456749",
    ],
    [
      { identifier: "company_number", country: "BE" },
      "0123.456.789",
      undefined,
    ],
    [
      { identifier: "company_number", country: "FR" },
      "123 456 782",
      "123456782",
    ],
    [{ identifier: "company_number", country: "FR" }, "123 456 789", undefined],
  ];

  it.each(cases)("%o reads %s as %s", (rule, typed, stored) => {
    expect(readIdentifier(typed, rule)).toBe(stored);
  });

  it("prints an IBAN by four and a company number as its country writes it, the others as stored", () => {
    expect(formatIdentifier("BE68539007547034", { identifier: "iban" })).toBe(
      "BE68 5390 0754 7034",
    );
    expect(
      formatIdentifier("0123456749", {
        identifier: "company_number",
        country: "BE",
      }),
    ).toBe("0123.456.749");
    expect(
      formatIdentifier("123456782", {
        identifier: "company_number",
        country: "FR",
      }),
    ).toBe("123 456 782");
    expect(formatIdentifier("BE0123456749", { identifier: "vat_number" })).toBe(
      "BE0123456749",
    );
  });
});

const model = ref<string | null | undefined>();
const reported = new Map<string, string | undefined>();
let typeText: (text: string) => void = () => {};
let blurText: () => void = () => {};
let app: App | undefined;
let host: HTMLDivElement;

async function flush(): Promise<void> {
  for (let tick = 0; tick < 4; tick++) await nextTick();
}

const UInputStub = defineComponent({
  props: { modelValue: { type: String, default: "" } },
  emits: ["update:modelValue", "blur"],
  setup(props, { emit }) {
    typeText = (text) => emit("update:modelValue", text);
    blurText = () => emit("blur");
    return () => h("input", { value: props.modelValue, "data-text": "" });
  },
});

async function mount(props: IdentifierRule): Promise<void> {
  const { default: InputIdentifier } =
    await import("../layers/dms-ui/app/components/form/components/InputIdentifier.vue");
  const Field = defineComponent({
    setup() {
      provide(
        formFieldInjectionKey,
        computed(() => ({ name: "iban", ariaId: "field-iban" })),
      );
      provide(FORM_CONTROL_ERRORS_KEY, {
        report: (field: string, message: string | undefined) =>
          reported.set(field, message),
      });
      return () =>
        h(InputIdentifier, {
          ...props,
          modelValue: model.value,
          "onUpdate:modelValue": (value: string | null | undefined) => {
            model.value = value;
          },
        });
    },
  });
  app = createApp(Field);
  app.component("UInput", UInputStub);
  app.mount(host);
  await flush();
}

const shown = () => host.querySelector<HTMLInputElement>("[data-text]")?.value;

beforeEach(() => {
  for (const [name, value] of Object.entries({
    computed,
    ref,
    watch,
    inject,
  })) {
    vi.stubGlobal(name, value);
  }
  vi.stubGlobal("useI18n", () => i18n.global);
  i18n.global.locale.value = "en-GB";
  model.value = undefined;
  reported.clear();
  host = document.createElement("div");
  document.body.append(host);
});

afterEach(() => {
  app?.unmount();
  host.remove();
  vi.unstubAllGlobals();
});

describe("InputIdentifier", () => {
  it("stores what it reads in its canonical form and shows it grouped once the field is left (fails on a plain text input)", async () => {
    await mount({ identifier: "iban" });
    typeText("be68 5390 0754 7034");
    await flush();
    expect(model.value).toBe("BE68539007547034");
    blurText();
    await flush();
    expect(shown()).toBe("BE68 5390 0754 7034");
    expect(reported.get("iban")).toBeUndefined();
  });

  it("shows a stored value as printed", async () => {
    model.value = "0123456749";
    await mount({ identifier: "company_number", country: "BE" });
    expect(shown()).toBe("0123.456.749");
  });

  it("refuses on blur what it cannot read, in the user's language, and clears the error as soon as the value reads (fails without the client check)", async () => {
    i18n.global.locale.value = "fr-FR";
    await mount({ identifier: "iban" });
    typeText("BE68 5390 0754 7035");
    await flush();
    expect(reported.get("iban")).toBeUndefined();
    blurText();
    await flush();
    expect(model.value).toBe("BE68 5390 0754 7035");
    expect(reported.get("iban")).toBe(
      "Saisissez un IBAN valide, sans faute de frappe.",
    );

    typeText("BE68 5390 0754 7034");
    await flush();
    expect(reported.get("iban")).toBeUndefined();
  });

  it("drops the refusal of a typed text once the form sets another value", async () => {
    model.value = "BE68539007547034";
    await mount({ identifier: "iban" });
    typeText("BE00");
    await flush();
    blurText();
    await flush();
    expect(reported.get("iban")).toBeDefined();

    model.value = "BE68539007547034";
    await flush();
    expect(shown()).toBe("BE68 5390 0754 7034");
    expect(reported.get("iban")).toBeUndefined();
  });

  it("shows the typed value again when the form writes another one and then puts it back (fails when it keeps showing the other one)", async () => {
    await mount({ identifier: "vat_number" });
    typeText("BE0123456749");
    await flush();
    model.value = "DE123456788";
    await flush();
    expect(shown()).toBe("DE123456788");
    model.value = "BE0123456749";
    await flush();
    expect(shown()).toBe("BE0123456749");
  });

  it("refuses nothing once emptied", async () => {
    await mount({ identifier: "bic" });
    typeText("EXAM");
    await flush();
    blurText();
    await flush();
    expect(reported.get("iban")).toBe(
      "Enter a valid BIC, 8 or 11 letters and digits.",
    );
    typeText("");
    await flush();
    blurText();
    await flush();
    expect(reported.get("iban")).toBeUndefined();
    expect(model.value).toBe("");
  });
});

describe("identifier cells", () => {
  it("draw an IBAN by four and a company number in its input's country (fails when the cell shows the stored form)", async () => {
    const formatters = new Map<string, DataType["formatter"]>();
    vi.stubGlobal("h", h);
    vi.stubGlobal("isObject", isObject);
    for (const name of [
      "formatNumber",
      "formatPrice",
      "formatPercentage",
      "formatTimeSpan",
      "formatDate",
    ]) {
      vi.stubGlobal(name, () => "");
    }
    vi.stubGlobal("useDataTypes", () => ({
      registerDataType: (dataType: DataType) =>
        formatters.set(dataType.id, dataType.formatter),
    }));
    const { registerDefaultDataTypes } =
      await import("../layers/dms-ui/app/entries/composables/data-types/registerDefaults");
    registerDefaultDataTypes();
    expect(formatters.get("iban")?.default("BE68539007547034", "en-GB")).toBe(
      "BE68 5390 0754 7034",
    );
    expect(
      formatters.get("company_number")?.default("0123456749", "en-GB", {
        identifier: "company_number",
        country: "BE",
      }),
    ).toBe("0123.456.749");
    expect(formatters.get("bic")?.default("", "en-GB")).toBeNull();
  });
});
