import { z } from "zod";
import type {
  DesignDocument,
  DesignJson,
  DesignJsonObject,
  DesignValues,
} from "../../layers/dms-ui/app/entries/utils/designSystem";
import { DESIGN_API } from "../../layers/dms-ui/app/entries/utils/designSystem";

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
const group = z.record(z.string(), json);
export const writeBody = z.object({
  action: z.string().default(""),
  theme: group.optional(),
  tokens: z
    .object({
      base: group.optional(),
      light: group.optional(),
      dark: group.optional(),
    })
    .optional(),
  vision: z.string().nullable().optional(),
  expectedVersion: z.string().optional(),
  color: z.string().optional(),
  uploads: z
    .array(
      z.object({
        slot: z.string(),
        mode: z.string(),
        contentType: z.string(),
        base64Content: z.string(),
      }),
    )
    .optional(),
  derive: z.string().optional(),
});

/** One write, preview or palette request the editor sent the design routes, its body as parsed. */
export type DesignWrite = z.infer<typeof writeBody>;

const importBody = z.object({
  format: z.string(),
  files: z.array(z.object({ name: z.string(), text: z.string() })),
  mapping: z.array(z.object({ row: z.string(), choice: z.string() })),
});

/** One import the editor asked the design routes to read, its body as parsed. */
export type ImportRead = z.infer<typeof importBody>;

/** The fake `/api/mockup-design` routes: a `design/` the writes merge into, and the values each role's palette gives. */
export interface FakeDesign {
  document: DesignDocument;
  /** The design `design/` holds, which the mockup's draft starts from; with `drafts`, writes leave it as it is. */
  project: DesignDocument;
  /** Whether the editor writes the mockup's draft, as it does by default: reads then answer the draft over `design/`. */
  drafts: boolean;
  version: number;
  writes: DesignWrite[];
  previews: DesignWrite[];
  /** What the next writes answer instead of merging, as the builder refuses a change. */
  refusal?: { code: string; detail: string };
  imports: ImportRead[];
  answer: (url: string, init?: { method?: string; body?: unknown }) => object;
}

function mergePatch(
  target: DesignJson | undefined,
  patch: DesignJson,
): DesignJson {
  const patchGroup = group.safeParse(patch);
  if (!patchGroup.success) return patch;
  const targetGroup = group.safeParse(target);
  const result = new Map(
    Object.entries(targetGroup.success ? targetGroup.data : {}),
  );
  for (const [key, value] of Object.entries(patchGroup.data)) {
    if (value === null) result.delete(key);
    else result.set(key, mergePatch(result.get(key), value));
  }
  return Object.fromEntries(result);
}

function mergeGroup(
  target: DesignJsonObject,
  patch: DesignJsonObject = {},
): DesignJsonObject {
  const merged = group.safeParse(mergePatch(target, patch));
  return merged.success ? merged.data : {};
}

const PALETTE_500 = new Map([
  ["dms", "#4dd9e6"],
  ["violet", "#8e51ff"],
  ["emerald", "#00bc7d"],
  ["cyan", "#00b8db"],
  ["amber", "#fe9a00"],
  ["red", "#fb2c36"],
  ["neutral", "#5b6671"],
  ["slate", "#62748e"],
  ["stone", "#79716b"],
  ["rose", "#ff2056"],
]);

const STEPS = [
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
];

const DEFAULT_ROLES = new Map([
  ["primary", "dms"],
  ["secondary", "violet"],
  ["success", "emerald"],
  ["info", "cyan"],
  ["warning", "amber"],
  ["error", "red"],
  ["neutral", "neutral"],
]);

const ownPalette = z.record(
  z.string(),
  z.object({ $value: z.object({ hex: z.string() }) }),
);
const ownRoles = z.object({ roles: z.record(z.string(), z.string()) });

type Steps = ReadonlyMap<string, string>;

const allSteps = (hex: string): Steps =>
  new Map(STEPS.map((step) => [step, hex]));

function palettesOf(document: DesignDocument): Map<string, Steps> {
  const palettes = new Map(
    [...PALETTE_500].map(([name, hex]) => [name, allSteps(hex)]),
  );
  const color = group.safeParse(document.tokens.base.color);
  for (const [name, steps] of Object.entries(color.success ? color.data : {})) {
    const palette = ownPalette.safeParse(steps);
    if (palette.success) {
      palettes.set(
        name,
        new Map(
          Object.entries(palette.data).map(([step, token]) => [
            step,
            token.$value.hex,
          ]),
        ),
      );
    }
  }
  return palettes;
}

