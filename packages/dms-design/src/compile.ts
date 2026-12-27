import { renderAgentContext } from "./agent-context";
import { chosenFormulas } from "./choices";
import {
  EVERY_INSTANCE,
  mergeComponents,
  type ComponentSettings,
} from "./components";
import {
  componentCss,
  type ComponentUi,
  componentUi,
  radiusValue,
} from "./components-compile";
import {
  AXES,
  type Axis,
  type AxisCondition,
  type AxisContext,
  DEFAULT_INPUT,
  type DesignInput,
  ROLES,
  type Role,
} from "./axes";
import { variableName } from "./css-values";
import type { DesignIssue } from "./design-error";
import type { ColorMode } from "./envelope";
import {
  type DmsLayer,
  mergeFormulas,
  prepareFormulas,
  resolveInputRoles,
} from "./formulas";
import { chooseInks, prepareOnColours } from "./on-colours";
import { throwIssues } from "./issues";
import { compareNames } from "./natural-order";
import { type PublicVariable, publicVariables } from "./public-variables";
import type { DesignSource } from "./read-design";
import { type ResolvedToken, resolveTokens } from "./resolve";
import {
  resolvedValues,
  type ValueReader,
  valueReader,
} from "./resolved-values";
import { checkRolePalettes } from "./role-palettes";
import type { SourceToken } from "./token-documents";

/** A CSS block of the compiled design system: the set tokens, then one block per resolver input. */
export type CssBlock =
  | "base"
  | "light"
  | "dark"
  | "light-increased-contrast"
  | "dark-increased-contrast";

/** The outputs of {@link compileDesign}. */
export interface CompiledDesign {
  /**
   * The CSS: the set tokens in `@layer theme`, and the light, dark and
   * increased-contrast blocks in `@layer dms` under the selectors the DMS
   * toggles, then the rules of the atom settings in `@layer utilities`, outside the mockup editor's chrome. A
   * token whose `declaredBy` names a package is left out, since that
   * package's stylesheet already declares it. The same sources give the same
   * bytes.
   */
  readonly css: string;
  /** The palette of each color role, for the Nuxt UI `ui.colors` app config. */
  readonly uiColors: Readonly<Partial<Record<Role, string>>>;
  /**
   * The Nuxt UI `ui` app config the atom settings compile to, by key: the
   * fill and the color role as `defaultVariants`.
   */
  readonly ui: ComponentUi;
  /**
   * The rules of the atom settings for the mockup editor's design surfaces,
   * which `css` leaves to the editor: it draws the design it edits there, a
   * mockup's draft among them.
   */
  readonly componentsCss: string;
  /** The role each DMS input role follows, already applied to the formulas. */
  readonly inputRoles: Readonly<Record<string, Role>>;
  /**
   * The value of each variable in light and in dark, at normal contrast, for
   * targets that cannot run CSS variables, such as e-mails: the tokens, the
   * palette steps of each role as Nuxt UI names them
   * (`--ui-color-primary-400`), and the formulas that reduce to a value. Dark
   * holds what the CSS gives under `.dark`: a light token that `:root`
   * carries into dark counts there, unless a DMS formula holds its variable
   * in dark. Every color is sRGB, `#rrggbb` or `rgba(r, g, b, a)`, since
   * e-mail clients read no other color syntax reliably.
   */
  readonly resolved: {
    readonly light: Readonly<Record<string, string>>;
    readonly dark: Readonly<Record<string, string>>;
  };
  /** The same values at increased contrast, in light and in dark, with the label inks the compiler chooses there. */
  readonly increasedContrast: {
    readonly light: Readonly<Record<string, string>>;
    readonly dark: Readonly<Record<string, string>>;
  };
  /**
   * The color modes the design system supports, in the order light then
   * dark: the `colorModes` of the last source that names it, both when none
   * does. A system with one mode renders in it whatever the user's light or
   * dark choice.
   */
  readonly colorModes: readonly ColorMode[];
  /** The design system as Markdown for an agent's design context. */
  readonly context: string;
  /**
   * The contract the DMS gives agents and sketches, sorted by name: each
   * token a design system flags `public`, and each public DMS formula.
   * Sketches receive these variables, skills and `DESIGN.md` present them,
   * and the sketch validator accepts them; the dashboard keeps every
   * variable.
   */
  readonly publicVariables: readonly PublicVariable[];
  /**
   * A Tailwind v4 `@theme reference` block naming the variables Tailwind
   * turns into classes, as `css` declares them under the default input:
   * colors, font families and weights, text sizes with their line heights,
   * shadows other than Tailwind's own scale, which it gives as
   * `var(--shadow-<name>)` so a class follows light and dark, border widths,
   * the pill radius `--radius-pill`, and the defaults Tailwind's base styles
   * and its bare `border`, `divide` and `ring` read. Included in the
   * stylesheet Tailwind processes, after Tailwind and Nuxt UI, it makes
   * `bg-dms-500`, `text-md`, `border-thin` or `rounded-pill` exist, while
   * `css` alone gives their values.
   */
  readonly tailwindTheme: string;
}

