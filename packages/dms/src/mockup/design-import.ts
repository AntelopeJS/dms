import {
  applyImport,
  DesignError,
  type DesignFiles,
  type ImportFormat,
  importFigma,
  type ImportProposal,
  type ImportRow,
  type ImportSummary,
  importTailwind,
  importTokensStudio,
  type ImportWarning,
  reviewImport,
  type Role,
  ROLES,
  type RoleSource,
  summarizeImport,
  THEME_FILE,
} from "@antelopejs/dms-design";
import type {
  DesignDocument,
  DesignJson,
  DesignJsonObject,
  DesignTokenFile,
  ValidationIssue,
} from "@antelopejs/interface-dms-builder";
import { z } from "zod";

/** The most characters an import reads, all files together: the importers refuse more before parsing. */
export const MAX_IMPORT_CHARACTERS = 16_000_000;

/** The request body the import route buffers: four UTF-8 bytes for each character an import reads, and room for the rest of the request. */
export const IMPORT_BODY_LIMIT = 4 * MAX_IMPORT_CHARACTERS + 64 * 1024;

const MAX_FILES = 256;
const MAX_MAPPING = 10_000;

const IMPORT_FORMATS = [
  "tailwind",
  "figma",
  "tokens-studio",
] as const satisfies readonly ImportFormat[];

/** The DMS variables a row of each type may be placed on, besides the place the import proposed. */
export const IMPORT_TARGETS = new Map<string, readonly string[]>([
  [
    "color",
    [
      "ui.bg",
      "ui.bg-muted",
      "ui.bg-elevated",
      "ui.bg-accented",
      "ui.bg-inverted",
      "ui.text",
      "ui.text-muted",
      "ui.text-dimmed",
      "ui.text-highlighted",
      "ui.text-inverted",
      "ui.border",
      "ui.border-muted",
      "ui.border-accented",
      "ui.border-inverted",
    ],
  ],
  [
    "dimension",
    [
      "ui.radius",
      "radius.xs",
      "radius.sm",
      "radius.md",
      "radius.lg",
      "radius.xl",
      "radius.2xl",
      "radius.3xl",
    ],
  ],
  ["fontFamily", ["font.sans", "font.mono"]],
]);

/** What the person may make of one row: nothing, the color a role's palette is made from, or a DMS variable. */
export function rowChoices(type: string): string[] {
  return [
    "none",
    ...(type === "color" ? ROLES.map((role) => `role:${role}`) : []),
    ...(IMPORT_TARGETS.get(type) ?? []).map((path) => `token:${path}`),
  ];
}

export const importInput = z
  .strictObject({
    format: z.enum(IMPORT_FORMATS),
    files: z
      .array(
        z.strictObject({ name: z.string().min(1).max(512), text: z.string() }),
      )
      .min(1)
      .max(MAX_FILES),
    mapping: z
      .array(
        z.strictObject({
          row: z.string().max(1024),
          choice: z.string().max(256),
        }),
      )
      .max(MAX_MAPPING)
      .optional(),
  })
  .superRefine((input, context) => {
    if (input.format !== "figma" && input.files.length !== 1) {
      context.addIssue({
        code: "custom",
        path: ["files"],
        message: `a ${input.format} import reads one file`,
      });
    }
    const length = input.files.reduce((sum, file) => sum + file.text.length, 0);
    if (length > MAX_IMPORT_CHARACTERS) {
      context.addIssue({
        code: "custom",
        path: ["files"],
        message: `hold ${length.toLocaleString("en-US")} characters, more than the ${MAX_IMPORT_CHARACTERS.toLocaleString("en-US")} an import reads`,
      });
    }
  });

export type ImportInput = z.infer<typeof importInput>;

/** An import read and mapped, and the design it makes, before it is compiled. */
export interface ImportedDesign {
  proposal: ImportProposal;
  warnings: ImportWarning[];
  summary: ImportSummary;
  /** The project's `design/` once the import is applied: its brand, vision and input roles kept, the rest replaced. */
  document: DesignDocument;
  /** The token paths the import sets at increased contrast, which the builder's layout does not hold, so it does not write them. */
  unwritten: string[];
}

function read(input: ImportInput): ImportProposal {
  const [first] = input.files;
  switch (input.format) {
    case "figma":
      return importFigma(input.files);
    case "tailwind":
      return importTailwind(first?.text ?? "");
    case "tokens-studio":
      return importTokensStudio(first?.text ?? "");
  }
}

function roleOf(choice: string): Role | undefined {
  return ROLES.find((role) => choice === `role:${role}`);
}

/** The row with the person's choice for it, claiming a role in `roles` when the choice is one. */
function chosen(
  row: ImportRow,
  choice: string,
  roles: Partial<Record<Role, RoleSource>>,
): ImportRow {
  const role = roleOf(choice);
  if (role !== undefined) {
    roles[role] = { kind: "color", row: row.id, confidence: 1 };
  }
  const path = choice.startsWith("token:") ? choice.slice(6) : undefined;
  return {
    ...row,
    target: path === undefined ? undefined : { kind: "token", path },
    confidence: 1,
  };
}

/**
 * `proposal` with the person's mapping: each named row placed as chosen and
 * no longer the color of the role it was, a role taken from the row last
 * chosen for it. Lists the problems instead when a row or a choice is not
 * one the import offers.
 */
