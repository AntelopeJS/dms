// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createApp,
  defineComponent,
  h,
  nextTick,
  ref,
  type App,
  type Component,
  type FunctionalComponent,
} from "vue";
import "@antelopejs/interface-dms/base/data-types";
import { FormComponents } from "@antelopejs/interface-dms/base/form-schema";
import { CreateDataType } from "@antelopejs/interface-dms/component-options/data-type";
import AtomVariants from "../layers/dms-ui/app/entries/components/block-preview/design-system/components/AtomVariants";
import DesignInputSample from "../layers/dms-ui/app/entries/components/block-preview/design-system/components/DesignInputSample";
import InputStates from "../layers/dms-ui/app/entries/components/block-preview/design-system/components/InputStates";
import {
  INPUT_FAMILIES,
  INPUT_ROWS,
  REGISTRY_FAMILIES,
  type RegistryVariant,
  type SampleState,
} from "../layers/dms-ui/app/entries/utils/designRegistry";
import { resolveSampleTexts } from "../layers/dms-ui/app/entries/utils/designInputs";
import { isFunction } from "../layers/dms-core/app/utils/type-check";
import { DECLARED_DATA_TYPE_IDS } from "./helpers/declared-data-types";
import { defined } from "./helpers/defined";
import { UIcon } from "./helpers/mockup-runtime";

const INPUTS = defined(
  REGISTRY_FAMILIES.find((family) => family.id === "inputs"),
);
const ROWS = INPUT_FAMILIES.flatMap((family) => family.rows);

interface FormComponentInfo {
  componentName?: string;
}
type FormComponentMaker = (options: Record<string, never>) => FormComponentInfo;

const isMaker = (value: unknown): value is FormComponentMaker =>
  isFunction(value);
const FORM_COMPONENT_NAMES = new Set<string>();
for (const make of Object.values<unknown>(FormComponents)) {
  if (!isMaker(make)) continue;
  const name = make({}).componentName;
  if (name !== undefined) FORM_COMPONENT_NAMES.add(name);
}

const REGISTERED = DECLARED_DATA_TYPE_IDS;

const BUILT_ONLY_WITH_OPTIONS: ReadonlySet<string> = new Set([
  "array",
  "company_number",
  "relation",
  "cascader_relation",
]);

function declaredControls(): Map<string, string | undefined> {
  return new Map(
    REGISTERED.map((id) => [
      id,
      BUILT_ONLY_WITH_OPTIONS.has(id)
        ? undefined
        : CreateDataType(id, {}).inputComponent().componentName,
    ]),
  );
}

describe("the Inputs card's table", () => {
  it("has a row for every data type the interface registers (fails when a declared type is missing from the card)", () => {
    const drawn = new Set(ROWS.flatMap((row) => (row.type ? [row.type] : [])));

    const missing = REGISTERED.filter((id) => !drawn.has(id));

    expect(REGISTERED.length).toBeGreaterThanOrEqual(29);
    expect(missing).toEqual([]);
  });

  it("draws each type with the control it declares, never a lookalike (fails when a row names another control than its type's input)", () => {
    const declared = declaredControls();

    const drawsDeclared = (type: string): boolean =>
      ROWS.some(
        (row) => row.type === type && row.component === declared.get(type),
      );

    const wrong = ROWS.filter(
      (row) =>
        row.type !== undefined &&
        declared.get(row.type) !== undefined &&
        !drawsDeclared(row.type),
    ).map((row) => row.variant);

    expect(wrong).toEqual([]);
    expect(
      [...declared.values()].filter((name) => name !== undefined).length,
    ).toBeGreaterThan(20);
  });

  it("names only controls of the form's component list (fails when a row draws a Nuxt UI control or a name nothing registers)", () => {
    const unknown = ROWS.flatMap((row) =>
      row.component && !FORM_COMPONENT_NAMES.has(row.component)
        ? [`${row.variant}: ${row.component}`]
        : [],
    );

    expect(unknown).toEqual([]);
  });

  it("lists each variant once, grouped by family in the order the card draws them (fails when the card's variants or groups drift from the table)", () => {
    const keys = ROWS.map((row) => row.variant);

    expect(new Set(keys).size).toBe(keys.length);
    expect(INPUTS.variants.map((sample) => sample.variant)).toEqual(keys);
    expect(
      INPUTS.groups?.map((group) => group.variants.map((v) => v.variant)),
    ).toEqual(
      INPUT_FAMILIES.map((family) => family.rows.map((r) => r.variant)),
    );
    expect(INPUTS.variants.every((sample) => sample.atom === "input")).toBe(
      true,
    );
  });

  it("keeps the variants the mockup counts for a table's search and a plain input (fails when an id the usage counts is renamed)", () => {
    expect(INPUT_ROWS.has("search")).toBe(true);
    expect(INPUT_ROWS.has("default")).toBe(true);
  });

  it("gives a relation the row its value is, as the form hands it, and a search URL no one calls (fails when the preview would fetch the related rows to label its value)", () => {
    const relation = defined(INPUT_ROWS.get("relation"));

    expect(relation.options?.initialValue).toMatchObject({
      value: relation.value,
    });
    expect(relation.options?.searchUrl).toMatch(/never/);
    expect(INPUT_ROWS.get("cascader_relation")?.value).toBeUndefined();
  });
});