function supportedModes(sources: readonly DesignSource[]): ColorMode[] {
  const named = sources.findLast(
    (source) => source.envelope.colorModes !== undefined,
  )?.envelope.colorModes;
  return AXES.theme.filter(
    (mode) => named === undefined || named.includes(mode),
  );
}

type BlocksByPrecedence = readonly CssBlock[];

interface Fallbacks {
  readonly classesOnRoot: BlocksByPrecedence;
  readonly darkOnDescendant?: BlocksByPrecedence;
}

interface Block {
  readonly name: CssBlock;
  readonly input: DesignInput;
  readonly layer: "theme" | "dms";
  readonly selector: string;
  readonly fallbacks?: Fallbacks;
}

const DARK_INPUT: DesignInput = { theme: "dark", contrast: "normal" };

const DARK_BLOCK: Block = {
  name: "dark",
  input: DARK_INPUT,
  layer: "dms",
  selector: ".dark",
  fallbacks: { classesOnRoot: ["light", "base"] },
};

const BLOCKS: readonly Block[] = [
  {
    name: "base",
    input: DEFAULT_INPUT,
    layer: "theme",
    selector: ":root, :host",
  },
  {
    name: "light",
    input: DEFAULT_INPUT,
    layer: "dms",
    selector: ":root",
    fallbacks: { classesOnRoot: ["base"] },
  },
  DARK_BLOCK,
  {
    name: "light-increased-contrast",
    input: { theme: "light", contrast: "increased" },
    layer: "dms",
    selector: ":root.dms-increase-contrast",
    fallbacks: { classesOnRoot: ["light", "base"] },
  },
  {
    name: "dark-increased-contrast",
    input: { theme: "dark", contrast: "increased" },
    layer: "dms",
    selector: ":root.dms-increase-contrast.dark, .dms-increase-contrast .dark",
    fallbacks: {
      classesOnRoot: ["light-increased-contrast", "dark", "light", "base"],
      darkOnDescendant: ["dark", "light-increased-contrast", "light", "base"],
    },
  },
];

const INK_BLOCKS = BLOCKS.filter((block) => block.layer === "dms");

function blockNamed(name: CssBlock): Block {
  const block = BLOCKS.find((candidate) => candidate.name === name);
  if (block === undefined) throw new Error(`no CSS block ${name}`);
  return block;
}

function fallbackOrders(block: Block): BlocksByPrecedence[] {
  const { classesOnRoot, darkOnDescendant } = block.fallbacks ?? {};
  return [classesOnRoot, darkOnDescendant].filter(
    (order) => order !== undefined,
  );
}

type ContextBlocks = {
  readonly [A in Axis]: Readonly<Record<AxisContext<A>, CssBlock>>;
};

