import type { DesignPreset } from "@antelopejs/dms-design";
import dmsSettings from "virtual:dms-design/settings";
import { z } from "zod";
import type { PreviewAtoms } from "./blockPreviewVariables";
import {
  colorModesSchema,
  type DesignAnswer,
  type DesignDocument,
  designDocumentSchema,
  type DesignPreview,
  designRefusalSchema,
  type DesignRole,
  DESIGN_ROLES,
  type DesignScheme,
  designValuesSchema,
  type DesignValues,
} from "./designSystem";

export const IMPORT_FORMATS = ["tailwind", "figma", "tokens-studio"] as const;
export type ImportFormat = (typeof IMPORT_FORMATS)[number];

/** The most characters an import reads, all files together. */
export const MAX_IMPORT_CHARACTERS = 16_000_000;

export type DesignStart =
  | { kind: "dms-default" }
  | { kind: "preset"; preset: DesignPreset }
  | { kind: "import"; format: ImportFormat };

export const DESIGN_STARTS: readonly DesignStart[] = [
  { kind: "dms-default" },
  ...dmsSettings.presets.map((preset) => ({ kind: "preset" as const, preset })),
  ...IMPORT_FORMATS.map((format) => ({ kind: "import" as const, format })),
];

/** A name for `start`, the same in the history, the markup and the labels. */
export function startId(start: DesignStart): string {
  switch (start.kind) {
    case "import":
      return `import-${start.format}`;
    case "preset":
      return `preset-${start.preset}`;
    case "dms-default":
      return start.kind;
  }
}

export function presetOf(
  start: Exclude<DesignStart, { kind: "import" }>,
): "dms-default" | DesignPreset {
  return start.kind === "preset" ? start.preset : start.kind;
}

const value = z.object({
  kind: z.enum(["literal", "alias"]),
  css: z.string().optional(),
  row: z.string().optional(),
});
const target = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("palette"),
    palette: z.string(),
    step: z.string(),
  }),
  z.object({ kind: z.literal("token"), path: z.string() }),
]);
const row = z.object({
  id: z.string(),
  type: z.string(),
  values: z.record(z.string(), value),
  target: target.optional(),
  confidence: z.number(),
});
const roleSource = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("palette"),
    palette: z.string(),
    confidence: z.number(),
  }),
  z.object({
    kind: z.literal("color"),
    row: z.string(),
    confidence: z.number(),
  }),
]);
const leftover = z.object({
  source: z.string(),
  mode: z.string().optional(),
  kind: z.string(),
  reason: z.string(),
});
const warning = z.object({
  kind: z.string(),
  role: z.string().optional(),
  row: z.string().optional(),
  anchor: z.string().optional(),
  path: z.string().optional(),
});
const importSchema = z.object({
  ok: z.literal(true),
  data: z.object({
    proposal: z.object({
      vocabulary: z.string().optional(),
      rows: z.array(row),
      roles: z.partialRecord(z.enum(DESIGN_ROLES), roleSource),
      leftovers: z.array(leftover),
    }),
    warnings: z.array(warning),
    document: designDocumentSchema,
    unwritten: z.array(z.string()),
    compiled: z.object({
      colors: z.partialRecord(z.enum(DESIGN_ROLES), z.string()),
      values: designValuesSchema,
      increasedContrast: designValuesSchema.optional(),
      colorModes: colorModesSchema,
    }),
    targets: z.record(z.string(), z.array(z.string())),
  }),
});

export type ImportAnalysis = z.infer<typeof importSchema>["data"];
export type ImportRow = z.infer<typeof row>;
export type ImportLeftover = z.infer<typeof leftover>;
export type ImportWarning = z.infer<typeof warning>;

/** What `POST /api/mockup-design/import` answered, or undefined when it is not shaped like an answer. */
export function parseImport(
  answer: unknown,
): DesignAnswer<ImportAnalysis> | undefined {
  const parsed = z.union([importSchema, designRefusalSchema]).safeParse(answer);
  return parsed.success ? parsed.data : undefined;
}

/** The design a starting point or an import makes, as the after side draws it. */
export interface DesignAfter {
  document: DesignDocument;
  /** Its values in each scheme, and at increased contrast when the route compiles them. */
  values: DesignValues & { increasedContrast?: DesignValues };
  colors: Partial<Record<DesignRole, string>>;
  /** The color modes it supports, light before dark. */
  colorModes: readonly DesignScheme[];
  /** The rules and default variants of its atom settings, when the route compiled them. */
  atoms?: PreviewAtoms;
}

