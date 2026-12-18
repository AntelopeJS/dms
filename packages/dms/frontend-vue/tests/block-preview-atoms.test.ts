// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  COMPONENT_ATOMS,
  ROLES,
  SETTING_CHOICES,
  SETTING_STEPS,
  type AtomSettingKey,
  type ComponentAtom,
} from "@antelopejs/dms-design";
import { reactive } from "vue";
import type { AtomConfigs } from "../layers/dms-ui/app/entries/composables/block-preview/previewVariables";
import type { DesignJsonObject } from "../layers/dms-ui/app/entries/utils/designSystem";
import { compiledComponents } from "./helpers/mockup-design-values";
import {
  accepts,
  FakeResizeObserver,
  message,
  mountPreview,
  parentIsStudio,
  postFromParent,
  unmountPreview,
} from "./helpers/preview-frame";

const NAMED_VALUES = new Map<string, readonly string[]>([
  ...Object.entries(SETTING_STEPS),
  ...Object.entries(SETTING_CHOICES),
]);

const settingValues = (
  atom: ComponentAtom,
  key: AtomSettingKey,
): readonly string[] => {
  if (key === "fill") return atom.fills;
  if (key === "color") return ROLES;
  const values = NAMED_VALUES.get(key);
  if (values === undefined) throw new Error(`${key} has no values`);
  return values;
};

/** Settings that touch every key of the atom at every scope it takes, one value of each per step of the longest list. */
function everySetting(atom: ComponentAtom): DesignJsonObject[] {
  const scopes = atom.scoped
    ? [
        "*",
        ...ROLES,
        ...ROLES.flatMap((role) => atom.fills.map((fill) => `${role}-${fill}`)),
      ]
    : ["*"];
  const longest = Math.max(
    ...atom.keys.map((key) => settingValues(atom, key).length),
  );
  return Array.from({ length: longest }, (_, step) =>
    Object.fromEntries(
      scopes.map((scope) => [
        scope,
        Object.fromEntries(
          atom.keys
            .filter(
              (key) =>
                scope === "*" ||
                (key !== "fill" &&
                  key !== "color" &&
                  !Object.hasOwn(SETTING_CHOICES, key)),
            )
            .map((key) => {
              const values = settingValues(atom, key);
              return [key, values.at(step % values.length) ?? ""];
            }),
        ),
      ]),
    ),
  );
}

describe("the atoms of a design system in the variables message", () => {
  it.each([...COMPONENT_ATOMS.keys()])(
    "accepts every rule and default variant the design compiler writes for the %s, at every scope and step (fails when the grammar drifts from the compiler, and an atom of the closed list is dropped)",
    (name) => {
      const atom = COMPONENT_ATOMS.get(name);
      if (!atom) throw new Error(`${name} is not an atom of the closed list`);
      for (const settings of everySetting(atom)) {
        const atoms = compiledComponents({ [name]: settings });
        expect(accepts({ atoms })).toBe(true);
      }
    },
  );

  it("accepts the rules of every atom of the closed list set at once, and none (fails when the closed list is carried as a fixed subset)", () => {
    const everything = Object.fromEntries(
      [...COMPONENT_ATOMS].map(([name, atom]) => [
        name,
        Object.assign({}, ...everySetting(atom)),
      ]),
    );
    const atoms = compiledComponents(everything);
    expect(atoms.css).not.toBe("");
    expect(accepts({ atoms })).toBe(true);
    expect(accepts({ atoms: { css: "", ui: {} } })).toBe(true);
  });
});

describe("the atoms of a design system refused in the variables message", () => {
  const RULE =
    '[data-dms-design-surface] :is(.dms-atom--button, [data-dms-atom~="button"])';
  const layer = (...rules: string[]) =>
    `@layer utilities {\n${rules.join("\n")}\n}\n`;

  it.each([
    [
      "a url() value",
      layer(`  ${RULE} { border-radius: url(https://example.test/x); }`),
    ],
    [
      "a brace in the selector",
      layer(`  ${RULE} } body { border-radius: 0; }`),
    ],
    [
      "a property outside the settings'",
      layer(`  ${RULE} { position: fixed; }`),
    ],
    [
      "a selector off the design surface",
      layer(
        '  :is(.dms-atom--button, [data-dms-atom~="button"]) { border-radius: 0; }',
      ),
    ],
    [
      "a second selector in the list, which the surface does not scope",
      layer(`  ${RULE}, body { border-radius: 0; }`),
    ],
    ["a comment", layer(`  ${RULE} { border-radius: 0; } /* x */`)],
    ["a rule outside the layer", `  ${RULE} { border-radius: 0; }\n`],
    [
      "an import after the rules",
      `${layer(`  ${RULE} { border-radius: 0; }`)}@import url(x);\n`,
    ],
    [
      "a property outside the settings' after one of them",
      layer(`  ${RULE} { border-radius: 0; color: red; }`),
    ],
    ["a declaration without a value", layer(`  ${RULE} { border-radius: ; }`)],
  ])(
    "refuses %s in the rules (fails when the frame takes a stylesheet the compiler does not write)",
    (_case, css) => {
      expect(accepts({ atoms: { css, ui: {} } })).toBe(false);
    },
  );

  it("refuses more rules than the closed list can write (fails when the length of the rules is unbounded)", () => {
    const rule = `  ${RULE} { border-radius: 0; }`;
    expect(
      accepts({
        atoms: {
          css: layer(...Array.from({ length: 1025 }, () => rule)),
          ui: {},
        },
      }),
    ).toBe(false);
    expect(
      accepts({
        atoms: {
          css: layer(...Array.from({ length: 1024 }, () => rule)),
          ui: {},
        },
      }),
    ).toBe(true);
  });

  it.each([
    [
      "a key off the closed list",
      { carousel: { defaultVariants: { variant: "soft" } } },
    ],
    [
      "an inherited key",
      { constructor: { defaultVariants: { variant: "soft" } } },
    ],
    [
      "a default other than variant and color",
      { button: { defaultVariants: { size: "xl" } } },
    ],
    [
      "a variant that is not a name",
      { button: { defaultVariants: { variant: "a;b" } } },
    ],
    [
      "a variant that is not a string",
      { button: { defaultVariants: { variant: 1 } } },
    ],
    [
      "a field of the atom other than defaultVariants",
      { button: { theme: {} } },
    ],
  ])(
    "refuses %s in the default variants (fails when the frame writes any key or value into the app config)",
    (_case, ui) => {
      expect(accepts({ atoms: { css: "", ui } })).toBe(false);
    },
  );

  it("refuses atoms with a field other than the rules and the default variants (fails when a payload rides along)", () => {
    expect(accepts({ atoms: { css: "", ui: {}, script: "x" } })).toBe(false);
    expect(accepts({ atoms: { css: "" } })).toBe(false);
  });
});