describe("resolveSampleTexts", () => {
  it("resolves the texts written $key at any depth and keeps the rest (fails when a select's labels reach the control as raw keys)", () => {
    const answer = resolveSampleTexts(
      { items: [{ label: "$a.b", value: "x" }], rows: 2, on: true, none: null },
      (key) => `<${key}>`,
    );

    expect(answer).toEqual({
      items: [{ label: "<$a.b>", value: "x" }],
      rows: 2,
      on: true,
      none: null,
    });
  });
});

const UFormField: FunctionalComponent<{ label?: string; error?: string }> = (
  props,
  { slots },
) =>
  h("div", { "data-field": "" }, [
    h("label", props.label),
    slots.default?.(),
    props.error ? h("p", { role: "alert" }, props.error) : null,
  ]);
UFormField.props = ["label", "error"];

const DmsDisplayValue: FunctionalComponent<{ type?: string }> = (props) =>
  h("output", { "data-display": props.type });
DmsDisplayValue.props = ["type", "modelValue"];

const Control: Component = defineComponent({
  props: { disabled: Boolean, modelValue: { type: null, default: undefined } },
  setup(props) {
    return () =>
      h("input", {
        "data-control": JSON.stringify(props.modelValue) ?? "",
        disabled: props.disabled,
      });
  },
});

let app: App | undefined;
let host: HTMLElement;
let resolved: string[];

beforeEach(() => {
  resolved = [];
  vi.stubGlobal("useI18n", () => ({ t: (key: string) => key, te: () => true }));
  vi.stubGlobal("useTranslation", () => ({
    processI18n: (key: string) => key,
  }));
  vi.stubGlobal("resolveDmsComponent", (name: string) => {
    resolved.push(name);
    return Control;
  });
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  host?.remove();
  vi.unstubAllGlobals();
});

async function mount(render: () => ReturnType<typeof h>): Promise<void> {
  host = document.createElement("div");
  document.body.append(host);
  app = createApp({ render });
  app.component("UFormField", UFormField);
  app.component("DmsDisplayValue", DmsDisplayValue);
  app.component("UIcon", UIcon);
  app.component("USkeleton", () => h("i"));
  app.mount(host);
  await nextTick();
  await nextTick();
}