/** `values` with the values at increased contrast, when the route compiled them. */
function withIncreased(
  values: DesignValues,
  increasedContrast: DesignValues | undefined,
): DesignAfter["values"] {
  return increasedContrast ? { ...values, increasedContrast } : values;
}

/** The design an import answer makes, as the after side draws it. */
export function importAfter({
  document,
  compiled,
}: ImportAnalysis): DesignAfter {
  return {
    document,
    values: withIncreased(compiled.values, compiled.increasedContrast),
    colors: compiled.colors,
    colorModes: compiled.colorModes,
  };
}

/** `document` as a preview answer compiles it, as the after side draws it. */
export function previewAfter(
  document: DesignDocument,
  {
    values,
    increasedContrast,
    colors = {},
    colorModes,
    componentsCss,
    ui,
  }: DesignPreview,
): DesignAfter {
  return {
    document,
    values: withIncreased(values, increasedContrast),
    colors,
    colorModes,
    atoms: { css: componentsCss, ui },
  };
}

/** What the person made of a row: `none`, `role:<role>`, `token:<path>`, or the palette step the import proposed, `palette:<palette>.<step>`. */
export function choiceOf(
  imported: ImportRow,
  roles: ImportAnalysis["proposal"]["roles"],
): string {
  const role = DESIGN_ROLES.find((each) => {
    const source = roles[each];
    return source?.kind === "color" && source.row === imported.id;
  });
  if (role) return `role:${role}`;
  if (imported.target?.kind === "token") return `token:${imported.target.path}`;
  if (imported.target?.kind === "palette") {
    return `palette:${imported.target.palette}.${imported.target.step}`;
  }
  return "none";
}

/** The places a row may take: the proposed one first, then nothing, the roles for a colour, and the DMS variables of its type. */
export function choicesOf(
  type: string,
  proposed: string,
  targets: ImportAnalysis["targets"],
): string[] {
  const choices = [
    proposed,
    "none",
    ...(type === "color" ? DESIGN_ROLES.map((role) => `role:${role}`) : []),
    ...(Object.hasOwn(targets, type) ? (targets[type] ?? []) : []).map(
      (path) => `token:${path}`,
    ),
  ];
  return [...new Set(choices)];
}

/** How sure the import is of a row's place: the confidence of the role it makes, or of its own place. */
export function rowConfidence(
  imported: ImportRow,
  roles: ImportAnalysis["proposal"]["roles"],
): number {
  const role = Object.values(roles).find(
    (source) => source.kind === "color" && source.row === imported.id,
  );
  return role?.confidence ?? imported.confidence;
}

export type ConfidenceLevel = "high" | "medium" | "low";

/** How sure the import is of a row's place, in three words: a name a table or the format gives, a guess, or nothing found. */
export function confidenceLevel(confidence: number): ConfidenceLevel {
  if (confidence >= 0.9) return "high";
  return confidence >= 0.5 ? "medium" : "low";
}

/** The CSS text a row shows for `scheme`: its own value there, or its value under every theme. */
export function rowValue(
  imported: ImportRow,
  scheme: "light" | "dark",
): string | undefined {
  const found = imported.values[scheme] ?? imported.values.base;
  if (!found) return undefined;
  return found.kind === "alias" ? `→ ${found.row ?? ""}` : found.css;
}

/** The rows the import places on palette steps, by palette, in the order the source gives them. */
export function paletteGroups(
  rows: readonly ImportRow[],
): { palette: string; rows: ImportRow[] }[] {
  const groups = new Map<string, ImportRow[]>();
  for (const each of rows) {
    if (each.target?.kind !== "palette") continue;
    const members = groups.get(each.target.palette) ?? [];
    members.push(each);
    groups.set(each.target.palette, members);
  }
  return [...groups].map(([palette, members]) => ({ palette, rows: members }));
}

/** The leftovers by why the import left them out, in the order the source gives them. */
export function leftoverGroups(
  leftovers: readonly ImportLeftover[],
): { kind: string; items: ImportLeftover[] }[] {
  const groups = new Map<string, ImportLeftover[]>();
  for (const each of leftovers) {
    const items = groups.get(each.kind) ?? [];
    items.push(each);
    groups.set(each.kind, items);
  }
  return [...groups].map(([kind, items]) => ({ kind, items }));
}

export function sourceLength(files: readonly { text: string }[]): number {
  return files.reduce((sum, file) => sum + file.text.length, 0);
}
