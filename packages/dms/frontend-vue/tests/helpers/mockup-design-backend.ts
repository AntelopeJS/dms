import { fakeFingerprint } from "./mockup-design-fingerprint";
import { z } from "zod";
import type {
  DesignDocument,
  DesignJsonObject,
} from "../../layers/dms-ui/app/entries/utils/designSystem";
import { DESIGN_API } from "../../layers/dms-ui/app/entries/utils/designSystem";
import {
  DEFAULT_ROLES,
  FAKE_SEED_ANCHOR,
  STEPS,
  fakeComponentsCss,
  fakeComponentUi,
  fakeValues,
  group,
  lighter,
  mergeGroup,
  rolesOf,
} from "./mockup-design-values";
import {
  type ImportRead,
  importAnswer,
  importBody,
} from "./mockup-design-import";
export {
  FAKE_SEED_ANCHOR,
  fakeComponentsCss,
  fakeComponentUi,
  fakeValues,
  rolesOf,
};
import {
  type FakeSystem,
  type FakeUses,
  type MadeSystem,
  readSystem,
  systemsRoute,
} from "./mockup-design-systems";

export const writeBody = z.object({
  action: z.string().default(""),
  phrases: z
    .array(
      z.object({
        kind: z.string(),
        values: z
          .record(z.string(), z.union([z.string(), z.number()]))
          .optional(),
      }),
    )
    .optional(),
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
  preset: z.string().optional(),
});

const FAKE_PRESETS = new Map<string, Pick<DesignDocument, "theme" | "tokens">>([
  ["dms-default", { theme: {}, tokens: { base: {}, light: {}, dark: {} } }],
  [
    "editorial",
    {
      theme: { components: { nav: { "*": { active: "solid" } } } },
      tokens: {
        base: {
          "border-width": {
            thin: { $type: "dimension", $value: { value: 2, unit: "px" } },
          },
        },
        light: {},
        dark: {},
      },
    },
  ],
  [
    "pastel",
    {
      theme: {
        components: {
          sidebar: { "*": { layout: "floating" } },
          button: { "*": { radius: "full" } },
          card: { "*": { radius: "xl" } },
        },
      },
      tokens: { base: {}, light: {}, dark: {} },
    },
  ],
  [
    "terminal",
    {
      theme: { colorModes: ["dark"] },
      tokens: { base: {}, light: {}, dark: {} },
    },
  ],
]);

/** The color modes `document` supports, as the routes compile them: both unless its theme lists one. */
const compiledModes = (document: DesignDocument) =>
  z
    .array(z.enum(["light", "dark"]))
    .catch(["light", "dark"])
    .parse(document.theme.colorModes);

function presetDocument(
  document: DesignDocument,
  preset: string,
): DesignDocument {
  const own = FAKE_PRESETS.get(preset);
  if (own === undefined) throw new Error(`no preset ${preset}`);
  const { brand } = document.theme;
  return {
    ...(document.vision !== undefined && { vision: document.vision }),
    theme: mergeGroup(brand === undefined ? {} : { brand }, own.theme),
    tokens: own.tokens,
  };
}

/** One write, preview or palette request the editor sent the design routes, its body as parsed. */
export type DesignWrite = z.infer<typeof writeBody>;

