import {
  type DmsDefaultDesign,
  type Formulas,
  ROLES,
  type Role,
  type TokenType,
} from "@antelopejs/dms-design";
import type { DesignTokenFile } from "@antelopejs/interface-dms-builder";
import {
  compactText,
  cssTokens,
  type SourceRange,
} from "./design-migration-css";
import {
  isFormula,
  readTokenValue,
  type TokenValue,
} from "./design-migration-values";

/** The two color modes a root rule can apply in. */
export type Mode = "light" | "dark";

const MODES: readonly Mode[] = ["light", "dark"];

/** The specificity a selector has in each mode it matches the root in, `a·b·c` as one number. */
type RootContext = Readonly<Partial<Record<Mode, number>>>;

/**
 * The selectors whose rules set the root's variables, by the modes they
 * match the root in. `.dark` is on the root element in dark mode, and the
 * light mode has no class; `:host` matches no element of the dashboard.
 */
const ROOT_SELECTORS: ReadonlyMap<string, RootContext> = new Map([
  [":root", { light: 10, dark: 10 }],
  ["html", { light: 1, dark: 1 }],
  [":host", {}],
  [":root:not(.dark)", { light: 20 }],
  ["html:not(.dark)", { light: 11 }],
  [".dark", { dark: 10 }],
  [":root.dark", { dark: 20 }],
  ["html.dark", { dark: 11 }],
]);

/** How a top-level rule applies to the root in each mode, or undefined when one of its selectors is not a root selector. */
export function rootContext(selector: string): RootContext | undefined {
  const context: Partial<Record<Mode, number>> = {};
  for (const item of selector.split(",")) {
    const known = ROOT_SELECTORS.get(
      item.trim().replaceAll(/\(\s+/gu, "(").replaceAll(/\s+\)/gu, ")"),
    );
    if (known === undefined) return undefined;
    for (const mode of MODES) {
      const specificity = known[mode];
      if (specificity !== undefined) {
        context[mode] = Math.max(context[mode] ?? 0, specificity);
      }
    }
  }
  return context;
}

/** A custom property a top-level root rule declares. */
export interface RootDeclaration {
  readonly variable: string;
  readonly value: string;
  readonly important: boolean;
  readonly context: RootContext;
  /** The order of the cascade: the later of two declarations of one specificity wins. */
  readonly order: number;
  /** The stylesheet, relative to the layer. */
  readonly file: string;
  readonly selector: string;
  readonly range: SourceRange;
}

/** A token a variable becomes, in the token file of the context it applies in. */
export interface PlacedToken extends TokenValue {
  readonly file: DesignTokenFile;
  readonly path: string;
  readonly from: RootDeclaration;
}

/** What the DMS and the project's design already say about the variables. */
export interface VariableBase {
  readonly dms: Pick<DmsDefaultDesign, "formulas" | "inputRoles">;
  /** The token path and type of each variable the DMS default or the design declares. */
  readonly tokens: ReadonlyMap<
    string,
    { readonly path: string; readonly type: TokenType | undefined }
  >;
  /**
   * The variables a token of the DMS default or of the design sets in dark
   * mode, from a set or from the dark context: the compiled dark block keeps
   * their value whatever a light token does.
   */
  readonly darkTokens: ReadonlySet<string>;
  /** The role each input role follows today: the design's choice over the DMS default. */
  readonly inputRoles: ReadonlyMap<string, Role>;
}

/** A declaration that copies a DMS formula: the input role the formula reads, and the roles that make the copy equal to it. */
interface FormulaCopy {
  readonly from: RootDeclaration;
  readonly inputRole: string | undefined;
  readonly roles: ReadonlySet<Role>;
}

/** What becomes of a variable: tokens, copies of the DMS's formulas, or it stays where it is. */
export type VariableOutcome =
  | {
      readonly kind: "moved";
      readonly variable: string;
      readonly tokens: readonly PlacedToken[];
      /** The modes whose value is a copy of a DMS formula, dropped. */
      readonly copies: ReadonlyMap<Mode, FormulaCopy>;
      readonly declarations: readonly RootDeclaration[];
    }
  | {
      readonly kind: "stays";
      readonly variable: string;
      readonly reason: string;
      readonly declarations: readonly RootDeclaration[];
    };

function effective(
  declarations: readonly RootDeclaration[],
  mode: Mode,
): RootDeclaration | undefined {
  let winner: RootDeclaration | undefined;
  for (const declaration of declarations) {
    const specificity = declaration.context[mode];
    if (specificity === undefined) continue;
    const best = winner?.context[mode] ?? -1;
    if (
      specificity > best ||
      (specificity === best && declaration.order > (winner?.order ?? -1))
    ) {
      winner = declaration;
    }
  }
  return winner;
}

const PALETTE_STEP =
  /^--color-([a-z][\da-z]*(?:-[a-z][\da-z]*)*)-(50|[1-9]00|950)$/u;

/** The palette a variable is a shade of, as `cloud` for `--color-cloud-500`. */
export function paletteOf(variable: string): string | undefined {
  return PALETTE_STEP.exec(variable)?.[1];
}

