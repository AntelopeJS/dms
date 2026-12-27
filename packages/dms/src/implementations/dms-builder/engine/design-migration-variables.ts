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
  type ValueReading,
} from "./design-migration-values";

export type Mode = "light" | "dark";

const MODES: readonly Mode[] = ["light", "dark"];

type RootContext = Readonly<Partial<Record<Mode, number>>>;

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

export interface RootDeclaration {
  readonly variable: string;
  readonly value: string;
  readonly important: boolean;
  readonly context: RootContext;
  readonly order: number;
  readonly file: string;
  readonly selector: string;
  readonly range: SourceRange;
}

export interface PlacedToken extends TokenValue {
  readonly file: DesignTokenFile;
  readonly path: string;
  readonly from: RootDeclaration;
}

export interface VariableBase {
  readonly dms: Pick<DmsDefaultDesign, "formulas" | "inputRoles">;
  readonly tokens: ReadonlyMap<
    string,
    { readonly path: string; readonly type: TokenType | undefined }
  >;
  readonly darkTokens: ReadonlySet<string>;
  readonly inputRoles: ReadonlyMap<string, Role>;
}

interface FormulaCopy {
  readonly from: RootDeclaration;
  readonly inputRole: string | undefined;
  readonly roles: ReadonlySet<Role>;
}

export const TAKEN_PATH =
  "its token path is taken by a group or a token of another variable";

export type VariableOutcome =
  | {
      readonly kind: "moved";
      readonly variable: string;
      readonly tokens: readonly PlacedToken[];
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

export function paletteOf(variable: string): string | undefined {
  return PALETTE_STEP.exec(variable)?.[1];
}

const TOKEN_NAME = /^[\w-]+$/u;

/** The path a token takes for the variable, or undefined when no token can compile to it. */
function newTokenPath(variable: string): string | undefined {
  const shade = PALETTE_STEP.exec(variable);
  if (shade !== null) return `color.${shade[1]}.${shade[2]}`;
  const name = variable.slice(2);
  const dash = name.indexOf("-");
  if (!TOKEN_NAME.test(name) || dash === name.length - 1) return undefined;
  return dash <= 0 ? name : `${name.slice(0, dash)}.${name.slice(dash + 1)}`;
}

function canonical(value: string): string {
  return compactText(cssTokens(value)).replaceAll(/\s*([(),/])\s*/gu, "$1");
}

const ROLE_SHADE = /--ui-color-([a-z][\da-z]*(?:-[a-z][\da-z]*)*)-(\d+)/gu;

function inputRolesRead(formula: string, base: VariableBase): string[] {
  return [...formula.matchAll(ROLE_SHADE)]
    .map(([, name]) => name ?? "")
    .filter((name) => Object.hasOwn(base.dms.inputRoles, name));
}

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

type FileDeclaration = readonly [DesignTokenFile, RootDeclaration];

function appliesInBothModes(declaration: RootDeclaration): boolean {
  return (
    declaration.context.light !== undefined &&
    declaration.context.dark !== undefined
  );
}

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

/** Whether a token at `path` would hold, or stand under, a token the design has. */
function collides(path: string, base: VariableBase): boolean {
  return [...base.tokens.values()].some(
    (token) =>
      token.path.startsWith(`${path}.`) || path.startsWith(`${token.path}.`),
  );
}

/** Where the token of the variable goes, or why the design cannot hold one. */
function placeOf(
  variable: string,
  base: VariableBase,
): { path: string } | { reason: string } {
  const known = base.tokens.get(variable);
  if (known !== undefined) return { path: known.path };
  const path = newTokenPath(variable);
  if (path === undefined) {
    return {
      reason:
        "no token can have its name: it holds more than letters, digits, - and _, or nothing after its dash",
    };
  }
  return collides(path, base) ? { reason: TAKEN_PATH } : { path };
}

function isLength(reading: ValueReading): boolean {
  return "type" in reading && reading.type === "dimension";
}

/** `dimension` when a declaration of the variable has a unit and each other one can be a length too, as a bare 0 can. */
function lengthType(
  variable: string,
  files: readonly FileDeclaration[],
): TokenType | undefined {
  const readAs = (type: TokenType | undefined) =>
    files.map(([, { value }]) => readTokenValue(variable, value, type));
  return readAs(undefined).some(isLength) && readAs("dimension").every(isLength)
    ? "dimension"
    : undefined;
}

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
  const place = placeOf(variable, base);
  if ("reason" in place) return stays(place.reason);
  const type = base.tokens.get(variable)?.type ?? lengthType(variable, files);
  const tokens: PlacedToken[] = [];
  for (const [file, declaration] of files) {
    const reading = readTokenValue(variable, declaration.value, type);
    if ("reason" in reading) return stays(reading.reason);
    tokens.push({
      ...reading,
      file,
      path: place.path,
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
