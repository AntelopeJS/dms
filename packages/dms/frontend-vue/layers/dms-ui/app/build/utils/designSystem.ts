import { z } from "zod";
import { PREVIEW_THEMES, type PreviewTheme } from "./blockPreview";
import type { PreviewAtoms } from "./blockPreviewVariables";

/** Where the mockup editor reads and writes the project's design system. */
export const DESIGN_API = "/api/mockup-design";

/** A scheme the Design system mode draws the design in: the canvas's light or dark. */
export type DesignScheme = PreviewTheme;
export const DESIGN_SCHEMES: readonly DesignScheme[] = PREVIEW_THEMES;

/** Segmented control items for switching between the light and dark canvas schemes. */
export function schemeItems(t: (key: string) => string) {
  return DESIGN_SCHEMES.map((value) => ({
    value,
    icon: value === "dark" ? "i-ph-moon" : "i-ph-sun",
    label: t(`dms.mockup.design_system.scheme_${value}`),
  }));
}

export const DESIGN_ROLES = [
  "primary",
  "secondary",
  "success",
  "info",
  "warning",
  "error",
  "neutral",
] as const;
export type DesignRole = (typeof DESIGN_ROLES)[number];

export const PALETTE_STEPS = [
  "50",
  "100",
  "200",
  "300",
  "400",
  "500",
  "600",
  "700",
  "800",
  "900",
  "950",
] as const;
export type PaletteStep = (typeof PALETTE_STEPS)[number];

export type DesignJson =
  | string
  | number
  | boolean
  | null
  | DesignJson[]
  | { [key: string]: DesignJson };
export type DesignJsonObject = { [key: string]: DesignJson };

export const TOKEN_FILES = ["base", "light", "dark"] as const;
export type TokenFile = (typeof TOKEN_FILES)[number];

const json: z.ZodType<DesignJson> = z.lazy(() =>
  z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.null(),
    z.array(json),
    z.record(z.string(), json),
  ]),
);
const jsonObject = z.record(z.string(), json);
const values = z.record(z.string(), z.string());
/** The CSS value of every variable of a design in light and in dark, as the design routes answer them. */
export const designValuesSchema = z.object({ light: values, dark: values });
const schemeValues = designValuesSchema;
const roleColors = z.partialRecord(z.enum(DESIGN_ROLES), z.string());
/** The color modes a design supports, as the design routes answer them: both unless its `theme.json` lists one. */
export const colorModesSchema = z
  .array(z.enum(["light", "dark"]))
  .default(["light", "dark"]);

/** `design/` as the design routes answer it. */
export const designDocumentSchema = z.object({
  theme: jsonObject,
  vision: z.string().optional(),
  tokens: z.object({ base: jsonObject, light: jsonObject, dark: jsonObject }),
});

export type DesignDocument = z.infer<typeof designDocumentSchema>;

const publicVariable = z.object({
  name: z.string(),
  token: z.string().optional(),
  type: z.string().optional(),
  description: z.string().optional(),
});
type DesignPublicVariable = z.infer<typeof publicVariable>;

const systemRefSchema = z.object({
  name: z.string(),
  platform: z.boolean(),
});

/** A design system by its name, and whether it is the ★ platform system the real dashboard draws. */
export type DesignSystemRef = z.infer<typeof systemRefSchema>;

const systemSchema = systemRefSchema.extend({ seq: z.number() });

/** A named design system of the project: its name, whether it is the ★ platform system, and its newest version number. */
export type DesignSystemInfo = z.infer<typeof systemSchema>;

const atomUiSchema = z.record(
  z.string(),
  z.object({ defaultVariants: z.record(z.string(), z.string()).optional() }),
);

const answerSchema = z.object({
  ok: z.literal(true),
  data: z.object({
    system: systemSchema,
    design: z.object({
      exists: z.boolean(),
      version: z.string(),
      editable: z.boolean(),
      reason: z.string().optional(),
      document: designDocumentSchema.optional(),
      compiled: z.object({
        colors: roleColors,
        values: schemeValues,
        increasedContrast: schemeValues,
        colorModes: colorModesSchema,
      }),
    }),
    publicVariables: z.array(publicVariable),
    hostedFonts: z.array(z.string()),
    componentsCss: z.string(),
    ui: atomUiSchema,
    fingerprint: z.string(),
    platform: z
      .object({
        values: schemeValues,
        increasedContrast: schemeValues,
        document: designDocumentSchema.optional(),
      })
      .optional(),
  }),
});