function lighter(hex: string): string {
  const channels = [1, 3, 5].map((at) =>
    Math.round((Number.parseInt(hex.slice(at, at + 2), 16) + 255) / 2)
      .toString(16)
      .padStart(2, "0"),
  );
  return `#${channels.join("")}`;
}

/** The step the fake palette puts its colour on: not 500, as for most seeds of the real one. */
export const FAKE_SEED_ANCHOR = "600";

export function rolesOf(document: DesignDocument): Map<string, string> {
  const own = ownRoles.safeParse(document.theme);
  return new Map([
    ...DEFAULT_ROLES,
    ...Object.entries(own.success ? own.data.roles : {}),
  ]);
}

const fontToken = z.object({
  font: z.object({ heading: z.object({ $value: z.array(z.string()) }) }),
});

function headingFont(document: DesignDocument): string | undefined {
  const token = fontToken.safeParse(document.tokens.base);
  return token.success
    ? token.data.font.heading.$value.map((name) => `"${name}"`).join(", ")
    : undefined;
}

const ownInk = z.object({
  ui: z.record(z.string(), z.object({ $value: z.object({ hex: z.string() }) })),
});

/** The canvas and the inks a document's own tokens give a scheme, besides the inks on each role. */
const SCHEME_INKS: ReadonlySet<string> = new Set([
  "bg",
  "text-highlighted",
  "text-muted",
]);

function ownInks(tokens: DesignJsonObject): Map<string, string> {
  const own = ownInk.safeParse(tokens);
  if (!own.success) return new Map();
  return new Map(
    Object.entries(own.data.ui)
      .filter(([name]) => name.startsWith("on-") || SCHEME_INKS.has(name))
      .map(([name, token]) => [`--ui-${name}`, token.$value.hex]),
  );
}

