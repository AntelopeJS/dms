import {
  INPUT_ROLE,
  INPUT_ROLE_RULE,
  ROLE_SHADE,
  ROLES,
  type Role,
} from "./axes";
import type { ChoiceFormulas } from "./choices";
import type { CssBlock } from "./compile";
import type { DesignIssue } from "./design-error";
import { THEME_FILE } from "./envelope";
import type { OnColour } from "./on-colours";
import type { DesignSource } from "./read-design";

/**
 * Declarations the compiler writes besides the tokens, per block: the DMS
 * formulas (`var()`, `color-mix()`, `calc()`) that derive variables from the
 * tokens. Where a token of the same variable applies, its value replaces the
 * formula, so a project pins a derived variable by declaring a token for it.
 */
export type Formulas = {
  readonly [B in CssBlock]?: Readonly<Record<string, string>>;
};

/** What the DMS adds to the design systems it compiles. */
export interface DmsLayer {
  readonly formulas?: Formulas;
  /**
   * The input roles the formulas read, each with the role it follows unless
   * a design system's `inputRoles` points it at another one. A formula reads
   * an input role where it reads a role, `var(--ui-color-assistant-600)`.
   */
  readonly inputRoles?: Readonly<Record<string, Role>>;
  /**
   * The formula variables in the contract the DMS gives agents and sketches,
   * each with what it is for. A token joins the contract through
   * `$extensions` `com.antelopejs.dms` `public`.
   */
  readonly publicFormulas?: Readonly<Record<string, string>>;
  /**
   * The variables each named choice of an atom compiles to (`sidebar` layout,
   * `nav` active, `chart` settings, `canvas` backdrop). The compiler adds the
   * variables of the chosen value, else the first one, to the formulas, so they
   * flow through the CSS and the resolved values as the formulas do. Without
   * it, a choice compiles to nothing.
   */
  readonly choiceFormulas?: ChoiceFormulas;
  /**
   * The variables that hold text on a fill, each with its fill and the inks
   * to try, which the compiler chooses per scheme and contrast.
   */
  readonly onColours?: Readonly<Record<string, OnColour>>;
}

const BLOCK_NAMES: readonly CssBlock[] = [
  "base",
  "light",
  "dark",
  "light-increased-contrast",
  "dark-increased-contrast",
];
const VARIABLE = /^--[\w-]+$/u;
const OUTSIDE_A_VALUE = /[;{}]/u;
const ROLE_COLOR = /(?<![\w-])--ui-color-([\w-]*)/gu;

function isBlock(name: string): name is CssBlock {
  return BLOCK_NAMES.some((block) => block === name);
}

function isRole(name: string): name is Role {
  return ROLES.some((role) => role === name);
}

export function resolveInputRoles(
  sources: readonly DesignSource[],
  declared: Readonly<Record<string, Role>>,
  issues: DesignIssue[],
): Map<string, Role> {
  const roles = new Map<string, Role>();
  for (const [name, role] of Object.entries(declared)) {
    if (!INPUT_ROLE.test(name) || isRole(name)) {
      issues.push({
        path: `inputRoles.${name}`,
        message: `${INPUT_ROLE_RULE}, other than the seven roles`,
      });
    } else if (!isRole(role)) {
      issues.push({
        path: `inputRoles.${name}`,
        message: `must follow one of the seven roles: ${ROLES.join(", ")}`,
      });
    } else roles.set(name, role);
  }
  const names = new Set(roles.keys());
  for (const source of sources) {
    for (const [name, role] of Object.entries(
      source.envelope.inputRoles ?? {},
    )) {
      if (names.has(name)) roles.set(name, role);
      else {
        issues.push({
          file: THEME_FILE,
          path: `inputRoles.${name}`,
          message: `is not an input role of the DMS: ${[...names].join(", ") || "it declares none"}`,
        });
      }
    }
  }
  return roles;
}

function withInputRoles(
  formula: string,
  inputRoles: ReadonlyMap<string, Role>,
  report: (message: string) => void,
): string {
  return formula.replaceAll(ROLE_COLOR, (variable: string, shade: string) => {
    const [, name, step] = ROLE_SHADE.exec(shade) ?? [];
    if (name === undefined || step === undefined) {
      report(`reads ${variable}, which is not --ui-color-<role>-<step>`);
      return variable;
    }
    if (isRole(name)) return variable;
    const role = inputRoles.get(name);
    if (role !== undefined) return `--ui-color-${role}-${step}`;
    report(
      `reads ${variable}, but ${name} is neither a role nor an input role`,
    );
    return variable;
  });
}

export function formulaValue(
  path: string,
  variable: string,
  formula: string,
  inputRoles: ReadonlyMap<string, Role>,
  issues: DesignIssue[],
): string | undefined {
  if (
    !VARIABLE.test(variable) ||
    formula.trim() === "" ||
    OUTSIDE_A_VALUE.test(formula)
  ) {
    issues.push({
      path,
      message:
        "a formula is a CSS custom property and a value without ; { or }",
    });
    return undefined;
  }
  return withInputRoles(formula, inputRoles, (message) =>
    issues.push({ path, message }),
  );
}

/** Formulas laid one over the other: a later layer wins per block and variable. */
export function mergeFormulas(layers: readonly Formulas[]): Formulas {
  const merged = new Map<string, Readonly<Record<string, string>>>();
  for (const layer of layers) {
    for (const [block, declarations] of Object.entries(layer)) {
      merged.set(block, { ...merged.get(block), ...declarations });
    }
  }
  return Object.fromEntries(merged);
}

export function prepareFormulas(
  formulas: Formulas,
  inputRoles: ReadonlyMap<string, Role>,
  issues: DesignIssue[],
): Map<CssBlock, Map<string, string>> {
  const prepared = new Map<CssBlock, Map<string, string>>();
  for (const [block, declarations] of Object.entries(formulas)) {
    if (!isBlock(block)) {
      issues.push({
        path: `formulas.${block}`,
        message: `is not a block: ${BLOCK_NAMES.join(", ")}`,
      });
      continue;
    }
    const resolved = new Map<string, string>();
    for (const [variable, formula] of Object.entries(declarations ?? {})) {
      const value = formulaValue(
        `formulas.${block}.${variable}`,
        variable,
        formula,
        inputRoles,
        issues,
      );
      if (value !== undefined) resolved.set(variable, value);
    }
    prepared.set(block, resolved);
  }
  return prepared;
}