/** The fake `/api/mockup-design` routes: a `design/` the writes merge into, and the values each role's palette gives. */
export interface FakeDesign {
  /** The named systems of the fake project, `default` first; when set, the system a read stands on is the one `mockupDesign` names, else the ★, unless `system` says otherwise. */
  systems: FakeSystem[] | undefined;
  /** The system the mockup's spec names, as the viewer last saved it; set by the runtime before each request. */
  mockupDesign: string | undefined;
  /** The systems `POST /systems` made, as asked. */
  made: MadeSystem[];
  /** The systems `PUT /platform` moved the ★ to, oldest first. */
  moved: string[];
  /** What `GET /systems/:name/uses` answers for a system: the other mockups naming it and its versions; a system with none is used by no one and keeps one version. */
  uses: Record<string, FakeUses>;
  /** The systems `GET /systems/:name/uses` was asked about, oldest first. */
  usesRead: string[];
  /** The systems `DELETE /systems/:name` was sent for, oldest first, refused or not. */
  deleted: string[];
  /** The mockups `DELETE` answers are blocking, in place of the ones the uses and the mockup's spec name; a mockup that took the system after the uses were read. */
  blockedBy: string[] | undefined;
  document: DesignDocument;
  platform: DesignDocument;
  colorModes?: readonly ("light" | "dark")[];
  version: number;
  system?: FakeSystem;
  writes: DesignWrite[];
  wrote: string[];
  previews: DesignWrite[];
  /** What the next writes answer instead of merging, as the builder refuses a change. */
  refusal?: { code: string; detail: string };
  /** Why the design cannot be edited, when it cannot: the reads then answer `editable: false`. */
  locked?: string;
  /** What the next previews answer instead of compiling, as the routes refuse a preset or a patch. */
  previewRefusal?: { code: string; message?: string; detail?: string };
  imports: ImportRead[];
  answer: (url: string, init?: { method?: string; body?: unknown }) => object;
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
  const under =
    body.preset === undefined
      ? document
      : presetDocument(document, body.preset);
  const { vision, ...rest } = under;
  const written = body.vision === undefined ? vision : body.vision;
  return {
    ...rest,
    ...(written !== null && written !== undefined && { vision: written }),
    theme: mergeGroup(mergeGroup(under.theme, body.theme), uploadedLogos(body)),
    tokens: {
      base: mergeGroup(under.tokens.base, body.tokens?.base),
      light: mergeGroup(under.tokens.light, body.tokens?.light),
      dark: mergeGroup(under.tokens.dark, body.tokens?.dark),
    },
  };
}

export function snapshotAnswer(design: FakeDesign) {
  const system = design.system ?? readSystem(design);
  const isOffPlatform =
    design.system === undefined && system.platform === false;
  const platformDocument = design.platform;
  return {
    ok: true,
    data: {
      system,
      design: {
        exists: true,
        version: `v${design.version}`,
        editable: design.locked === undefined,
        ...(design.locked !== undefined && { reason: design.locked }),
        document: design.document,
        compiled: {
          colors: Object.fromEntries(rolesOf(design.document)),
          values: fakeValues(design.document),
          increasedContrast: fakeValues(design.document),
          colorModes: design.colorModes ?? ["light", "dark"],
        },
      },
      ...(isOffPlatform && {
        platform: {
          values: fakeValues(platformDocument),
          increasedContrast: fakeValues(platformDocument),
          document: platformDocument,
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
      ui: fakeComponentUi(design.document),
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
    systems: undefined,
    mockupDesign: undefined,
    made: [],
    moved: [],
    uses: {},
    usesRead: [],
    deleted: [],
    blockedBy: undefined,
    document,
    platform: document,
    version: 1,
    writes: [],
    wrote: [],
    previews: [],
    imports: [],
    answer: (requested, init) => {
      const [url] = requested.split("?");
      const listed = systemsRoute(design, url ?? "", init);
      if (listed) return listed;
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
        if (design.previewRefusal !== undefined) {
          return { ok: false, error: design.previewRefusal };
        }
        const previewed = merged(design.document, body);
        const values = fakeValues(previewed);
        return {
          ok: true,
          data: {
            values,
            increasedContrast: values,
            colorModes: compiledModes(previewed),
            componentsCss: fakeComponentsCss(previewed),
            ui: fakeComponentUi(previewed),
            document: previewed,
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
      design.wrote.push((design.system ?? readSystem(design)).name);
      design.document = merged(design.document, body);
      design.version += 1;
      return { ok: true, data: { version: `v${design.version}` } };
    },
  };
  return design;
}

/** Holds the writes sent to `design` until the function it returns is called, as a slow server does. */
export function holdWrites(design: FakeDesign): () => void {
  const { answer } = design;
  let release = (): void => undefined;
  const held = new Promise<void>((resolve) => (release = resolve));
  design.answer = (url, init) =>
    init?.method === "PATCH"
      ? held.then(() => answer(url, init))
      : answer(url, init);
  return release;
}
