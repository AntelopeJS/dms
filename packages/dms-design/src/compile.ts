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
import { type DmsLayer, prepareFormulas, resolveInputRoles } from "./formulas";
import { throwIssues } from "./issues";
import { compareNames } from "./natural-order";
import type { DesignSource } from "./read-design";
import { resolveTokens } from "./resolve";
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
   * toggles. The same sources give the same bytes.
   */
  readonly css: string;
  /** The palette of each color role, for the Nuxt UI `ui.colors` app config. */
  readonly uiColors: Readonly<Partial<Record<Role, string>>>;
  /** The role each DMS input role follows, already applied to the formulas. */
  readonly inputRoles: Readonly<Record<string, Role>>;
  /**
   * The value the CSS gives each token variable in light and in dark, at
   * normal contrast, for targets that read values, such as e-mails. A light
   * token that `:root` carries into dark is a dark value too, unless a DMS
   * formula holds its variable in dark.
   */
  readonly resolved: {
    readonly light: Readonly<Record<string, string>>;
    readonly dark: Readonly<Record<string, string>>;
  };
  /** The design system as Markdown for an agent's design context. */
  readonly context: string;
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

function byName(entries: Iterable<[string, string]>): Record<string, string> {
  return Object.fromEntries(
    [...entries].sort(([left], [right]) => compareNames(left, right)),
  );
}

function formulasHeldBy(
  block: Block,
  formulas: ReadonlyMap<CssBlock, ReadonlyMap<string, string>>,
): Map<string, string> {
  const held = new Map<string, string>();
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
    const { classesOnRoot, darkOnDescendant } = block.fallbacks ?? {};
    const fallbackOrders = [classesOnRoot, darkOnDescendant].filter(
      (order) => order !== undefined,
    );
    const declarations = new Map<string, string>();
    for (const [variable, value] of held) {
      if (
        own.has(variable) ||
        fallbackOrders.some((order) => this.fallback(order, variable) !== value)
      ) {
        declarations.set(variable, value);
      }
    }
    this.#declared.set(block.name, declarations);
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
  const formulas = prepareFormulas(dms.formulas ?? {}, inputRoles, issues);
  checkVariableNames(sources, issues);
  const values = new Map<DesignInput, Map<string, string>>();
  for (const { input } of BLOCKS) {
    if (values.has(input)) continue;
    const tokens = [...resolveTokens(sources, input, issues).values()];
    values.set(
      input,
      new Map(tokens.map((token) => [token.variable, token.css])),
    );
  }
  throwIssues(issues);
  const valuesOf = (input: DesignInput): Map<string, string> =>
    values.get(input) ?? new Map<string, string>();
  const cascade = new Cascade();
  for (const block of BLOCKS) {
    const own = formulas.get(block.name) ?? new Map<string, string>();
    cascade.add(
      block,
      new Map([...formulasHeldBy(block, formulas), ...valuesOf(block.input)]),
      new Set([...variablesDeclaredIn(sources, block.name), ...own.keys()]),
    );
  }
  const darkFormulas = formulasHeldBy(DARK_BLOCK, formulas);
  const carriedIntoDark = [...valuesOf(DEFAULT_INPUT)].filter(
    ([variable]) => !darkFormulas.has(variable),
  );
  const roles = uiColors(sources);
  return {
    css: cascade.css(),
    uiColors: roles,
    inputRoles: Object.fromEntries(inputRoles),
    resolved: {
      light: byName(valuesOf(DEFAULT_INPUT)),
      dark: byName(new Map([...carriedIntoDark, ...valuesOf(DARK_INPUT)])),
    },
    context: renderAgentContext({
      name: sources.findLast(
        (source) => source.envelope.brand?.name !== undefined,
      )?.envelope.brand?.name,
      vision: sources.findLast((source) => source.vision !== undefined)?.vision,
      roles,
      inputRoles,
    }),
  };
}