describe("an input sample", () => {
  it("looks its control up by the FormComponents name of its row, in a field with a label (fails when it draws a lookalike or a bare control)", async () => {
    await mount(() => h(DesignInputSample, { variant: "email" }));

    expect(resolved).toEqual(["dms-input-email"]);
    expect(host.querySelector("[data-field] label")?.textContent).toBe(
      "dms.mockup.design_system.variant_input_email",
    );
    expect(host.querySelector("[data-control]")).not.toBeNull();
  });

  it.each([
    ["invalid", true],
    ["rest", false],
    ["hover", false],
  ] as const)(
    "shows its field's error in the %s state: %s (fails when invalid draws the control alone, or rest draws an error)",
    async (state, hasError) => {
      await mount(() => h(DesignInputSample, { variant: "email", state }));

      expect(host.querySelector("[role=alert]") !== null).toBe(hasError);
    },
  );

  it("disables its control in the disabled state and draws the read-only display of its type in the read-only state (fails when either state draws the rest control)", async () => {
    await mount(() =>
      h("div", [
        h(DesignInputSample, { variant: "email", state: "disabled" }),
        h(DesignInputSample, { variant: "iban", state: "readonly" }),
      ]),
    );

    expect(
      host.querySelector<HTMLInputElement>("[data-control]")?.disabled,
    ).toBe(true);
    expect(
      host.querySelector("[data-display]")?.getAttribute("data-display"),
    ).toBe("iban");
    expect(host.querySelectorAll("[data-control]")).toHaveLength(1);
  });

  it("is inert, so a click on it never opens a menu that would fetch (fails when the sample takes the click)", async () => {
    await mount(() => h(DesignInputSample, { variant: "relation" }));

    expect(host.firstElementChild?.hasAttribute("inert")).toBe(true);
  });
});

describe("selecting an input on the Inputs card", () => {
  it("shows the states of the clicked input in the inspector, rest first, and no other (fails when the inspector keeps the states of another input or lists a state the row has not)", async () => {
    const selected = ref<RegistryVariant>();
    await mount(() =>
      h("div", [
        h(AtomVariants, {
          family: INPUTS,
          selected: undefined,
          focused: undefined,
          onPick: (sample: RegistryVariant, _state: SampleState) => {
            selected.value = sample;
          },
        }),
        selected.value
          ? h(InputStates, { variant: selected.value })
          : h("p", { "data-nothing": "" }),
      ]),
    );
    expect(host.querySelector("[data-dms-components-input-states]")).toBeNull();

    for (const variant of ["email", "switch", "relation"]) {
      defined(
        host.querySelector<HTMLElement>(
          `[data-dms-design-variant="input:${variant}"]`,
        ),
      ).click();
      await nextTick();

      const shown = [
        ...host.querySelectorAll<HTMLElement>(
          "[data-dms-components-input-state]",
        ),
      ].map((state) => state.dataset.dmsComponentsInputState);
      expect(shown, variant).toEqual([
        "rest",
        ...defined(INPUT_ROWS.get(variant)).states,
      ]);
    }
  });

  it("holds the value of the input selected, not of the one before it (fails when the samples keep their first value)", async () => {
    const variant = ref("email");
    await mount(() =>
      h(InputStates, { variant: { atom: "input", variant: variant.value } }),
    );
    const held = () =>
      host.querySelector<HTMLElement>("[data-control]")?.dataset.control;
    expect(held()).toBe(JSON.stringify(INPUT_ROWS.get("email")?.value));

    variant.value = "tags";
    await nextTick();
    await nextTick();
    expect(held()).toBe(JSON.stringify(INPUT_ROWS.get("tags")?.value));
  });

  it("draws a heading for each family and a figure for each input under it (fails when the groups are flattened)", async () => {
    await mount(() =>
      h(AtomVariants, {
        family: INPUTS,
        selected: undefined,
        focused: undefined,
      }),
    );

    const groups = [
      ...host.querySelectorAll<HTMLElement>("[data-dms-workshop-group]"),
    ];
    expect(groups.map((group) => group.dataset.dmsWorkshopGroup)).toEqual(
      INPUT_FAMILIES.map((family) => family.id),
    );
    for (const [index, family] of INPUT_FAMILIES.entries()) {
      expect(
        groups[index]?.querySelectorAll("[data-dms-design-variant]"),
      ).toHaveLength(family.rows.length);
    }
  });

  it("has no state of its own for an atom that is no input (fails when the inspector draws input states for a button)", async () => {
    await mount(() =>
      h(InputStates, {
        variant: { atom: "button", variant: "primary-default" },
      }),
    );

    expect(host.querySelector("[data-dms-components-input-states]")).toBeNull();
  });
});