const CONTEXT_BLOCKS: ContextBlocks = {
  theme: { light: "light", dark: "dark" },
  contrast: { normal: "light", increased: "light-increased-contrast" },
};

function contextBlock(when: AxisCondition | undefined): CssBlock {
  if (when === undefined) return "base";
  return when.axis === "theme"
    ? CONTEXT_BLOCKS.theme[when.context]
    : CONTEXT_BLOCKS.contrast[when.context];
}

function checkVariableNames(
  sources: readonly DesignSource[],
  issues: DesignIssue[],
): void {
  const owners = new Map<string, SourceToken>();
  for (const source of sources) {
    for (const token of source.layers.flatMap((layer) => layer.tokens)) {
      const variable = variableName(token.path);
      const owner = owners.get(variable);
      if (owner === undefined) owners.set(variable, token);
      else if (owner.path !== token.path) {
        issues.push({
          file: token.file,
          path: token.path,
          message: `compiles to ${variable}, like ${owner.path} in ${owner.file}`,
        });
      }
    }
  }
}

function variablesDeclaredIn(
  sources: readonly DesignSource[],
  block: CssBlock,
): Set<string> {
  return new Set(
    sources.flatMap((source) =>
      source.layers
        .filter((layer) => contextBlock(layer.when) === block)
        .flatMap((layer) =>
          layer.tokens.map((token) => variableName(token.path)),
        ),
    ),
  );
}

function uiColors(
  sources: readonly DesignSource[],
): Partial<Record<Role, string>> {
  const colors: Partial<Record<Role, string>> = {};
  for (const role of ROLES) {
    for (const source of sources) {
      const palette = source.envelope.roles?.[role];
      if (palette !== undefined) colors[role] = palette;
    }
  }
  return colors;
}

const TAILWIND_NAMESPACES = [
  "--color-",
  "--font-",
  "--text-",
  "--shadow-",
  "--default-",
  "--border-width-",
];

/**
 * The one variable of Tailwind's radius namespace the theme names: naming
 * `--radius-xs` to `--radius-xl` would make Tailwind inline them into the
 * `rounded-*` classes Nuxt UI's own atoms use, in place of the variables
 * the page declares.
 */
const TAILWIND_VARIABLES: ReadonlySet<string> = new Set(["--radius-pill"]);

function isNamedForTailwind(variable: string): boolean {
  return (
    TAILWIND_VARIABLES.has(variable) ||
    TAILWIND_NAMESPACES.some((namespace) => variable.startsWith(namespace))
  );
}

/**
 * Tailwind's own shadow scale, which the theme leaves to Tailwind: naming
 * `--shadow-sm` would make `shadow-sm` write the DMS shadow in place of
 * Tailwind's. A shadow class writes the value its theme gives into its rule,
 * so the theme gives each other shadow as `var(--shadow-<name>)`, which
 * follows light and dark.
 */
const TAILWIND_SHADOW_SCALE: ReadonlySet<string> = new Set(
  ["2xs", "xs", "sm", "md", "lg", "xl", "2xl"].map(
    (step) => `--shadow-${step}`,
  ),
);

function formulasHeldBy(
  block: Block,
  formulas: ReadonlyMap<CssBlock, ReadonlyMap<string, string>>,
  chosen: ReadonlyMap<string, string>,
): Map<string, string> {
  const held = new Map(chosen);
  for (const name of [block.name, ...(block.fallbacks?.classesOnRoot ?? [])]) {
    for (const [variable, formula] of formulas.get(name) ?? []) {
      if (!held.has(variable)) held.set(variable, formula);
    }
  }
  return held;
}

class Cascade {
  readonly #declared = new Map<CssBlock, Map<string, string>>();

