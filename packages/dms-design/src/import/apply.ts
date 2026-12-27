import { ROLES, type Role } from "../axes";
import type { ColorValue } from "../color";
import { compileDesign } from "../compile";
import { DesignError } from "../design-error";
import { dmsDefaultDesign } from "../dms-default";
import { type ColorMode, type DesignEnvelope, THEME_FILE } from "../envelope";
import type { JsonObject, JsonValue } from "../json";
import { compareNames } from "../natural-order";
import {
  completePalette,
  generatePalette,
  PALETTE_STEPS,
  type PaletteStep,
} from "../palette";
import { parseDesign } from "../read-design";
import { resolveDesign } from "../resolve";
import { paletteTokens } from "../role-palettes";
import { dtcgValue } from "../token-json";
import type { TokenType, TypedValue } from "../token-values";
import {
  CONTEXT_FALLBACKS,
  IMPORT_CONTEXTS,
  type ImportContext,
  MAX_DEPTH,
  type ImportProposal,
  type ImportRow,
  type ImportValue,
  reaches,
  targetPath,
} from "./proposal";

/** The files of a design system as text, by path relative to the design directory. */
export type DesignFiles = Readonly<Record<string, string>>;

export const RESOLVER_FILE = "tokens/design.resolver.json";

const TOKEN_FILES = {
  base: "base.tokens.json",
  light: "light.tokens.json",
  dark: "dark.tokens.json",
  increased: "contrast-increased.tokens.json",
} as const;

type TokenFile = keyof typeof TOKEN_FILES;

const SEED_CONTEXTS: readonly ImportContext[] = [
  "light",
  "dark",
  "light-increased",
  "dark-increased",
];

const ROLE_VARIABLES = new Map<Role, string>([
  ["primary", "ui.primary"],
  ["secondary", "ui.secondary"],
  ["success", "ui.success"],
  ["info", "ui.info"],
  ["warning", "ui.warning"],
  ["error", "ui.error"],
]);

interface Entry {
  readonly type: TokenType;
  readonly value: JsonValue;
}

interface Seed {
  readonly context: ImportContext;
  readonly color: ColorValue;
}

interface TreeNode {
  readonly groups: Map<string, TreeNode>;
  readonly tokens: Map<string, Entry>;
}

function jsonText(value: JsonValue | DesignEnvelope): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

function tokenTree(entries: ReadonlyMap<string, Entry>): JsonObject {
  const deep = [...entries.keys()].filter(
    (path) => path.split(".").length > MAX_DEPTH,
  );
  if (deep.length > 0)
    throw new DesignError(
      deep.map((path) => ({
        path,
        message: `nests more than ${MAX_DEPTH} names deep, the most an import writes`,
      })),
    );
  const root: TreeNode = { groups: new Map(), tokens: new Map() };
  for (const [path, entry] of entries) {
    const names = path.split(".");
    let node = root;
    for (const name of names.slice(0, -1)) {
      const next = node.groups.get(name) ?? {
        groups: new Map<string, TreeNode>(),
        tokens: new Map<string, Entry>(),
      };
      node.groups.set(name, next);
      node = next;
    }
    node.tokens.set(names.at(-1) ?? path, entry);
  }
  const conflicts = [...entries.keys()].filter((path) => {
    const names = path.split(".");
    let node: TreeNode | undefined = root;
    for (const name of names) node = node?.groups.get(name);
    return node !== undefined;
  });
  if (conflicts.length > 0) {
    throw new DesignError(
      conflicts.map((path) => ({
        path,
        message: `${path} is a token, so it cannot also be a group`,
      })),
    );
  }
  const json = (node: TreeNode): JsonObject => {
    const names = [...new Set([...node.groups.keys(), ...node.tokens.keys()])];
    return Object.fromEntries(
      names.sort(compareNames).map((name) => {
        const token = node.tokens.get(name);
        if (token !== undefined)
          return [name, { $type: token.type, $value: token.value }];
        const group = node.groups.get(name);
        return [name, group === undefined ? {} : json(group)];
      }),
    );
  };
  return json(root);
}

