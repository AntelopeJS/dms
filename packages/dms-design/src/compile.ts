import { renderAgentContext } from "./agent-context";
import {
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
import { throwIssues } from "./issues";
import { compareNames } from "./natural-order";
import type { DesignSource } from "./read-design";
import { type ResolvedToken, resolveTokens } from "./resolve";
import type { SourceToken } from "./token-documents";

/** A CSS block of the compiled design system: the set tokens, then one block per resolver input. */
export type CssBlock =
  | "base"
  | "light"
  | "dark"
  | "light-increased-contrast"
  | "dark-increased-contrast";

/**
 * Declarations the compiler writes besides the tokens, per block: the DMS
 * formulas (`var()`, `color-mix()`, `calc()`) that derive variables from the
 * tokens. Where a token of the same variable applies, its value replaces the
 * formula, so a project pins a derived variable by declaring a token for it.
 */
export type Formulas = {
  readonly [B in CssBlock]?: Readonly<Record<string, string>>;
};

/** The outputs of {@link compileDesign}. */
export interface CompiledDesign {
  /**
   * The CSS: the set tokens in `@layer theme`, and the light, dark and
   * increased-contrast blocks in `@layer dms` under the selectors the DMS
   * toggles. The same sources give the same bytes.
   */
  readonly css: string;
  /** The palette of each color role, for the Nuxt UI `ui.colors` app config. */
  readonly uiColors: Readonly<Partial<Record<Role, string>>>;
  /** The CSS value of each token variable in light and in dark, at normal contrast, for targets that read values, such as e-mails. */
  readonly resolved: {
    readonly light: Readonly<Record<string, string>>;
    readonly dark: Readonly<Record<string, string>>;
  };
  /** The design system as Markdown for an agent's design context. */
  readonly context: string;
}

interface Block {
  readonly name: CssBlock;
  readonly input: DesignInput;
  readonly layer: "theme" | "dms";
  readonly selector: string;
  /**
   * The blocks before this one that reach an element it styles, highest
   * precedence first: one list per way the classes sit, both on the root
   * element, or `.dark` on a descendant of it.
   */
  readonly cascades: readonly (readonly CssBlock[])[];
}

const BLOCKS: readonly Block[] = [
  {
    name: "base",
    input: DEFAULT_INPUT,
    layer: "theme",
    selector: ":root, :host",
    cascades: [],
  },
  {
    name: "light",
    input: DEFAULT_INPUT,
    layer: "dms",
    selector: ":root",
    cascades: [["base"]],
  },
  {
    name: "dark",
    input: { theme: "dark", contrast: "normal" },
    layer: "dms",
    selector: ".dark",
    cascades: [["light", "base"]],
  },
  {
    name: "light-increased-contrast",
    input: { theme: "light", contrast: "increased" },
    layer: "dms",
    selector: ":root.dms-increase-contrast",
    cascades: [["light", "base"]],
  },
  {
    name: "dark-increased-contrast",
    input: { theme: "dark", contrast: "increased" },
    layer: "dms",
    selector: ":root.dms-increase-contrast.dark, .dms-increase-contrast .dark",
    cascades: [
      ["light-increased-contrast", "dark", "light", "base"],
      ["dark", "light-increased-contrast", "light", "base"],
    ],
  },
];

type HomeBlocks = {
  readonly [A in Axis]: Readonly<Record<AxisContext<A>, CssBlock>>;
};

/** The block where the tokens of a resolver source are written: the block of its context, the other axes at their default. */
const HOME_BLOCKS: HomeBlocks = {
  theme: { light: "light", dark: "dark" },
  contrast: { normal: "light", increased: "light-increased-contrast" },
};

const VARIABLE = /^--[\w-]+$/u;
const OUTSIDE_A_VALUE = /[;{}]/u;

function homeBlock(when: AxisCondition | undefined): CssBlock {
  if (when === undefined) return "base";
  return when.axis === "theme"
    ? HOME_BLOCKS.theme[when.context]
    : HOME_BLOCKS.contrast[when.context];
}

function isBlock(name: string): name is CssBlock {
  return BLOCKS.some((block) => block.name === name);
}

function checkFormulas(formulas: Formulas, issues: DesignIssue[]): void {
  for (const [block, declarations] of Object.entries(formulas)) {
    if (!isBlock(block)) {
      issues.push({
        path: `formulas.${block}`,
        message: `is not a block: ${BLOCKS.map(({ name }) => name).join(", ")}`,
      });
      continue;
    }
    for (const [variable, formula] of Object.entries(declarations ?? {})) {
      if (
        !VARIABLE.test(variable) ||
        formula.trim() === "" ||
        OUTSIDE_A_VALUE.test(formula)
      ) {
        issues.push({
          path: `formulas.${block}.${variable}`,
          message:
            "a formula is a CSS custom property and a value without ; { or }",
        });
      }
    }
  }
}

function allTokens(sources: readonly DesignSource[]): SourceToken[] {
  return sources.flatMap((source) =>
    source.layers.flatMap((layer) => layer.tokens),
  );
}

function checkVariableNames(
  sources: readonly DesignSource[],
  issues: DesignIssue[],
): void {
  const owners = new Map<string, SourceToken>();
  for (const token of allTokens(sources)) {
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

function homeVariables(
  sources: readonly DesignSource[],
): Map<CssBlock, Set<string>> {
  const homes = new Map(BLOCKS.map((block) => [block.name, new Set<string>()]));
  for (const source of sources) {
    for (const layer of source.layers) {
      const home = homes.get(homeBlock(layer.when));
      for (const token of layer.tokens) home?.add(variableName(token.path));
    }
  }
  return homes;
}

function cssByVariable(
  tokens: ReadonlyMap<string, ResolvedToken>,
): Map<string, string> {
  return new Map(
    [...tokens.values()]
      .map((token): [string, string] => [token.variable, token.css])
      .sort(([left], [right]) => compareNames(left, right)),
  );
}

function inputKey(input: DesignInput): string {
  return `${input.theme} ${input.contrast}`;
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

class Cascade {
  readonly #declared = new Map<CssBlock, Map<string, string>>();

  declare(block: Block, declarations: Map<string, string>): void {
    this.#declared.set(block.name, declarations);
  }

  /** The value an element would get from `blocks` alone, highest precedence first. */
  inherited(blocks: readonly CssBlock[], variable: string): string | undefined {
    for (const block of blocks) {
      const value = this.#declared.get(block)?.get(variable);
      if (value !== undefined) return value;
    }
    return undefined;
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
}

function blockDeclarations(
  block: Block,
  values: ReadonlyMap<string, string>,
  homes: ReadonlySet<string>,
  formulas: Readonly<Record<string, string>>,
  cascade: Cascade,
): Map<string, string> {
  const declarations = new Map<string, string>();
  for (const variable of homes) {
    const value = values.get(variable);
    if (value !== undefined) declarations.set(variable, value);
  }
  for (const [variable, formula] of Object.entries(formulas)) {
    declarations.set(variable, values.get(variable) ?? formula);
  }
  for (const [variable, value] of values) {
    if (declarations.has(variable)) continue;
    if (
      block.cascades.some(
        (blocks) => cascade.inherited(blocks, variable) !== value,
      )
    ) {
      declarations.set(variable, value);
    }
  }
  return declarations;
}

/**
 * Compiles design systems laid one over the other, the DMS default first and
 * a project's `design/` last, with the DMS formulas. A token is written in
 * the block of the resolver source that declares it, and again in each later
 * block where its value differs from what the cascade would give, so light,
 * dark and increased contrast stay right also under a `.dark` set on a
 * descendant. Throws a {@link DesignError} listing every problem.
 */
export function compileDesign(
  sources: readonly DesignSource[],
  formulas: Formulas = {},
): CompiledDesign {
  const issues: DesignIssue[] = [];
  checkFormulas(formulas, issues);
  checkVariableNames(sources, issues);
  const resolved = new Map<string, ReadonlyMap<string, ResolvedToken>>();
  for (const { input } of BLOCKS) {
    const key = inputKey(input);
    if (!resolved.has(key))
      resolved.set(key, resolveTokens(sources, input, issues));
  }
  throwIssues(issues);
  const valuesOf = (input: DesignInput): Map<string, string> =>
    cssByVariable(resolved.get(inputKey(input)) ?? new Map());
  const homes = homeVariables(sources);
  const cascade = new Cascade();
  for (const block of BLOCKS) {
    const declarations = blockDeclarations(
      block,
      valuesOf(block.input),
      homes.get(block.name) ?? new Set(),
      formulas[block.name] ?? {},
      cascade,
    );
    cascade.declare(block, declarations);
  }
  const roles = uiColors(sources);
  return {
    css: cascade.css(),
    uiColors: roles,
    resolved: {
      light: Object.fromEntries(valuesOf(DEFAULT_INPUT)),
      dark: Object.fromEntries(valuesOf({ theme: "dark", contrast: "normal" })),
    },
    context: renderAgentContext({
      name: sources.findLast(
        (source) => source.envelope.brand?.name !== undefined,
      )?.envelope.brand?.name,
      vision: sources.findLast((source) => source.vision !== undefined)?.vision,
      roles,
    }),
  };
}