/** Why a design route refused a request. */
export const designRefusalSchema = z.object({
  ok: z.literal(false),
  error: z.object({
    code: z.string(),
    message: z.string().optional(),
    detail: z.string().optional(),
    issues: z
      .array(z.object({ pointer: z.string(), message: z.string() }))
      .optional(),
  }),
});
export type DesignRefusal = z.infer<typeof designRefusalSchema>["error"];

const writtenSchema = z.object({
  ok: z.literal(true),
  data: z.object({ version: z.string() }),
});
/** What a design compiles to, as the design routes answer it. */
export const designPreviewSchema = z.object({
  values: schemeValues,
  increasedContrast: schemeValues.optional(),
  colors: roleColors.optional(),
  colorModes: colorModesSchema,
  componentsCss: z.string(),
  ui: atomUiSchema,
  document: designDocumentSchema.optional(),
});
const previewSchema = z.object({
  ok: z.literal(true),
  data: designPreviewSchema,
});
const paletteSchema = z.object({
  anchor: z.enum(PALETTE_STEPS),
  tokens: z.record(z.string(), jsonObject),
  hex: z.string(),
});

/** The CSS value of every variable of a design in light and in dark, at normal contrast. */
export type DesignValues = z.infer<typeof schemeValues>;

/** What a design compiles to: its values at normal contrast, and the same at increased contrast. */
export type CompiledValues = DesignValues & { increasedContrast: DesignValues };

/** The project's design system as the editor holds it: the files, what they compile to, and the version to write against. */
export interface DesignSnapshot {
  /** The design system the read stands on: the one the mockup uses. */
  system: DesignSystemInfo;
  exists: boolean;
  version: string;
  /** The files of the design system read, or why they cannot be edited here. */
  document: DesignDocument | undefined;
  reason: string | undefined;
  colors: Partial<Record<DesignRole, string>>;
  /** The color modes the design system supports, light before dark: one mode fixes every page drawn with the system in it. */
  colorModes: readonly DesignScheme[];
  values: CompiledValues;
  publicVariables: readonly DesignPublicVariable[];
  hostedFonts: readonly string[];
  /** The rules of the design's atom settings, scoped to the editor's design surfaces. */
  componentsCss: string;
  /** What the design's atom settings add to the Nuxt UI `ui` app config, by key: the fill and the colour an instance that names none draws. */
  ui: PreviewAtoms["ui"];
  /** What the ★ system compiles to while another system is read: what the dashboard's stylesheet draws under it. Absent while the read system is the ★. */
  platformValues: CompiledValues | undefined;
  /** What the ★ system holds while another system is read. Absent while the read system is the ★. */
  platformDocument: DesignDocument | undefined;
  /** What the mockup's pages are drawn with of the design system: the system's files, their logo and font files. A capture drawn with another fingerprint shows another design. */
  fingerprint: string;
}

export type DesignAnswer<T> =
  { ok: true; data: T } | { ok: false; error: DesignRefusal };

/** What `GET /api/mockup-design` answered, or undefined when it is not shaped like an answer. */
export function parseDesignAnswer(
  answer: unknown,
): DesignAnswer<DesignSnapshot> | undefined {
  const parsed = z.union([answerSchema, designRefusalSchema]).safeParse(answer);
  if (!parsed.success) return undefined;
  if (!parsed.data.ok) return parsed.data;
  const {
    system,
    design,
    publicVariables,
    hostedFonts,
    componentsCss,
    ui,
    platform,
    fingerprint,
  } = parsed.data.data;
  return {
    ok: true,
    data: {
      system,
      exists: design.exists,
      version: design.version,
      document: design.editable ? design.document : undefined,
      reason: design.reason,
      colors: design.compiled.colors,
      colorModes: design.compiled.colorModes,
      values: {
        ...design.compiled.values,
        increasedContrast: design.compiled.increasedContrast,
      },
      publicVariables,
      hostedFonts,
      componentsCss,
      ui,
      fingerprint,
      platformValues: platform && {
        ...platform.values,
        increasedContrast: platform.increasedContrast,
      },
      platformDocument: platform?.document,
    },
  };
}