class Writer {
  readonly #rows: ReadonlyMap<string, ImportRow>;
  readonly #placements = new Map<string, string>();
  readonly #written = new Map<ImportContext, Map<string, Entry>>();

  constructor(rows: readonly ImportRow[]) {
    this.#rows = new Map(rows.map((row) => [row.id, row]));
  }

  row(id: string): ImportRow | undefined {
    return this.#rows.get(id);
  }

  place(row: string, path: string): void {
    if (!this.#placements.has(row)) this.#placements.set(row, path);
  }

  has(context: ImportContext, path: string): boolean {
    return this.#written.get(context)?.has(path) ?? false;
  }

  write(context: ImportContext, path: string, entry: Entry): void {
    const table = this.#written.get(context) ?? new Map<string, Entry>();
    table.set(path, entry);
    this.#written.set(context, table);
  }

  writeRow(row: ImportRow, path: string): void {
    for (const context of IMPORT_CONTEXTS) {
      const value = row.values[context];
      const entry =
        value === undefined ? undefined : this.entry(row, value, context);
      if (entry !== undefined) this.write(context, path, entry);
      else if (context === "base" && value?.kind === "alias")
        this.writeThemes(row, path, value.row);
    }
  }

  private writeThemes(row: ImportRow, path: string, target: string): void {
    for (const theme of ["light", "dark"] as const) {
      const literal =
        row.values[theme] === undefined
          ? this.literal(target, theme)
          : undefined;
      if (literal?.type === row.type)
        this.write(theme, path, { type: row.type, value: dtcgValue(literal) });
    }
  }

  literal(
    id: string,
    context: ImportContext,
    hops = 0,
  ): TypedValue | undefined {
    const row = this.#rows.get(id);
    if (row === undefined || hops > MAX_DEPTH) return undefined;
    for (const fallback of CONTEXT_FALLBACKS[context]) {
      const value = row.values[fallback];
      if (value === undefined) continue;
      return value.kind === "literal"
        ? value.value
        : this.literal(value.row, context, hops + 1);
    }
    return undefined;
  }

  seed(row: ImportRow): Seed | undefined {
    for (const context of SEED_CONTEXTS) {
      const color = this.literal(row.id, context);
      if (color?.type === "color") return { context, color: color.value };
    }
    return undefined;
  }

  files(): Map<TokenFile, Map<string, Entry>> {
    const files = new Map<TokenFile, Map<string, Entry>>();
    const table = (file: TokenFile) => {
      const entries = files.get(file) ?? new Map<string, Entry>();
      files.set(file, entries);
      return entries;
    };
    const at = (context: ImportContext) =>
      this.#written.get(context) ?? new Map<string, Entry>();
    for (const context of ["base", "light", "dark"] as const) {
      for (const [path, entry] of at(context)) table(context).set(path, entry);
    }
    const increased = new Set([
      ...at("light-increased").keys(),
      ...at("dark-increased").keys(),
    ]);
    const { sources } = dmsDefaultDesign();
    const defaults = {
      light: resolveDesign(sources, { theme: "light", contrast: "increased" }),
      dark: resolveDesign(sources, { theme: "dark", contrast: "increased" }),
    };
    const under = (path: string, theme: ColorMode): Entry | undefined => {
      const given = CONTEXT_FALLBACKS[`${theme}-increased`]
        .map((each) => at(each).get(path))
        .find((entry) => entry !== undefined);
      const token = defaults[theme].get(path);
      return (
        given ??
        (token === undefined
          ? undefined
          : { type: token.type, value: dtcgValue(token) })
      );
    };
    for (const path of increased) {
      const light = under(path, "light") ?? at("dark-increased").get(path);
      const dark = under(path, "dark") ?? at("light-increased").get(path);
      if (light === undefined || dark === undefined) continue;
      if (JSON.stringify(light) === JSON.stringify(dark)) {
        table("increased").set(path, light);
        continue;
      }
      const helper = `${path}-hc`;
      table("light").set(helper, light);
      table("dark").set(helper, dark);
      table("increased").set(path, { type: light.type, value: `{${helper}}` });
    }
    return files;
  }

  private entry(
    row: ImportRow,
    value: ImportValue,
    context: ImportContext,
  ): Entry | undefined {
    if (value.kind === "literal")
      return { type: row.type, value: dtcgValue(value.value) };
    const target = this.#rows.get(value.row);
    const path = this.#placements.get(value.row);
    const reachable =
      target?.type === row.type && reaches(target.values, context);

    if (path !== undefined && reachable)
      return { type: row.type, value: `{${path}}` };
    const literal = this.literal(value.row, context);
    return literal?.type === row.type
      ? { type: row.type, value: dtcgValue(literal) }
      : undefined;
  }
}

function resolverDocument(files: ReadonlySet<TokenFile>): JsonObject {
  const reference = (file: TokenFile): JsonValue[] =>
    files.has(file) ? [{ $ref: TOKEN_FILES[file] }] : [];
  const sets: Record<string, JsonValue> = {};
  const modifiers: Record<string, JsonValue> = {};
  const order: JsonValue[] = [];
  if (files.has("base")) {
    sets["base"] = { sources: reference("base") };
    order.push({ $ref: "#/sets/base" });
  }
  if (files.has("light") || files.has("dark")) {
    modifiers["theme"] = {
      default: "light",
      contexts: { light: reference("light"), dark: reference("dark") },
    };
    order.push({ $ref: "#/modifiers/theme" });
  }
  if (files.has("increased")) {
    modifiers["contrast"] = {
      default: "normal",
      contexts: { normal: [], increased: reference("increased") },
    };
    order.push({ $ref: "#/modifiers/contrast" });
  }
  return {
    $schema: "https://www.designtokens.org/schemas/2025.10/resolver.json",
    version: "2025.10",
    sets,
    modifiers,
    resolutionOrder: order,
  };
}

interface RoleChoice {
  readonly roles: Partial<Record<Role, string>>;
  readonly generated: Map<Role, Seed>;
}

function chooseRoles(proposal: ImportProposal, writer: Writer): RoleChoice {
  const roles: Partial<Record<Role, string>> = {};
  const generated = new Map<Role, Seed>();
  for (const role of ROLES) {
    const source = proposal.roles[role];
    if (source?.kind === "palette") roles[role] = source.palette;
    const row = source?.kind === "color" ? writer.row(source.row) : undefined;
    const seed = row === undefined ? undefined : writer.seed(row);
    if (row === undefined || seed === undefined) continue;
    roles[role] = role;
    generated.set(role, seed);
  }
  return { roles, generated };
}

function writeGenerated(writer: Writer, role: Role, seed: Seed): void {
  const palette = generatePalette(seed.color);
  for (const step of PALETTE_STEPS) {
    writer.write("base", `color.${role}.${step}`, {
      type: "color",
      value: dtcgValue({ type: "color", value: palette.steps[step] }),
    });
  }
  const variable = ROLE_VARIABLES.get(role);
  if (variable === undefined) return;
  writer.write(seed.context, variable, {
    type: "color",
    value: `{color.${role}.${palette.anchor}}`,
  });
}

function completeGiven(
  writer: Writer,
  rows: readonly ImportRow[],
  palette: string,
): void {
  const given = new Map<PaletteStep, ColorValue>();
  for (const row of rows) {
    if (row.target?.kind !== "palette" || row.target.palette !== palette)
      continue;
    const seed = writer.seed(row);
    if (seed !== undefined) given.set(row.target.step, seed.color);
  }
  const steps = completePalette(given);
  if (steps === undefined) return;
  for (const step of PALETTE_STEPS) {
    const path = `color.${palette}.${step}`;
    if (
      writer.has("base", path) ||
      (writer.has("light", path) && writer.has("dark", path))
    )
      continue;
    writer.write("base", path, {
      type: "color",
      value: dtcgValue({ type: "color", value: steps[step] }),
    });
  }
}

function followNeutral(writer: Writer): void {
  for (const step of PALETTE_STEPS) {
    const alias = `color.${paletteTokens("neutral")}.${step}`;
    if (IMPORT_CONTEXTS.some((context) => writer.has(context, alias))) continue;
    for (const context of IMPORT_CONTEXTS) {
      if (writer.has(context, `color.neutral.${step}`))
        writer.write(context, alias, {
          type: "color",
          value: `{color.neutral.${step}}`,
        });
    }
  }
}

function designFiles(
  tokenFiles: ReadonlyMap<TokenFile, ReadonlyMap<string, Entry>>,
  envelope: DesignEnvelope,
): Map<string, string> {
  const files = new Map<string, string>([[THEME_FILE, jsonText(envelope)]]);
  if (tokenFiles.size === 0) return files;
  files.set(
    RESOLVER_FILE,
    jsonText(resolverDocument(new Set(tokenFiles.keys()))),
  );
  for (const [file, entries] of tokenFiles)
    files.set(`tokens/${TOKEN_FILES[file]}`, jsonText(tokenTree(entries)));
  return files;
}

/**
 * Writes the design system an import proposal describes: each placed row as
 * a token in the files of its contexts, and the palette of each role in
 * `theme.json`. A role given one color gets a palette generated from it,
 * and a role on an imported palette that lacks steps gets them completed
 * between its given steps. An imported `neutral` palette replaces the DMS
 * `neutral`, and `old-neutral`, which the neutral role reads, follows it.
 * The role's variable, such as `ui.primary`, is that color in light, or in
 * dark when the source gives it only there; a single-mode source counts as
 * light. The other contexts follow the generated palette through the DMS
 * formulas.
 * Values at increased contrast go through `<path>-hc` helpers, since the
 * resolver's contrast contexts apply to both themes. The roles and the
 * resolver of `current` are replaced, its other fields kept. Returns
 * `theme.json`, the resolver document and the token files it lists; throws a
 * {@link DesignError} when the result does not compile over the DMS default,
 * such as a row mapped to a token that another row's path makes a group.
 */
export function applyImport(
  proposal: ImportProposal,
  current: DesignEnvelope = {},
): DesignFiles {
  const writer = new Writer(proposal.rows);
  for (const row of proposal.rows) {
    if (row.target !== undefined) writer.place(row.id, targetPath(row.target));
  }
  const { roles, generated } = chooseRoles(proposal, writer);
  for (const row of proposal.rows) {
    if (row.target !== undefined) writer.writeRow(row, targetPath(row.target));
  }
  for (const [role, seed] of generated) writeGenerated(writer, role, seed);
  for (const role of ROLES) {
    const palette = roles[role];
    if (palette !== undefined && !generated.has(role))
      completeGiven(writer, proposal.rows, palette);
  }
  followNeutral(writer);
  const tokenFiles = writer.files();
  const written: DesignEnvelope = {
    resolver: tokenFiles.size > 0 ? RESOLVER_FILE : undefined,
    roles: Object.keys(roles).length > 0 ? roles : undefined,
  };
  const files = designFiles(tokenFiles, { ...current, ...written });
  const checked = designFiles(tokenFiles, written);
  const design = parseDesign((file) => checked.get(file));
  const dms = dmsDefaultDesign();
  compileDesign(
    design === undefined ? dms.sources : [...dms.sources, design],
    dms,
  );
  return Object.fromEntries(files);
}