/** The token path a variable of no known token takes: a palette shade, or its first word as the group. */
export function newTokenPath(variable: string): string {
  const shade = PALETTE_STEP.exec(variable);
  if (shade !== null) return `color.${shade[1]}.${shade[2]}`;
  const name = variable.slice(2);
  const dash = name.indexOf("-");
  return dash <= 0 ? name : `${name.slice(0, dash)}.${name.slice(dash + 1)}`;
}

/** A value with comments out and no whitespace around `(`, `)`, `,` and `/`, to compare formulas as CSS reads them. */
function canonical(value: string): string {
  return compactText(cssTokens(value)).replaceAll(/\s*([(),/])\s*/gu, "$1");
}

const ROLE_SHADE = /--ui-color-([a-z][\da-z]*(?:-[a-z][\da-z]*)*)-(\d+)/gu;

function inputRolesRead(formula: string, base: VariableBase): string[] {
  return [...formula.matchAll(ROLE_SHADE)]
    .map(([, name]) => name ?? "")
    .filter((name) => Object.hasOwn(base.dms.inputRoles, name));
}

/** The formula a block of the DMS writes for the variable, read as an own key. */
function blockFormula(
  formulas: Formulas,
  block: "base" | "light" | "dark",
  variable: string,
): string | undefined {
  const declarations = formulas[block];
  return declarations !== undefined && Object.hasOwn(declarations, variable)
    ? declarations[variable]
    : undefined;
}

/** The DMS formula a mode reads for the variable: dark reads the light block's where its own has none, as the cascade does. */
function formulaFor(
  base: VariableBase,
  mode: Mode,
  variable: string,
): string | undefined {
  const { formulas } = base.dms;
  return (
    (mode === "dark" ? blockFormula(formulas, "dark", variable) : undefined) ??
    blockFormula(formulas, "light", variable) ??
    blockFormula(formulas, "base", variable)
  );
}

/**
 * Whether `value` is the DMS formula of `variable` in `mode`, read with one
 * of the roles for the input role it reads: the roles that make it equal.
 */
function formulaCopy(
  base: VariableBase,
  mode: Mode,
  from: RootDeclaration,
): FormulaCopy | undefined {
  const formula = formulaFor(base, mode, from.variable);
  if (formula === undefined || base.tokens.has(from.variable)) return undefined;
  const read = [...new Set(inputRolesRead(formula, base))];
  const wanted = canonical(from.value);
  if (read.length === 0) {
    return canonical(formula) === wanted
      ? { from, inputRole: undefined, roles: new Set(ROLES) }
      : undefined;
  }
  const [inputRole] = read;
  if (read.length > 1 || inputRole === undefined) return undefined;
  const roles = ROLES.filter(
    (role) =>
      canonical(
        formula.replaceAll(ROLE_SHADE, (shade, name: string, step: string) =>
          name === inputRole ? `--ui-color-${role}-${step}` : shade,
        ),
      ) === wanted,
  );
  return roles.length === 0
    ? undefined
    : { from, inputRole, roles: new Set(roles) };
}

function hasDarkValue(
  base: VariableBase,
  variable: string,
  tokens: readonly PlacedToken[],
): boolean {
  return (
    base.darkTokens.has(variable) ||
    blockFormula(base.dms.formulas, "dark", variable) !== undefined ||
    tokens.some((token) => token.file !== "light")
  );
}

/** A declaration bound for a token file. */
type FileDeclaration = readonly [DesignTokenFile, RootDeclaration];

function appliesInBothModes(declaration: RootDeclaration): boolean {
  return (
    declaration.context.light !== undefined &&
    declaration.context.dark !== undefined
  );
}

/**
 * The token file of each mode's winning declaration when both are literals:
 * `base` for one that wins in both modes, or that applies in both and loses
 * in one, with the other mode's declaration over it in that mode's file.
 */
function literalFiles(
  light: RootDeclaration | undefined,
  dark: RootDeclaration | undefined,
): FileDeclaration[] {
  if (light !== undefined && light === dark) return [["base", light]];
  const files: FileDeclaration[] = [];
  if (light !== undefined)
    files.push([appliesInBothModes(light) ? "base" : "light", light]);
  if (dark !== undefined) {
    files.push([
      appliesInBothModes(dark) && files[0]?.[0] !== "base" ? "base" : "dark",
      dark,
    ]);
  }
  return files;
}

/**
 * What becomes of one variable, from all its declarations in top-level root
 * rules: each mode's winning declaration, as the cascade picks it, is a copy
 * of the DMS formula (dropped), or a literal that becomes a token in the file
 * of the modes it wins in. Anything else, a formula of the project's own or a
 * value no token type holds, keeps every declaration of the variable where
 * it is: moving one would let another win where it lost.
 */
