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

const DARK_INPUT: DesignInput = { theme: "dark", contrast: "normal" };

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
    input: DARK_INPUT,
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

function homeBlock(when: AxisCondition | undefined): CssBlock {
  if (when === undefined) return "base";
  return when.axis === "theme"
    ? HOME_BLOCKS.theme[when.context]
    : HOME_BLOCKS.contrast[when.context];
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

/** The variables of the tokens whose resolver source writes them in `block`. */
function homeVariables(
  sources: readonly DesignSource[],
  block: CssBlock,
): Set<string> {
  return new Set(
    sources.flatMap((source) =>
      source.layers
        .filter((layer) => homeBlock(layer.when) === block)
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

class Cascade {
  readonly #declared = new Map<CssBlock, Map<string, string>>();

  /**
   * Writes `block`: the tokens its sources declare, its formulas (a token of
   * the same variable taking the formula's place), and every other token
   * whose value differs from what the earlier blocks give an element.
   */
  add(
    block: Block,
    values: ReadonlyMap<string, string>,
    homes: ReadonlySet<string>,
    formulas: ReadonlyMap<string, string>,
  ): void {
    const declarations = new Map<string, string>();
    for (const variable of homes) {
      const value = values.get(variable);
      if (value !== undefined) declarations.set(variable, value);
    }
    for (const [variable, formula] of formulas) {
      declarations.set(variable, values.get(variable) ?? formula);
    }
    for (const [variable, value] of values) {
      if (declarations.has(variable)) continue;
      if (
        block.cascades.some(
          (blocks) => this.inherited(blocks, variable) !== value,
        )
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

  /** The value an element would get from `blocks` alone, highest precedence first. */
  private inherited(
    blocks: readonly CssBlock[],
    variable: string,
  ): string | undefined {
    for (const block of blocks) {
      const value = this.#declared.get(block)?.get(variable);
      if (value !== undefined) return value;
    }
    return undefined;
  }
}

/**
 * Compiles design systems laid one over the other, the DMS default first and
 * a project's `design/` last, with what the DMS adds: its formulas and the
 * input roles they read. A token is written in the block of the resolver
 * source that declares it, and again in each later block where its value
 * differs from what the cascade would give, so light, dark and increased
 * contrast stay right also under a `.dark` set on a descendant. Throws a
 * {@link DesignError} listing every problem.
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
    cascade.add(
      block,
      valuesOf(block.input),
      homeVariables(sources, block.name),
      formulas.get(block.name) ?? new Map<string, string>(),
    );
  }
  const roles = uiColors(sources);
  return {
    css: cascade.css(),
    uiColors: roles,
    inputRoles: Object.fromEntries(inputRoles),
    resolved: {
      light: byName(valuesOf(DEFAULT_INPUT)),
      dark: byName(valuesOf(DARK_INPUT)),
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