/** Where the development server serves the files of the named design systems (`build/dms-design-systems.ts`). */
const SYSTEMS_PATH = "@dms-design/systems/";

/** The URL the development server serves `file` of the design system `system` at, such as `brand/logo.svg`, under the app's `base`. */
export function systemFileUrl(base: string, system: string, file: string) {
  return `${base}${SYSTEMS_PATH}${system}/${file}`;
}

const systemsSchema = z.object({ systems: z.array(systemSchema) });

/** The systems `GET /systems` or `PUT /platform` answered, `default` first; undefined when the answer is not shaped like a list. */
export function parseSystems(
  answer: unknown,
): readonly DesignSystemInfo[] | undefined {
  const parsed = systemsSchema.safeParse(answer);
  return parsed.success ? parsed.data.systems : undefined;
}

const createdSchema = z.object({ ok: z.literal(true), data: systemSchema });

/** What `POST /systems` answered: the system it made, whose name may be the next free one, or why it was refused. */
export function parseCreatedSystem(
  answer: unknown,
): DesignAnswer<DesignSystemInfo> | undefined {
  const parsed = z
    .union([createdSchema, designRefusalSchema])
    .safeParse(answer);
  return parsed.success ? parsed.data : undefined;
}

const usesSchema = z.object({
  mockups: z.array(z.string()),
  versions: z.number(),
});

/** What a design system is used by and keeps: the mockups whose spec names it, and how many versions its history holds. */
export type DesignSystemUses = z.infer<typeof usesSchema>;

/** What `GET /systems/:name/uses` answered; undefined when it is not shaped like it. */
export function parseSystemUses(answer: unknown): DesignSystemUses | undefined {
  const parsed = usesSchema.safeParse(answer);
  return parsed.success ? parsed.data : undefined;
}

const deletedSchema = z.object({ ok: z.literal(true), data: systemsSchema });
const blockedSchema = z.object({
  ok: z.literal(false),
  error: z.object({
    code: z.literal("referential_integrity"),
    blockedBy: z.array(z.string()),
  }),
});

/** What `DELETE /systems/:name` answered: the systems left, the mockups that block it, or why it was refused (`default` and the ★ platform system are). */
export type SystemDeletion =
  | { kind: "deleted"; systems: readonly DesignSystemInfo[] }
  | { kind: "blocked"; mockups: readonly string[] }
  | { kind: "refused"; error: DesignRefusal };

export function parseSystemDeletion(
  answer: unknown,
): SystemDeletion | undefined {
  const parsed = z
    .union([deletedSchema, blockedSchema, designRefusalSchema])
    .safeParse(answer);
  if (!parsed.success) return undefined;
  const { data } = parsed;
  if (data.ok) return { kind: "deleted", systems: data.data.systems };
  return "blockedBy" in data.error
    ? { kind: "blocked", mockups: data.error.blockedBy }
    : { kind: "refused", error: data.error };
}

/** What a write answered: the new version, or why it was refused. */
export function parseWritten(
  answer: unknown,
): DesignAnswer<{ version: string }> | undefined {
  const parsed = z
    .union([writtenSchema, designRefusalSchema])
    .safeParse(answer);
  return parsed.success ? parsed.data : undefined;
}

/** What a design compiles to: its values in each scheme, and the palette of each role when the route says. */
export interface DesignPreview {
  values: DesignValues;
  /** The same values at increased contrast, when the route compiles them. */
  increasedContrast?: DesignValues;
  colors?: Partial<Record<DesignRole, string>>;
  /** The color modes the design supports, light before dark. */
  colorModes: readonly DesignScheme[];
  /** The rules of the design's atom settings, scoped to the editor's design surfaces. */
  componentsCss: string;
  /** What the design's atom settings add to the Nuxt UI `ui` app config, by key. */
  ui: PreviewAtoms["ui"];
  /** The files the update would write, as a preview answers them. */
  document?: DesignDocument;
}

