import {
  Controller,
  Get,
  HTTPResult,
  Parameter,
  Post,
  Put,
  RawBody,
  ReadBody,
  type RequestContext,
  Route,
} from "@antelopejs/interface-api";
import {
  type ColorValue,
  generateNeutralPalette,
  generatePalette,
  hexColor,
  HOSTED_FONTS,
  PALETTE_STEPS,
  type PaletteStep,
  parseCssColor,
  secondaryColor,
} from "@antelopejs/dms-design";
import {
  ApplyDesignDraft,
  type CompiledDesignValues,
  type DesignDocument,
  type DesignDraft,
  type DesignEdits,
  type DesignOverlapChoices,
  type DesignStructure,
  type DesignTarget,
  type DesignUpdate,
  type DesignUpdated,
  DiscardDesignDraft,
  GetDesign,
  type MutationOpts,
  type OpResult,
  RestoreDesignDraft,
  SetDesignEdits,
  UpdateDesign,
} from "@antelopejs/interface-dms-builder";
import { z } from "zod";
import {
  BUILDER_DISABLED_MESSAGE,
  isBuilderEnabled,
  resolveProjectPath,
} from "../config";
import {
  type CodeUsages,
  projectCodeUsages,
} from "../implementations/dms-builder/engine/code-usages";
import {
  DESIGN_UPDATE_INPUT,
  designUpdateArgs,
} from "../implementations/dms-builder/engine/design-input";
import {
  type DesignExport,
  exportDesign,
} from "../implementations/dms-builder/engine/design-export";
import {
  type DesignPreview,
  previewDesign,
  previewDocument,
} from "../implementations/dms-builder/engine/design-preview";
import {
  type DesignHistoryOperations,
  designHistoryOperations,
  type DesignVersionAnswer,
} from "./design-history";
import { type MockupVersionSummary, mockupWriteGroupSchema } from "./history";
import {
  DEFAULT_DESIGN_SYSTEM,
  type DesignSystemName,
} from "../implementations/dms-builder/engine/design-systems";
import {
  BUILDER_SYSTEMS,
  type DesignSystemEntry,
  type DesignSystemOperations,
  type DesignSystemSummary,
} from "./design-systems";
import { jsonDepth, MAX_JSON_DEPTH } from "./parse-spec";
import { nameOf, notFound, seqOf } from "./refusals";
import {
  IMPORT_BODY_LIMIT,
  IMPORT_TARGETS,
  importDesign,
  importInput,
  type ImportedDesign,
} from "./design-import";
import { MockupOwnerController } from "./owner-controller";

const HTTP_BAD_REQUEST = 400;

/** Where the mockup editor reads and writes the project's design system. */
export const MOCKUP_DESIGN_API = "/api/mockup-design";

const PREVIEW_ACTION = "Preview a design change in the mockup editor";

const previewInput = DESIGN_UPDATE_INPUT.omit({
  action: true,
  uploads: true,
  expectedVersion: true,
});

const paletteInput = z.strictObject({
  color: z
    .string()
    .max(64)
    .transform((text, context) => {
      const color = parseCssColor(text);
      if (color === undefined) {
        context.addIssue({ code: "custom", message: "is not a CSS color" });
        return z.NEVER;
      }
      return color;
    }),
  derive: z.enum(["secondary", "neutral"]).optional(),
});

/** What the palette of each `derive` is made from, and how. */
const DERIVED = {
  plain: { source: (color: ColorValue) => color, palette: generatePalette },
  secondary: { source: secondaryColor, palette: generatePalette },
  neutral: {
    source: (color: ColorValue) => color,
    palette: generateNeutralPalette,
  },
} as const;

/**
 * A palette made from one color, as DTCG color tokens of
 * `color.<name>.<step>`, and the color it was made from as `#rrggbb`: the
 * seed's hue turned for a secondary, the color given otherwise.
 */
export interface DesignPaletteAnswer {
  anchor: PaletteStep;
  tokens: Record<string, { $type: "color"; $value: ColorValue }>;
  hex: string;
}

