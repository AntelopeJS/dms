import {
  compileDesign,
  type CompiledDesign,
  type DmsDefaultDesign,
} from "@antelopejs/dms-design";

const STUDIO_ROOT = ":root[data-dms-studio]";

const BASE = ":root, :host";
const LIGHT = ":root";
const DARK = ".dark";
const LIGHT_CONTRAST = ":root.dms-increase-contrast";
const DARK_CONTRAST =
  ":root.dms-increase-contrast.dark, .dms-increase-contrast .dark";

const BLOCKS: ReadonlySet<string> = new Set([
  BASE,
  LIGHT,
  DARK,
  LIGHT_CONTRAST,
  DARK_CONTRAST,
]);

const LAYER = /^@layer (\S+) \{$/u;
const RULE = /^ {2}(.+) \{$/u;
const DECLARATION = /^ {4}(--[\w-]+): (.+);$/u;
const ROLE_STEP = /^--ui-color-(.+)-(\d+)$/u;

type Declarations = ReadonlyMap<string, string>;

/** One of the four schemes the Studio's root can be in. */
interface Scheme {
  /** The rule's selector: the Studio's root, under the classes the scheme sets on it. */
  readonly selector: string;
  /** The selectors of the compiled blocks that apply to a root in this scheme, from the weakest to the strongest. */
  readonly blocks: readonly string[];
  /** The default's value of every variable it can resolve in this scheme. */
  readonly values: (design: CompiledDesign) => Readonly<Record<string, string>>;
}

const SCHEMES: readonly Scheme[] = [
  {
    selector: STUDIO_ROOT,
    blocks: [BASE, LIGHT],
    values: ({ resolved }) => resolved.light,
  },
  {
    selector: `${STUDIO_ROOT}.dark`,
    blocks: [BASE, LIGHT, DARK],
    values: ({ resolved }) => resolved.dark,
  },
  {
    selector: `${STUDIO_ROOT}.dms-increase-contrast`,
    blocks: [BASE, LIGHT, LIGHT_CONTRAST],
    values: ({ increasedContrast }) => increasedContrast.light,
  },
  {
    selector: `${STUDIO_ROOT}.dms-increase-contrast.dark`,
    blocks: [BASE, LIGHT, DARK, LIGHT_CONTRAST, DARK_CONTRAST],
    values: ({ increasedContrast }) => increasedContrast.dark,
  },
];

/** The declarations of each rule `css` holds in its `theme` and `dms` layers, by selector. */
function declaredBySelector(css: string): ReadonlyMap<string, Declarations> {
  const rules = new Map<string, Map<string, string>>();
  let layer: string | undefined;
  let rule: Map<string, string> | undefined;
  for (const line of css.split("\n")) {
    const opened = LAYER.exec(line);
    if (opened !== null) {
      layer = opened[1];
      continue;
    }
    if (line === "}") {
      layer = undefined;
      continue;
    }
    if (layer !== "theme" && layer !== "dms") continue;
    const selector = RULE.exec(line)?.[1];
    if (selector !== undefined) {
      if (!BLOCKS.has(selector)) {
        throw new Error(
          `the compiled DMS default holds a rule for ${selector}, which the Studio's variables do not follow`,
        );
      }
      rule = rules.get(selector) ?? new Map();
      rules.set(selector, rule);
      continue;
    }
    const declaration = DECLARATION.exec(line);
    if (declaration?.[1] !== undefined && declaration[2] !== undefined) {
      rule?.set(declaration[1], declaration[2]);
    }
  }
  return rules;
}

/** The palette steps of each role and each input role, as Nuxt UI names them, which the compiled CSS leaves to Nuxt UI's runtime. */
function paletteSteps(
  values: Readonly<Record<string, string>>,
  inputRoles: Readonly<Record<string, string>>,
): Map<string, string> {
  const steps = new Map<string, string>();
  for (const [name, value] of Object.entries(values)) {
    if (ROLE_STEP.test(name)) steps.set(name, value);
  }
  for (const [inputRole, role] of Object.entries(inputRoles)) {
    for (const [name, value] of Object.entries(values)) {
      const step = ROLE_STEP.exec(name);
      if (step?.[1] === role) {
        steps.set(`--ui-color-${inputRole}-${step[2]}`, value);
      }
    }
  }
  return steps;
}

function schemeRule(
  scheme: Scheme,
  design: CompiledDesign,
  compiled: ReadonlyMap<string, Declarations>,
  names: ReadonlySet<string>,
): string {
  const values = scheme.values(design);
  const literal = (name: string): string | undefined => {
    for (const block of [...scheme.blocks].reverse()) {
      const value = compiled.get(block)?.get(name);
      if (value !== undefined) return value;
    }
    return undefined;
  };
  const declarations = new Map(paletteSteps(values, design.inputRoles));
  for (const name of names) {
    const value = values[name] ?? literal(name);
    if (value === undefined) {
      throw new Error(
        `the compiled DMS default gives ${name} no value under ${scheme.selector}`,
      );
    }
    declarations.set(name, value);
  }
  const lines = [...declarations]
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
    .map(([name, value]) => `    ${name}: ${value};`);
  return `  ${scheme.selector} {\n${lines.join("\n")}\n  }`;
}

/**
 * The `dms` layer that gives the Studio's `<html>` (`data-dms-studio`) the
 * built-in DMS default design system whatever the project's platform design
 * system is: one rule for each of light, dark, increased contrast and
 * increased contrast in dark, each on the root alone so that no descendant,
 * such as the canvas cards that carry `dark` themselves, matches.
 *
 * Each rule holds the default's value, resolved for its scheme, of every
 * variable the default's compiled CSS declares in any block, and of every
 * palette step of every role and input role, which Nuxt UI writes at run
 * time. A value `compileDesign` cannot resolve, such as a shadow of
 * `currentColor`, keeps the form of the block that declares it.
 *
 * Each rule outweighs, by specificity, every block of the platform system
 * that matches the same scheme, so where the stylesheet places it changes
 * nothing. A variable only the platform system declares is not the
 * default's, so it is left alone.
 */
export function studioStylesheet(dms: DmsDefaultDesign): string {
  const design = compileDesign(dms.sources, dms);
  const compiled = declaredBySelector(design.css);
  const names = new Set(
    [...compiled.values()].flatMap((declarations) => [...declarations.keys()]),
  );
  const rules = SCHEMES.map((scheme) =>
    schemeRule(scheme, design, compiled, names),
  );
  return `@layer dms {\n${rules.join("\n")}\n}\n`;
}