describe("the preview drawing the atoms of a design system", () => {
  const platformUi = () =>
    reactive<AtomConfigs>({
      button: {
        defaultVariants: { color: "primary", variant: "solid", size: "md" },
      },
      input: { defaultVariants: { variant: "soft" } },
      icons: {},
    });
  const squareOutline = compiledComponents({
    button: { "*": { radius: "none", fill: "outline" } },
  });

  beforeEach(() => {
    vi.stubGlobal("ResizeObserver", FakeResizeObserver);
    parentIsStudio();
  });

  afterEach(() => {
    unmountPreview();
    document.head.innerHTML = "";
    document.body.innerHTML = "";
    document.documentElement.removeAttribute("data-dms-design-surface");
    vi.unstubAllGlobals();
  });

  const atomStyle = () =>
    document.head.querySelector("style[data-dms-preview-atoms]");

  it("puts the rules in the page, marks it a design surface and gives the atoms the system's default variants over the DMS default's, not the platform's (fails when the frame draws the platform's settings under another system)", () => {
    const ui = platformUi();
    mountPreview(ui);
    postFromParent(message({ atoms: squareOutline }));

    expect(atomStyle()?.textContent).toBe(squareOutline.css);
    expect(atomStyle()?.textContent).toContain("border-radius: 0;");
    expect(
      document.documentElement.hasAttribute("data-dms-design-surface"),
    ).toBe(true);
    expect(ui.button).toEqual({
      defaultVariants: { color: "primary", variant: "outline", size: "md" },
    });
    expect(ui.input).toEqual({ defaultVariants: { variant: "outline" } });
    expect(ui.badge).toEqual({
      defaultVariants: { color: "primary", variant: "soft" },
    });
  });

  it("takes the rules, the mark and the default variants off with a message without atoms, and gives the app config's own back (fails when a mockup on another system leaves its atoms on the page after the platform's comes back)", () => {
    const ui = platformUi();
    mountPreview(ui);
    postFromParent(message({ atoms: squareOutline }));
    postFromParent(message({}));

    expect(atomStyle()).toBeNull();
    expect(
      document.documentElement.hasAttribute("data-dms-design-surface"),
    ).toBe(false);
    expect(ui).toEqual(platformUi());
  });

  it("replaces the rules and the defaults of the last set on a live edit, keeping the app config's own underneath (fails when an edit stacks on the last one or the platform's defaults are lost)", () => {
    const ui = platformUi();
    mountPreview(ui);
    postFromParent(message({ atoms: squareOutline }));
    const soft = compiledComponents({
      button: { "*": { radius: "full", fill: "soft" } },
    });
    postFromParent(message({ atoms: soft }));

    expect(
      document.head.querySelectorAll("style[data-dms-preview-atoms]"),
    ).toHaveLength(1);
    expect(atomStyle()?.textContent).toBe(soft.css);
    expect(ui.button).toEqual({
      defaultVariants: { color: "primary", variant: "soft", size: "md" },
    });

    postFromParent(message({ atoms: { css: "", ui: {} } }));
    expect(atomStyle()?.textContent).toBe("");
    expect(ui.button).toEqual({
      defaultVariants: { color: "primary", variant: "solid", size: "md" },
    });
  });

  it("keeps the atoms it holds when a message with refused atoms comes (fails when a refused stylesheet reaches the page or clears the standing one)", () => {
    const ui = platformUi();
    mountPreview(ui);
    postFromParent(message({ atoms: squareOutline }));
    postFromParent(
      message({
        atoms: { css: "body { display: none }", ui: {} },
      }),
    );

    expect(atomStyle()?.textContent).toBe(squareOutline.css);
    expect(ui.button).toMatchObject({
      defaultVariants: { variant: "outline" },
    });
  });
});