function luminance(hex: string): number {
  const channel = (start: number) => {
    const unit = Number.parseInt(hex.slice(start, start + 2), 16) / 255;
    return unit <= 0.04045 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

function inkOn(fill: string): string {
  const light = luminance(fill);
  return (light + 0.05) / 0.05 >= 1.05 / (light + 0.05) ? "#000000" : "#ffffff";
}

/**
 * The values a document compiles to here, at either contrast: each
 * palette's steps as its tokens hold them, each role's steps its palette's,
 * on each fill black or white, whichever reads better on its 500, unless the
 * project sets that ink in the scheme's tokens.
 */
export function fakeValues(document: DesignDocument): DesignValues {
  const palettes = palettesOf(document);
  const light = new Map([
    ["--font-sans", '"Geist", "Inter", ui-sans-serif, system-ui, sans-serif'],
    ["--font-mono", '"Geist Mono", ui-monospace, monospace'],
    ["--text-xs", "0.75rem"],
    ["--text-xs--line-height", "1.3333"],
    ["--text-base", "1rem"],
    ["--text-base--line-height", "1.5"],
    ["--ui-radius", "calc(0.5rem / 1.5)"],
  ]);
  for (const [palette, steps] of palettes) {
    for (const [step, hex] of steps)
      light.set(`--color-${palette}-${step}`, hex);
  }
  for (const [role, palette] of rolesOf(document)) {
    const steps = palettes.get(palette) ?? allSteps("#000000");
    for (const [step, hex] of steps)
      light.set(`--ui-color-${role}-${step}`, hex);
    const fill = steps.get("500") ?? "#000000";
    light.set(`--ui-${role}`, fill);
    light.set(`--ui-on-${role}`, inkOn(fill));
  }
  light.set(
    "--dms-accent-fill",
    light.get("--ui-color-primary-400") ?? "#000000",
  );
  light.set(
    "--font-heading",
    headingFont(document) ?? light.get("--font-sans") ?? "",
  );
  const { base, light: lightTokens, dark: darkTokens } = document.tokens;
  const values = Object.fromEntries(light);
  return {
    light: {
      ...values,
      ...Object.fromEntries(ownInks(base)),
      ...Object.fromEntries(ownInks(lightTokens)),
    },
    dark: {
      ...values,
      ...Object.fromEntries(ownInks(base)),
      ...Object.fromEntries(ownInks(darkTokens)),
    },
  };
}

/** The surface rules a document compiles to here: its atom settings, named so a test can tell which design they hold. */
export function fakeComponentsCss(document: DesignDocument): string {
  const components = document.theme.components;
  return components === undefined
    ? ""
    : `/* components ${JSON.stringify(components)} */`;
}

/** The `theme.json` patch the builder derives from the logo files a write sends: each one lands in `brand/<slot>-<mode>-<hash>.<extension>`. */
function uploadedLogos(body: DesignWrite): DesignJsonObject {
  const logo = new Map<string, Record<string, string>>();
  for (const { slot, mode, contentType, base64Content } of body.uploads ?? []) {
    const extension = contentType.split("/")[1]?.split("+")[0] ?? "bin";
    logo.set(slot, {
      ...logo.get(slot),
      [mode]: `brand/${slot}-${mode}-${base64Content.length}.${extension}`,
    });
  }
  return logo.size === 0 ? {} : { brand: { logo: Object.fromEntries(logo) } };
}

/** Why the builder refuses the logo files a write sends: a dark file for a slot with no light one, which `brand.logo` cannot hold. */
export function refusedLogos(
  document: DesignDocument,
  body: DesignWrite,
): { code: string; detail: string } | undefined {
  const result = merged(document, body);
  const logo = group.safeParse(group.safeParse(result.theme.brand).data?.logo);
  for (const [slot, files] of Object.entries(logo.success ? logo.data : {})) {
    const named = group.safeParse(files);
    if (named.success && named.data.dark && !named.data.light) {
      return {
        code: "invalid",
        detail: `/logos/${slot}/light: the ${slot} logo has a dark file and no light one`,
      };
    }
  }
  return undefined;
}

export function merged(
  document: DesignDocument,
  body: DesignWrite,
): DesignDocument {
  const { vision, ...rest } = document;
  const written = body.vision === undefined ? vision : body.vision;
  return {
    ...rest,
    ...(written !== null && written !== undefined && { vision: written }),
    theme: mergeGroup(
      mergeGroup(document.theme, body.theme),
      uploadedLogos(body),
    ),
    tokens: {
      base: mergeGroup(document.tokens.base, body.tokens?.base),
      light: mergeGroup(document.tokens.light, body.tokens?.light),
      dark: mergeGroup(document.tokens.dark, body.tokens?.dark),
    },
  };
}

const IMPORTED_ROWS = [
  { id: "--primary", value: "#8e51ff", confidence: 0 },
  { id: "--background", value: "#ffffff", path: "ui.bg", confidence: 1 },
  { id: "--card", value: "#fafafa", path: "ui.bg-elevated", confidence: 0.7 },
  { id: "--chart-1", value: "#f54900", confidence: 0 },
];

/**
 * What the import route answers for any source here: a primary colour
 * that makes the primary role (violet), a background and a card surface,
 * a chart colour with no place, a red palette and a leftover. A row mapped
 * to `none` drops the primary role.
 */
function importAnswer(current: DesignDocument, read: ImportRead) {
  const mapped = new Map(read.mapping.map(({ row, choice }) => [row, choice]));
  const hasPrimary =
    (mapped.get("--primary") ?? "role:primary") === "role:primary";
  const literal = (css: string) => ({ kind: "literal", css });
  const rows = [
    ...IMPORTED_ROWS.map(({ id, value, path, confidence }) => {
      const choice = mapped.get(id);
      const target = choice?.startsWith("token:")
        ? choice.slice(6)
        : choice === undefined
          ? path
          : undefined;
      return {
        id,
        type: "color",
        values: { light: literal(value), dark: literal(value) },
        target: target ? { kind: "token", path: target } : undefined,
        confidence: choice === undefined ? confidence : 1,
      };
    }),
    {
      id: "--color-red-500",
      type: "color",
      values: { base: literal("#fb2c36") },
      target: { kind: "palette", palette: "red", step: "500" },
      confidence: 1,
    },
  ];
  const theme = mergeGroup(
    mergeGroup(current.theme, { roles: null }),
    hasPrimary ? { roles: { primary: "violet" } } : {},
  );
  const imported: DesignDocument = {
    theme,
    tokens: { base: {}, light: {}, dark: {} },
  };
  return {
    ok: true,
    data: {
      proposal: {
        format: read.format,
        vocabulary: "shadcn",
        rows,
        roles: hasPrimary
          ? { primary: { kind: "color", row: "--primary", confidence: 1 } }
          : {},
        leftovers: [
          {
            source: "--font-weight",
            kind: "type",
            reason: "the type fontWeight: not one the DMS reads here",
          },
        ],
      },
      warnings: hasPrimary ? [{ kind: "no-dark" }] : [{ kind: "no-primary" }],
      document: imported,
      unwritten: ["ui.text"],
      compiled: {
        colors: Object.fromEntries(rolesOf(imported)),
        values: fakeValues(imported),
      },
      targets: { color: ["ui.bg", "ui.bg-elevated", "ui.text"] },
    },
  };
}

/** The fingerprint the fake answers for a design at `version`: each write gives another. */
export function fakeFingerprint(version: number): string {
  return `fingerprint-${version}`;
}

/** What the frames draw of the design a fresh fake holds, with no change being made. */
export const FIRST_DESIGN = {
  fingerprint: fakeFingerprint(1),
  variables: {},
};

export function snapshotAnswer(design: FakeDesign) {
  const hasDraft = design.drafts && design.version > 1;
  return {
    ok: true,
    data: {
      design: {
        exists: true,
        version: `v${design.version}`,
        editable: true,
        document: design.document,
        compiled: {
          colors: Object.fromEntries(rolesOf(design.document)),
          values: fakeValues(design.document),
          increasedContrast: fakeValues(design.document),
        },
        ...(design.drafts && {
          edits: "draft",
          draft: { exists: hasDraft, changes: [], overlaps: [] },
        }),
      },
      ...(hasDraft && {
        project: {
          values: fakeValues(design.project),
          increasedContrast: fakeValues(design.project),
          document: design.project,
        },
      }),
      publicVariables: [
        { name: "--ui-radius", type: "dimension" },
        { name: "--dms-accent-fill" },
        ...[...DEFAULT_ROLES.keys()]
          .filter((role) => role !== "neutral")
          .map((role) => ({ name: `--ui-on-${role}` })),
      ],
      hostedFonts: ["Inter"],
      componentsCss: fakeComponentsCss(design.document),
      fingerprint: fakeFingerprint(design.version),
    },
  };
}

/** A fake of the design routes over `document`, an empty `design/` unless given. */
export function fakeDesign(
  document: DesignDocument = {
    theme: {},
    tokens: { base: {}, light: {}, dark: {} },
  },
): FakeDesign {
  const design: FakeDesign = {
    document,
    project: document,
    drafts: false,
    version: 1,
    writes: [],
    previews: [],
    imports: [],
    answer: (requested, init) => {
      const [url] = requested.split("?");
      if (url === `${DESIGN_API}/import`) {
        const read = importBody.parse(init?.body);
        design.imports.push(read);
        return importAnswer(design.document, read);
      }
      const body = writeBody.parse(init?.body ?? {});
      if (url === `${DESIGN_API}/palette`) {
        const given = body.color ?? "#000000";
        const color =
          body.derive === "secondary"
            ? `#${given.slice(3, 7)}${given.slice(1, 3)}`
            : given;
        const token = (hex: string) => ({
          $type: "color",
          $value: { colorSpace: "srgb", components: [0, 0, 0], hex },
        });
        return {
          anchor: FAKE_SEED_ANCHOR,
          hex: color,
          tokens: Object.fromEntries(
            STEPS.map((step) => [
              step,
              token(step === FAKE_SEED_ANCHOR ? color : lighter(color)),
            ]),
          ),
        };
      }
      if (url === `${DESIGN_API}/export`) {
        return {
          ok: true,
          data: {
            dtcg: `${JSON.stringify({ $extensions: { theme: design.document.theme } })}\n`,
            markdown: "# Design system\n",
          },
        };
      }
      if (url === `${DESIGN_API}/preview`) {
        design.previews.push(body);
        const previewed = merged(design.document, body);
        const values = fakeValues(previewed);
        return {
          ok: true,
          data: {
            values,
            increasedContrast: values,
            componentsCss: fakeComponentsCss(previewed),
          },
        };
      }
      if (url !== DESIGN_API || init?.method !== "PATCH")
        return snapshotAnswer(design);
      design.writes.push(body);
      if (design.refusal !== undefined) {
        return { ok: false, error: design.refusal };
      }
      if (body.expectedVersion !== `v${design.version}`) {
        return { ok: false, error: { code: "stale" } };
      }
      const unsaved = refusedLogos(design.document, body);
      if (unsaved !== undefined) return { ok: false, error: unsaved };
      design.document = merged(design.document, body);
      design.version += 1;
      return { ok: true, data: { version: `v${design.version}` } };
    },
  };
  return design;
}