/**
 * What `GET /api/mockup-design` answers: design_get's structure, the public
 * variables of the design compiled now when it is editable, and the font
 * families the builder hosts.
 */
export interface MockupDesignAnswer {
  design: DesignStructure;
  /** The design system the read stands on, when it reads a system's folder and not a mockup's draft, with its newest version number. */
  system?: DesignSystemEntry;
  publicVariables: DesignPreview["publicVariables"];
  hostedFonts: string[];
  /** The rules of the design's atom settings for the editor's design surfaces, where it draws what it edits. */
  componentsCss: DesignPreview["componentsCss"];
  /** What the platform system holds and compiles to, when the folder read is not its own (a mockup's draft, or a system that is not the platform's): what the dashboard's stylesheet draws under it, and what a draft's changes are made from. */
  project?: Pick<CompiledDesignValues, "values" | "increasedContrast"> & {
    document?: DesignDocument;
  };
  /** The folder of the project's platform system, which names the project whatever mockup is read. */
  projectDirectory: string;
  /** What the pages of the mockup read are drawn with of the design system, as {@link DesignOperations.fingerprint} answers it. */
  fingerprint: string;
}

/**
 * What `POST /api/mockup-design/import` answers: the import as mapped, its
 * warnings and counts, the design it makes and what that compiles to, and
 * the places a row of each type may take. Nothing is written.
 */
export interface MockupImportAnswer extends ImportedDesign {
  compiled: DesignPreview;
  targets: Record<string, readonly string[]>;
}

/** What the design routes run: design_get, design_update, compiles of an update or a whole design that write nothing, the public atoms the project's Vue code uses, and the export of what is written. */
export interface DesignOperations {
  get(target?: DesignTarget): Promise<OpResult<DesignStructure>>;
  update(
    update: DesignUpdate,
    opts?: MutationOpts & DesignTarget,
  ): Promise<OpResult<DesignUpdated>>;
  preview(
    update: DesignUpdate,
    mockup?: string,
  ): Promise<OpResult<DesignPreview>>;
  usages(): Promise<CodeUsages>;
  compile(document: DesignDocument): Promise<OpResult<DesignPreview>>;
  export(mockup?: string): Promise<OpResult<DesignExport>>;
  apply(
    mockup: string,
    opts?: MutationOpts & { keep?: DesignOverlapChoices },
  ): Promise<OpResult<DesignUpdated>>;
  discard(mockup: string): Promise<OpResult<DesignDraft>>;
  restore(mockup: string): Promise<OpResult<DesignDraft>>;
  setEdits(edits: DesignEdits): Promise<OpResult<DesignEdits>>;
  /** What the pages of `mockup` are drawn with of the design system: another fingerprint draws another design. */
  fingerprint: (mockup?: string) => Promise<string>;
  /** The versions kept of each design system. */
  history: DesignHistoryOperations;
  /** The design systems the project lists. */
  systems: DesignSystemOperations;
}

/** The builder's design operations. */
export const BUILDER_DESIGN: DesignOperations = {
  get: (target) => GetDesign(target),
  update: (update, opts) => UpdateDesign(update, opts),
  preview: previewDesign,
  usages: projectCodeUsages,
  compile: previewDocument,
  export: exportDesign,
  apply: (mockup, opts) => ApplyDesignDraft(mockup, opts),
  discard: (mockup) => DiscardDesignDraft(mockup),
  restore: (mockup) => RestoreDesignDraft(mockup),
  setEdits: (edits) => SetDesignEdits(edits),
  fingerprint: async (mockup) => {
    const { designFingerprint } =
      await import("../implementations/dms-builder/engine/design-fingerprint");
    return designFingerprint(mockup);
  },
  history: designHistoryOperations(resolveProjectPath),
  systems: BUILDER_SYSTEMS,
};

const applyInput = z.strictObject({
  keep: z.record(z.string(), z.enum(["project", "draft"])).optional(),
  expectedVersion: z.string().optional(),
});