  add(
    block: Block,
    held: ReadonlyMap<string, string>,
    own: ReadonlySet<string>,
  ): void {
    const declarations = new Map<string, string>();
    for (const [variable, value] of held) {
      if (
        own.has(variable) ||
        fallbackOrders(block).some(
          (order) => this.fallback(order, variable) !== value,
        )
      ) {
        declarations.set(variable, value);
      }
    }
    this.#declared.set(block.name, declarations);
  }

  written(
    block: Block,
    tokens: readonly ResolvedToken[],
  ): ReadonlyMap<string, string> {
    return new Map(
      tokens
        .filter(
          ({ declaredBy, variable, css }) =>
            declaredBy === undefined ||
            this.inheritsAnother(block, variable, css),
        )
        .map(({ variable, css }) => [variable, css]),
    );
  }

  tailwindTheme(): string {
    const values = new Map([
      ...(this.#declared.get("light") ?? []),
      ...(this.#declared.get("base") ?? []),
    ]);
    const lines = [...values]
      .filter(
        ([variable]) =>
          !TAILWIND_SHADOW_SCALE.has(variable) && isNamedForTailwind(variable),
      )
      .sort(([left], [right]) => compareNames(left, right))
      .map(
        ([variable, value]) =>
          `  ${variable}: ${variable.startsWith("--shadow-") ? `var(${variable})` : value};`,
      );
    return lines.length === 0
      ? ""
      : `@theme reference {\n${lines.join("\n")}\n}\n`;
  }

  css(): string {
    const layers = (["theme", "dms"] as const).flatMap((layer) => {
      const rules = BLOCKS.filter((block) => block.layer === layer).flatMap(
        (block) => {
          const declarations = [...(this.#declared.get(block.name) ?? [])];
          if (declarations.length === 0) return [];
          const lines = declarations
            .sort(([left], [right]) => compareNames(left, right))
            .map(([variable, value]) => `    ${variable}: ${value};`);
          return [`  ${block.selector} {\n${lines.join("\n")}\n  }`];
        },
      );
      return rules.length === 0
        ? []
        : [`@layer ${layer} {\n${rules.join("\n")}\n}\n`];
    });
    return layers.join("\n");
  }

  private inheritsAnother(
    block: Block,
    variable: string,
    value: string,
  ): boolean {
    return fallbackOrders(block).some((order) => {
      const inherited = this.fallback(order, variable);
      return inherited !== undefined && inherited !== value;
    });
  }

  private fallback(
    order: BlocksByPrecedence,
    variable: string,
  ): string | undefined {
    for (const block of order) {
      const value = this.#declared.get(block)?.get(variable);
      if (value !== undefined) return value;
    }
    return undefined;
  }
}

/**
 * The `--dms-radius-card` the card atom's radius sets, which wins over the
 * `dms.radius-card` token: one setting draws the card frame of `.dms-card`,
 * the card-like surfaces and Nuxt UI's `UCard`. Empty without the setting.
 */
function cardRadiusVariable(
  components: ComponentSettings,
): ReadonlyMap<string, string> {
  const radius = components.card?.[EVERY_INSTANCE]?.radius;
  return new Map(
    radius === undefined ? [] : [["--dms-radius-card", radiusValue(radius)]],
  );
}

/**
 * Compiles design systems laid one over the other, the DMS default first and
 * a project's `design/` last, with what the DMS adds: its formulas and the
 * input roles they read. Each block holds the tokens that apply to its
 * context, else the formulas it has or inherits from the blocks before it. A
 * token or a formula is written in its own block, and again in each later
 * block where the cascade would give another value, so light, dark and
 * increased contrast stay right also under a `.dark` set on a descendant.
 * Throws a {@link DesignError} listing every problem.
 */
export function compileDesign(
  sources: readonly DesignSource[],
  dms: DmsLayer = {},
): CompiledDesign {
  const issues: DesignIssue[] = [];
  const inputRoles = resolveInputRoles(sources, dms.inputRoles ?? {}, issues);
  const components = mergeComponents(
    sources.map((source) => source.envelope.components),
  );
  const prepared = prepareFormulas(
    mergeFormulas([
      dms.formulas ?? {},
      chosenFormulas(dms.choiceFormulas, components),
    ]),
    inputRoles,
    issues,
  );
  const onColours = prepareOnColours(dms.onColours ?? {}, inputRoles, issues);
  checkVariableNames(sources, issues);
  const tokens = new Map<DesignInput, ResolvedToken[]>();
  for (const { input } of BLOCKS) {
    if (tokens.has(input)) continue;
    tokens.set(input, [...resolveTokens(sources, input, issues).values()]);
  }
  const tokensOf = (input: DesignInput): ResolvedToken[] =>
    tokens.get(input) ?? [];
  const roles = uiColors(sources);
  const cardRadius = cardRadiusVariable(components);
  const contextValues = (
    block: Block,
    blockFormulas: ReadonlyMap<CssBlock, ReadonlyMap<string, string>>,
  ): ValueReader => {
    const held = formulasHeldBy(block, blockFormulas, cardRadius);
    const fallbackInputs = new Set(
      [...(block.fallbacks?.classesOnRoot ?? [])]
        .reverse()
        .map((name) => blockNamed(name).input),
    );
    fallbackInputs.delete(block.input);
    const carried = [...fallbackInputs]
      .flatMap(tokensOf)
      .filter((token) => !held.has(token.variable));
    const own = tokensOf(block.input).filter(
      (token) => !cardRadius.has(token.variable),
    );
    return valueReader([...carried, ...own], held, roles);
  };
  const inkContexts = INK_BLOCKS.map((block) => ({
    block: block.name,
    values: contextValues(block, prepared),
    fallbackOrders: fallbackOrders(block),
  }));
  checkRolePalettes(roles, inkContexts, issues);
  throwIssues(issues);
  const inks = chooseInks(onColours, inkContexts, issues);
  throwIssues(issues);
  const formulas = new Map(prepared);
  for (const [block, chosen] of inks) {
    formulas.set(block, new Map([...(prepared.get(block) ?? []), ...chosen]));
  }
  const contract = publicVariables(
    sources,
    [tokensOf(DEFAULT_INPUT), tokensOf(DARK_INPUT)],
    formulas,
    dms.publicFormulas ?? {},
    issues,
  );
  throwIssues(issues);
  const cascade = new Cascade();
  for (const block of BLOCKS) {
    cascade.add(
      block,
      new Map([
        ...formulasHeldBy(block, formulas, cardRadius),
        ...cascade.written(block, tokensOf(block.input)),
        ...cardRadius,
      ]),
      new Set([
        ...variablesDeclaredIn(sources, block.name),
        ...(formulas.get(block.name)?.keys() ?? []),
      ]),
    );
  }
  return {
    css: `${cascade.css()}${componentCss(components)}`,
    uiColors: roles,
    ui: componentUi(components),
    componentsCss: componentCss(components, "surfaces"),
    inputRoles: Object.fromEntries(inputRoles),
    resolved: {
      light: resolvedValues(contextValues(blockNamed("light"), formulas)),
      dark: resolvedValues(contextValues(DARK_BLOCK, formulas)),
    },
    increasedContrast: {
      light: resolvedValues(
        contextValues(blockNamed("light-increased-contrast"), formulas),
      ),
      dark: resolvedValues(
        contextValues(blockNamed("dark-increased-contrast"), formulas),
      ),
    },
    context: renderAgentContext({
      name: sources.findLast(
        (source) => source.envelope.brand?.name !== undefined,
      )?.envelope.brand?.name,
      vision: sources.findLast((source) => source.vision !== undefined)?.vision,
      roles,
      inputRoles,
    }),
    colorModes: supportedModes(sources),
    publicVariables: contract,
    tailwindTheme: cascade.tailwindTheme(),
  };
}
