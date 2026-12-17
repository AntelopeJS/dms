import {
  COMPONENT_ATOM_NAMES,
  type ComponentSettings,
  EVERY_INSTANCE,
  isChoiceKey,
  SETTING_CHOICES,
  type ChoiceKey,
} from "./components";
import type { Formulas } from "./formulas";

/** The variables one choice compiles to, each with its CSS value. */
export type ChoiceVariables = Readonly<Record<string, string>>;

type ChoiceValue<K extends ChoiceKey> = (typeof SETTING_CHOICES)[K][number];

type ChoicesOf<K extends ChoiceKey> = {
  readonly [Key in K]: {
    readonly [Value in ChoiceValue<Key>]: ChoiceVariables;
  };
};

/**
 * The variables each named choice of an atom compiles to, by atom, key and
 * value. Every value of a key has its entry, so a choice never compiles to
 * nothing. The variables are DMS formulas: a design system pins one by
 * declaring a token of it.
 */
export type ChoiceFormulas = {
  readonly sidebar: ChoicesOf<"layout">;
  readonly nav: ChoicesOf<"active">;
  readonly iconWell: ChoicesOf<"corners">;
  readonly surface: ChoicesOf<
    "border" | "cardShadow" | "controlShadow" | "translucency" | "blur"
  >;
  readonly chart: ChoicesOf<
    | "barRadius"
    | "legendMarker"
    | "grid"
    | "seriesFill"
    | "donutThickness"
    | "lineWidth"
    | "labelFont"
  >;
  readonly canvas: ChoicesOf<"backdrop">;
  readonly button: ChoicesOf<"primaryFill">;
};

type ChoiceTable = Readonly<
  Record<
    string,
    Readonly<Record<string, Readonly<Record<string, ChoiceVariables>>>>
  >
>;

/**
 * The formulas of the choices the settings make, the first value of a key
 * where they make none. They read the page's colours, so each sits in the
 * light and the dark block, where a `.dark` set on a part of the page
 * resolves it again.
 */
export function chosenFormulas(
  table: ChoiceFormulas | undefined,
  components: ComponentSettings,
): Formulas {
  const choices: ChoiceTable = table ?? {};
  const variables = new Map<string, string>();
  for (const [atom, keys] of Object.entries(choices)) {
    const name = COMPONENT_ATOM_NAMES.find((candidate) => candidate === atom);
    if (name === undefined) continue;
    for (const [key, values] of Object.entries(keys)) {
      if (!isChoiceKey(key)) continue;
      const chosen =
        components[name]?.[EVERY_INSTANCE]?.[key] ?? SETTING_CHOICES[key][0];
      for (const [variable, css] of Object.entries(values[chosen] ?? {})) {
        variables.set(variable, css);
      }
    }
  }
  const declarations = Object.fromEntries(variables);
  return variables.size === 0
    ? {}
    : { light: declarations, dark: declarations };
}