const writeInput = DESIGN_UPDATE_INPUT.extend({
  group: mockupWriteGroupSchema.optional(),
});

const editsInput = z.strictObject({ edits: z.enum(["draft", "direct"]) });

const JSON_VALUE = z.json();

const jsonText = z.string().transform((text, context) => {
  if (jsonDepth(text) > MAX_JSON_DEPTH) {
    context.addIssue({
      code: "custom",
      message: `nests deeper than ${MAX_JSON_DEPTH} levels`,
    });
    return z.NEVER;
  }
  try {
    return JSON_VALUE.parse(JSON.parse(text));
  } catch {
    context.addIssue({ code: "custom", message: "is not JSON" });
    return z.NEVER;
  }
});

/** The mockup `?mockup=` names, whose draft the request reads or writes; undefined for `design/`. */
function targetOf(context: RequestContext): string | undefined {
  const raw = context.url.searchParams.get("mockup");
  return raw === null ? undefined : nameOf(raw);
}

function requiredTarget(context: RequestContext): string {
  const mockup = targetOf(context);
  if (mockup === undefined) throw notFound("mockup");
  return mockup;
}

function badRequest(error: z.ZodError): HTTPResult {
  return new HTTPResult(HTTP_BAD_REQUEST, { message: error.message });
}

/** `body` as JSON read against `schema`, or a 400. */
export function parsed<T>(schema: z.ZodType<T>, body: Buffer): T {
  const json = jsonText.safeParse(body.toString("utf8"));
  if (!json.success) throw badRequest(json.error);
  const result = schema.safeParse(json.data);
  if (!result.success) throw badRequest(result.error);
  return result.data;
}

/** What `design/` holds, as a read of a mockup's draft answers it: its compiled values, and its document when the builder can edit it. */
function projectOf(
  project: DesignStructure,
): NonNullable<MockupDesignAnswer["project"]> {
  const { values, increasedContrast } = project.compiled;
  return project.editable
    ? { values, increasedContrast, document: project.document }
    : { values, increasedContrast };
}

/** The platform system of the project: the one the live dashboard is built from. */
async function platformOf(design: DesignOperations): Promise<DesignSystemName> {
  return (
    (await design.systems.list()).find(({ platform }) => platform)?.name ??
    DEFAULT_DESIGN_SYSTEM
  );
}

/** The design system a read of `mockup` stands on: `design/`'s with no mockup, the mockup's own while it holds no draft, none while it does. */
async function systemRead(
  design: DesignOperations,
  mockup: string | undefined,
): Promise<DesignSystemSummary | undefined> {
  if (mockup === undefined) {
    return (await design.systems.list()).find(
      ({ name }) => name === DEFAULT_DESIGN_SYSTEM,
    );
  }
  const reading = await design.systems.reading(mockup);
  return reading && !reading.draft ? reading : undefined;
}

/**
 * Applies the design_update `body` carries to `design/` with no `mockup`, to
 * `mockup`'s draft while it holds one, and else to the design system the
 * mockup draws with. A write to a design system is kept as a version of that
 * system by the viewer: a draft is not a design system, so a write to one
 * keeps none.
 */
async function writeAndKeep(
  design: DesignOperations,
  mockup: string | undefined,
  body: Buffer,
): Promise<OpResult<DesignUpdated>> {
  const { group, ...input } = parsed(writeInput, body);
  const [update, opts] = designUpdateArgs(input);
  const reading =
    mockup === undefined ? undefined : await design.systems.reading(mockup);
  if (mockup !== undefined && (reading === undefined || reading.draft)) {
    return design.update(update, { ...opts, mockup });
  }
  const system = reading?.name ?? DEFAULT_DESIGN_SYSTEM;
  return design.history.write(
    system,
    {
      by: "you",
      summary: update.action,
      ...(group !== undefined && { group }),
    },
    () =>
      reading === undefined
        ? design.update(update, opts)
        : design.systems.write(system, update, opts),
  );
}