/** What a preview answered: the values and the surface rules the change compiles to, or why it was refused. */
export function parsePreview(
  answer: unknown,
): DesignAnswer<DesignPreview> | undefined {
  const parsed = z
    .union([previewSchema, designRefusalSchema])
    .safeParse(answer);
  return parsed.success ? parsed.data : undefined;
}

/** A palette the dev server made from one colour: its tokens by step, the step that holds the colour, and the colour it started from as `#rrggbb`. */
export type DesignPaletteTokens = z.infer<typeof paletteSchema>;

export function parsePalette(answer: unknown): DesignPaletteTokens | undefined {
  const parsed = paletteSchema.safeParse(answer);
  return parsed.success ? parsed.data : undefined;
}

/**
 * The variables `shown` sets to another value than `under` in either scheme,
 * each with its `shown` value in both: what a preview drawn with `under`'s
 * stylesheet needs to draw `shown`. A variable changed in light alone is set
 * in dark too, since the preview's unlayered light rule would otherwise win
 * over the stylesheet's dark one.
 */
export function changedValues(
  under: DesignValues,
  shown: DesignValues,
): DesignValues {
  const names = new Set(
    DESIGN_SCHEMES.flatMap((scheme) =>
      Object.entries(shown[scheme])
        .filter(([name, value]) => under[scheme][name] !== value)
        .map(([name]) => name),
    ),
  );
  const changed: DesignValues = { light: {}, dark: {} };
  for (const name of names) {
    for (const scheme of DESIGN_SCHEMES) {
      const value = shown[scheme][name];
      if (value !== undefined) changed[scheme][name] = value;
    }
  }
  return changed;
}

/** Whether `values` sets nothing in either scheme. */
export function isEmptyValues(values: DesignValues): boolean {
  return DESIGN_SCHEMES.every(
    (scheme) => Object.keys(values[scheme]).length === 0,
  );
}

const exportSchema = z.object({
  ok: z.literal(true),
  data: z.object({ dtcg: z.string().optional(), markdown: z.string() }),
});

/** What the editor exports: `design/` as one DTCG document, or the `DESIGN.md` an agent reads. */
export const DESIGN_EXPORT_FORMATS = ["dtcg", "markdown"] as const;
export type DesignExportFormat = (typeof DESIGN_EXPORT_FORMATS)[number];

/** The exported files as the dev server answered them: the DTCG document, absent while `design/` has no `theme.json`, and `DESIGN.md`. */
export type DesignExportFiles = z.infer<typeof exportSchema>["data"];

/** What `GET /api/mockup-design/export` answered, or why it refused. */
export function parseExport(
  answer: unknown,
): DesignAnswer<DesignExportFiles> | undefined {
  const parsed = z.union([exportSchema, designRefusalSchema]).safeParse(answer);
  return parsed.success ? parsed.data : undefined;
}

/** A file to save: its name, text and media type. */
export interface DesignExportFile {
  name: string;
  text: string;
  type: string;
}

const SLUG_GAPS = /[^a-z\d]+/g;

/** The file `format` saves, named after the brand, or undefined when the export holds no such file. */
export function exportFile(
  files: DesignExportFiles,
  format: DesignExportFormat,
  brand: string | undefined,
): DesignExportFile | undefined {
  if (format === "markdown") {
    return { name: "DESIGN.md", text: files.markdown, type: "text/markdown" };
  }
  if (files.dtcg === undefined) return undefined;
  const slug =
    (brand ?? "")
      .normalize("NFKD")
      .replace(/\p{M}+/gu, "")
      .toLowerCase()
      .replace(SLUG_GAPS, "-")
      .replace(/^-|-$/g, "") || "design-system";
  return {
    name: `${slug}.tokens.json`,
    text: files.dtcg,
    type: "application/json",
  };
}

/** Why a design route refused, in one line: the first issue, or the detail, the message or the code. */
export function refusalText(error: DesignRefusal): string {
  const issue = error.issues?.[0];
  return issue
    ? `${issue.pointer}: ${issue.message}`
    : (error.detail ?? error.message ?? error.code);
}
