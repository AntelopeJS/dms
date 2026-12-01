import { ROLES, type Role } from "./axes";
import type { CssBlock } from "./compile";
import type { DesignIssue } from "./design-error";
import { THEME_FILE } from "./envelope";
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
const INPUT_ROLE = /^[a-z][\da-z-]*$/u;
const ROLE_SHADE = /--ui-color-([a-z][\da-z-]*?)-(\d+)\b/gu;

function isBlock(name: string): name is CssBlock {
  return BLOCK_NAMES.some((block) => block === name);
}

function isRole(name: string): name is Role {
  return ROLES.some((role) => role === name);
}

/**
 * The role each input role follows: the DMS default, then each design
 * system's `inputRoles` in turn. An input role the DMS does not declare is
 * an issue, since a project points the DMS input roles and declares none.
 */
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
        message: "an input role is a lowercase name other than the seven roles",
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
  onUnknown: (name: string) => void,
): string {
  return formula.replaceAll(
    ROLE_SHADE,
    (shade: string, name: string, step: string) => {
      if (isRole(name)) return shade;
      const role = inputRoles.get(name);
      if (role !== undefined) return `--ui-color-${role}-${step}`;
      onUnknown(name);
      return shade;
    },
  );
}

/**
 * The formulas of each block, checked, with every input role replaced by the
 * role it follows. A formula must be a custom property and a value that
 * cannot end its declaration, and read only roles and declared input roles.
 */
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
      const path = `formulas.${block}.${variable}`;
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
        continue;
      }
      resolved.set(
        variable,
        withInputRoles(formula, inputRoles, (name) =>
          issues.push({
            path,
            message: `reads --ui-color-${name}-*, but ${name} is neither a role nor an input role`,
          }),
        ),
      );
    }
    prepared.set(block, resolved);
  }
  return prepared;
}