/**
 * The routes the mockup editor's Design system mode reads and writes
 * `design/` through: the same builder operations as the design_get and
 * design_update tools, with design_update's input, a compile that writes
 * nothing, which draws a change while it is made, and the export of the
 * design as DTCG and `DESIGN.md`. Development only, and platform owners
 * only, like the rest of the mockup API.
 */
export function registerDesignRoutes(
  design: DesignOperations = BUILDER_DESIGN,
) {
  class MockupDesignController extends Controller(
    MOCKUP_DESIGN_API,
    MockupOwnerController,
  ) {
    @Get("/")
    async read(): Promise<OpResult<MockupDesignAnswer>> {
      await this.assertOwner();
      const mockup = targetOf(this.requestContext);
      const answer = await design.get(mockup === undefined ? {} : { mockup });
      if (!answer.ok) return answer;
      const compiled = answer.data.editable
        ? await design.preview({ action: PREVIEW_ACTION }, mockup)
        : undefined;
      const data: MockupDesignAnswer = {
        design: answer.data,
        publicVariables: compiled?.ok ? compiled.data.publicVariables : [],
        componentsCss: compiled?.ok ? compiled.data.componentsCss : "",
        hostedFonts: HOSTED_FONTS.map(({ family }) => family),
        projectDirectory: answer.data.directory,
        fingerprint: await design.fingerprint(mockup),
      };
      const standing = await systemRead(design, mockup);
      if (standing) {
        data.system = {
          name: standing.name,
          platform: standing.platform,
          seq: await design.history.newest(standing.name),
        };
      }
      if (!standing?.platform) {
        const project = await design.systems.read(await platformOf(design));
        if (!project.ok) return project;
        data.project = projectOf(project.data);
        data.projectDirectory = project.data.directory;
      }
      return { ...answer, data };
    }

    @Route("handler", "patch", "/")
    async write(@RawBody() body: Buffer): Promise<OpResult<DesignUpdated>> {
      await this.assertOwner();
      return writeAndKeep(design, targetOf(this.requestContext), body);
    }

    @Post("preview")
    async preview(@RawBody() body: Buffer): Promise<OpResult<DesignPreview>> {
      await this.assertOwner();
      const [update] = designUpdateArgs({
        action: PREVIEW_ACTION,
        ...parsed(previewInput, body),
      });
      return design.preview(update, targetOf(this.requestContext));
    }

    @Get("usages")
    async usages(): Promise<CodeUsages> {
      await this.assertOwner();
      if (!isBuilderEnabled(true)) throw new Error(BUILDER_DISABLED_MESSAGE);
      return design.usages();
    }

    @Post("import")
    async import(): Promise<OpResult<MockupImportAnswer>> {
      await this.assertOwner();
      const input = parsed(
        importInput,
        await ReadBody(this.requestContext, IMPORT_BODY_LIMIT),
      );
      const mockup = targetOf(this.requestContext);
      const current = await design.get(mockup === undefined ? {} : { mockup });
      if (!current.ok) return current;
      if (!current.data.editable) {
        return {
          ok: false,
          error: { code: "unsupported", detail: current.data.reason },
        };
      }
      const imported = importDesign(input, current.data.document);
      if (Array.isArray(imported)) {
        return {
          ok: false,
          error: { code: "invalid_config", issues: imported },
        };
      }
      const compiled = await design.compile(imported.document);
      if (!compiled.ok) return compiled;
      return {
        ok: true,
        data: {
          ...imported,
          compiled: compiled.data,
          targets: Object.fromEntries(IMPORT_TARGETS),
        },
        changes: [],
      };
    }

    @Get("export")
    async export(): Promise<OpResult<DesignExport>> {
      await this.assertOwner();
      return design.export(targetOf(this.requestContext));
    }

    @Post("palette")
    async palette(@RawBody() body: Buffer): Promise<DesignPaletteAnswer> {
      await this.assertOwner();
      if (!isBuilderEnabled(true)) throw new Error(BUILDER_DISABLED_MESSAGE);
      const { color, derive = "plain" } = parsed(paletteInput, body);
      const made = DERIVED[derive];
      const source = made.source(color);
      const palette = made.palette(source);
      const tokens = Object.fromEntries(
        PALETTE_STEPS.map((step) => [
          step,
          { $type: "color" as const, $value: palette.steps[step] },
        ]),
      );
      return { anchor: palette.anchor, tokens, hex: hexColor(source) };
    }
  }
  return MockupDesignController;
}