export function mapProposal(
  proposal: ImportProposal,
  mapping: ImportInput["mapping"] = [],
): ImportProposal | ValidationIssue[] {
  const rows = new Map(proposal.rows.map((row) => [row.id, row]));
  const choices = new Map<string, string>();
  const issues: ValidationIssue[] = [];
  mapping.forEach(({ row, choice }, index) => {
    const found = rows.get(row);
    if (found === undefined) {
      issues.push({
        pointer: `/mapping/${index}/row`,
        message: `${JSON.stringify(row)} is not a value of the import`,
      });
    } else if (!rowChoices(found.type).includes(choice)) {
      issues.push({
        pointer: `/mapping/${index}/choice`,
        message: `${JSON.stringify(choice)} is not a place for a ${found.type}`,
      });
    } else choices.set(row, choice);
  });
  if (issues.length > 0) return issues;
  const roles: Partial<Record<Role, RoleSource>> = {};
  for (const role of ROLES) {
    const source = proposal.roles[role];
    if (source && !(source.kind === "color" && choices.has(source.row))) {
      roles[role] = source;
    }
  }
  const mapped = proposal.rows.map((row) => {
    const choice = choices.get(row.id);
    return choice === undefined ? row : chosen(row, choice, roles);
  });
  return { ...proposal, rows: mapped, roles };
}

const BUILDER_THEME_FIELDS = new Set(["vision", "resolver"]);
const TOKEN_FILES: Readonly<Record<DesignTokenFile, string>> = {
  base: "tokens/base.tokens.json",
  light: "tokens/light.tokens.json",
  dark: "tokens/dark.tokens.json",
};
const INCREASED_FILE = "tokens/contrast-increased.tokens.json";
const HELPER = /^\{(.+-hc)\}$/u;

const designJson: z.ZodType<DesignJson> = z.lazy(() =>
  z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.null(),
    z.array(designJson),
    z.record(z.string(), designJson),
  ]),
);
/** A JSON object, as `design/`'s files hold them. */
export const designObject = z.record(z.string(), designJson);

function isObject(value: DesignJson | undefined): value is DesignJsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function objectOf(files: DesignFiles, file: string): DesignJsonObject {
  return Object.hasOwn(files, file)
    ? designObject.parse(JSON.parse(files[file] ?? "{}"))
    : {};
}

/** Each token of a token file, by its dotted path, with its `$value`. */
function tokensOf(
  tree: DesignJsonObject,
  at = "",
): { path: string; value: DesignJson }[] {
  return Object.entries(tree).flatMap(([name, node]) => {
    if (name.startsWith("$") || !isObject(node)) return [];
    const path = at === "" ? name : `${at}.${name}`;
    return "$value" in node
      ? [{ path, value: node.$value ?? null }]
      : tokensOf(node, path);
  });
}

/** `tree` without the token at `path`, and without the groups it leaves empty. */
function withoutToken(
  tree: DesignJsonObject,
  path: readonly string[],
): DesignJsonObject {
  const [name, ...rest] = path;
  const node = name === undefined ? undefined : tree[name];
  if (name === undefined || !isObject(node)) return tree;
  const others = Object.fromEntries(
    Object.entries(tree).filter(([key]) => key !== name),
  );
  if (rest.length === 0) return others;
  const inner = withoutToken(node, rest);
  return Object.keys(inner).some((key) => !key.startsWith("$"))
    ? { ...others, [name]: inner }
    : others;
}

function documentOf(
  files: DesignFiles,
  current: DesignDocument,
): Pick<ImportedDesign, "document" | "unwritten"> {
  const theme = Object.fromEntries(
    Object.entries(objectOf(files, THEME_FILE)).filter(
      ([key]) => !BUILDER_THEME_FIELDS.has(key),
    ),
  );
  const tokens: Record<DesignTokenFile, DesignJsonObject> = {
    base: objectOf(files, TOKEN_FILES.base),
    light: objectOf(files, TOKEN_FILES.light),
    dark: objectOf(files, TOKEN_FILES.dark),
  };
  const increased = tokensOf(objectOf(files, INCREASED_FILE));
  for (const { value } of increased) {
    const text = z.string().safeParse(value);
    const helper = text.success ? HELPER.exec(text.data)?.[1] : undefined;
    if (helper === undefined) continue;
    tokens.light = withoutToken(tokens.light, helper.split("."));
    tokens.dark = withoutToken(tokens.dark, helper.split("."));
  }
  const document: DesignDocument = { theme, tokens };
  if (current.vision !== undefined) document.vision = current.vision;
  return { document, unwritten: increased.map(({ path }) => path) };
}

/**
 * Reads `input` with its format's importer, applies the person's mapping, and
 * makes the design it describes over `current`: the brand, vision and input
 * roles kept, roles and tokens replaced. Nothing is written. Lists the
 * problems instead when the source cannot be read, or the mapping or the
 * design it makes is not valid.
 */
export function importDesign(
  input: ImportInput,
  current: DesignDocument,
): ImportedDesign | ValidationIssue[] {
  try {
    const proposal = mapProposal(read(input), input.mapping);
    if (Array.isArray(proposal)) return proposal;
    return {
      proposal,
      warnings: reviewImport(proposal),
      summary: summarizeImport(proposal),
      ...documentOf(applyImport(proposal, current.theme), current),
    };
  } catch (error) {
    if (!(error instanceof DesignError)) throw error;
    return error.issues.map(({ file, path, message }) => ({
      pointer: ["/files", file, path].filter(Boolean).join("/"),
      message,
    }));
  }
}