export function variableOutcome(
  variable: string,
  declarations: readonly RootDeclaration[],
  base: VariableBase,
): VariableOutcome {
  const stays = (reason: string): VariableOutcome => ({
    kind: "stays",
    variable,
    reason,
    declarations,
  });
  if (declarations.some((declaration) => declaration.important)) {
    return stays("declared !important: a design token carries no importance");
  }
  const winners = new Map<Mode, RootDeclaration>();
  for (const mode of MODES) {
    const winner = effective(declarations, mode);
    if (winner !== undefined) winners.set(mode, winner);
  }
  if (winners.size === 0)
    return stays("its rules match no element of the dashboard");
  const copies = new Map<Mode, FormulaCopy>();
  const literals = new Map<Mode, RootDeclaration>();
  for (const [mode, winner] of winners) {
    const copy = formulaCopy(base, mode, winner);
    if (copy !== undefined) copies.set(mode, copy);
    else if (isFormula(winner.value)) {
      return stays(
        `${winner.value} is a formula of the project's own: a design system holds values, and the DMS keeps its formulas (D27)`,
      );
    } else literals.set(mode, winner);
  }
  const files: FileDeclaration[] =
    copies.size === 0
      ? literalFiles(literals.get("light"), literals.get("dark"))
      : [...literals].map(([mode, declaration]): FileDeclaration => [
          mode,
          declaration,
        ]);
  const known = base.tokens.get(variable);
  const tokens: PlacedToken[] = [];
  for (const [file, declaration] of files) {
    const reading = readTokenValue(variable, declaration.value, known?.type);
    if ("reason" in reading) return stays(reading.reason);
    tokens.push({
      ...reading,
      file,
      path: known?.path ?? newTokenPath(variable),
      from: declaration,
    });
  }
  if (
    tokens.some((token) => token.file === "light") &&
    !hasDarkValue(base, variable, tokens)
  ) {
    return stays(
      "set for light mode only: the design system would show it in dark mode too, where nothing else sets it",
    );
  }
  const types = new Set(tokens.map((token) => token.type));
  if (types.size > 1)
    return stays(`its values are of different types: ${[...types].join(", ")}`);
  return { kind: "moved", variable, tokens, copies, declarations };
}

/** The role an input role follows once its formula copies leave the layer, or why they stay. */
export type InputRoleDecision =
  | {
      readonly kind: "role";
      readonly inputRole: string;
      readonly role: Role;
      readonly pin: boolean;
    }
  | {
      readonly kind: "stays";
      readonly inputRole: string;
      readonly reason: string;
    };

/**
 * Decides each input role the moved formula copies read. The copies must all
 * read one role. When they cover every formula of the input role, in every
 * mode it has one, the design points the input role at that role. When they
 * cover only some, they can leave only if the input role already follows
 * that role, since the formulas left alone follow it too.
 */
export function inputRoleDecisions(
  outcomes: readonly VariableOutcome[],
  base: VariableBase,
): InputRoleDecision[] {
  const copied = new Map<
    string,
    Array<{ variable: string; mode: Mode; roles: ReadonlySet<Role> }>
  >();
  for (const outcome of outcomes) {
    if (outcome.kind !== "moved") continue;
    for (const [mode, copy] of outcome.copies) {
      if (copy.inputRole === undefined) continue;
      const list = copied.get(copy.inputRole) ?? [];
      list.push({ variable: outcome.variable, mode, roles: copy.roles });
      copied.set(copy.inputRole, list);
    }
  }
  return [...copied].map(([inputRole, copies]): InputRoleDecision => {
    const roles = ROLES.filter((role) =>
      copies.every((copy) => copy.roles.has(role)),
    );
    const current = base.inputRoles.get(inputRole);
    const role = roles.find((candidate) => candidate === current) ?? roles[0];
    if (role === undefined) {
      return {
        kind: "stays",
        inputRole,
        reason: `the copies of the ${inputRole} formulas read different roles`,
      };
    }
    const missing = formulaSlots(base, inputRole).filter(
      (slot) =>
        !copies.some(
          (copy) => copy.variable === slot.variable && copy.mode === slot.mode,
        ),
    );
    if (missing.length === 0)
      return { kind: "role", inputRole, role, pin: true };
    if (role === current) return { kind: "role", inputRole, role, pin: false };
    return {
      kind: "stays",
      inputRole,
      reason: `the layer reads ${role} in some ${inputRole} formulas only: pointing ${inputRole} at ${role} would change ${missing.map((slot) => `${slot.variable} in ${slot.mode}`).join(", ")}`,
    };
  });
}

/** Every variable and mode whose DMS formula reads the input role. */
function formulaSlots(
  base: VariableBase,
  inputRole: string,
): Array<{ variable: string; mode: Mode }> {
  const variables = new Set(
    Object.values(base.dms.formulas).flatMap((declarations) =>
      Object.keys(declarations ?? {}),
    ),
  );
  return [...variables].flatMap((variable) =>
    MODES.filter((mode) => {
      const formula = formulaFor(base, mode, variable);
      return (
        formula !== undefined &&
        inputRolesRead(formula, base).includes(inputRole)
      );
    }).map((mode) => ({ variable, mode })),
  );
}