/**
 * The routes of a mockup's draft of the design system, which `?mockup=`
 * names: apply it to `design/`, discard it, take the last apply or discard
 * back, and set where the editor writes. Development only, and platform
 * owners only, like the rest of the mockup API.
 */
export function registerDesignDraftRoutes(
  design: DesignOperations = BUILDER_DESIGN,
) {
  class MockupDesignDraftController extends Controller(
    MOCKUP_DESIGN_API,
    MockupOwnerController,
  ) {
    @Post("draft/apply")
    async apply(@RawBody() body: Buffer): Promise<OpResult<DesignUpdated>> {
      await this.assertOwner();
      return design.apply(
        requiredTarget(this.requestContext),
        parsed(applyInput, body),
      );
    }

    @Post("draft/discard")
    async discard(): Promise<OpResult<DesignDraft>> {
      await this.assertOwner();
      return design.discard(requiredTarget(this.requestContext));
    }

    @Post("draft/restore")
    async restore(): Promise<OpResult<DesignDraft>> {
      await this.assertOwner();
      return design.restore(requiredTarget(this.requestContext));
    }

    @Put("edits")
    async edits(@RawBody() body: Buffer): Promise<OpResult<DesignEdits>> {
      await this.assertOwner();
      return design.setEdits(parsed(editsInput, body).edits);
    }
  }
  return MockupDesignDraftController;
}

/** What `GET /api/mockup-design/systems/:system/history` answers. */
export interface DesignVersionList {
  system: { name: string; platform: boolean };
  /** Newest first. */
  versions: MockupVersionSummary[];
}

/** The answer of a version operation, a 404 for a version it does not hold. */
function found<Data>(answer: OpResult<Data>): OpResult<Data> {
  if (!answer.ok && answer.error.code === "not_found") {
    throw notFound("version");
  }
  return answer;
}

/**
 * The routes of the versions of a design system: the list, one version with
 * what it compiles to, and a restore that brings its files back as a new
 * version. Development only, and platform owners only, like the rest of the
 * mockup API.
 */
export function registerDesignHistoryRoutes(
  design: DesignOperations = BUILDER_DESIGN,
) {
  const { history } = design;

  function systemOf(raw: string): {
    name: DesignSystemName;
    platform: boolean;
  } {
    const system = history.system(raw);
    if (!system) throw notFound("designSystem");
    return system;
  }

  class MockupDesignHistoryController extends Controller(
    MOCKUP_DESIGN_API,
    MockupOwnerController,
  ) {
    @Get("systems/:system/history")
    async versions(
      @Parameter("system") raw: string,
    ): Promise<DesignVersionList> {
      await this.assertOwner();
      const system = systemOf(raw);
      return { system, versions: await history.list(system.name) };
    }

    @Get("systems/:system/history/:seq")
    async version(
      @Parameter("system") raw: string,
      @Parameter("seq") rawSeq: string,
    ): Promise<OpResult<DesignVersionAnswer>> {
      await this.assertOwner();
      const { name } = systemOf(raw);
      return found(await history.read(name, seqOf(rawSeq)));
    }

    @Post("systems/:system/history/:seq/restore")
    async restore(
      @Parameter("system") raw: string,
      @Parameter("seq") rawSeq: string,
    ): Promise<OpResult<{ seq: number }>> {
      await this.assertOwner();
      const { name } = systemOf(raw);
      return found(await history.restore(name, seqOf(rawSeq)));
    }
  }
  return MockupDesignHistoryController;
}
