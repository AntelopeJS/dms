import {
  Controller,
  Get,
  HTTPResult,
  Post,
  RawBody,
  ReadBody,
  Route,
} from "@antelopejs/interface-api";
import {
  type ColorValue,
  generatePalette,
  HOSTED_FONTS,
  PALETTE_STEPS,
  type PaletteStep,
  parseCssColor,
} from "@antelopejs/dms-design";
import {
  type DesignDocument,
  type DesignStructure,
  type DesignUpdate,
  type DesignUpdated,
  GetDesign,
  type MutationOpts,
  type OpResult,
  UpdateDesign,
} from "@antelopejs/interface-dms-builder";
import { z } from "zod";
import { BUILDER_DISABLED_MESSAGE, isBuilderEnabled } from "../config";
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
import { jsonDepth, MAX_JSON_DEPTH } from "./parse-spec";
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
});

/** A palette made from one color, as DTCG color tokens of `color.<name>.<step>`. */
export interface DesignPaletteAnswer {
  anchor: PaletteStep;
  tokens: Record<string, { $type: "color"; $value: ColorValue }>;
}

/**
 * What `GET /api/mockup-design` answers: design_get's structure, the public
 * variables of the design compiled now when it is editable, and the font
 * families the builder hosts.
 */
export interface MockupDesignAnswer {
  design: DesignStructure;
  publicVariables: DesignPreview["publicVariables"];
  hostedFonts: string[];
  /** The rules of the design's atom settings for the editor's design surfaces, where it draws what it edits. */
  componentsCss: DesignPreview["componentsCss"];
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
  get(): Promise<OpResult<DesignStructure>>;
  update(
    update: DesignUpdate,
    opts?: MutationOpts,
  ): Promise<OpResult<DesignUpdated>>;
  preview(update: DesignUpdate): Promise<OpResult<DesignPreview>>;
  usages(): Promise<CodeUsages>;
  compile(document: DesignDocument): Promise<OpResult<DesignPreview>>;
  export(): Promise<OpResult<DesignExport>>;
}

/** The builder's design operations. */
export const BUILDER_DESIGN: DesignOperations = {
  get: () => GetDesign(),
  update: (update, opts) => UpdateDesign(update, opts),
  preview: previewDesign,
  usages: projectCodeUsages,
  compile: previewDocument,
  export: exportDesign,
};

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

function badRequest(error: z.ZodError): HTTPResult {
  return new HTTPResult(HTTP_BAD_REQUEST, { message: error.message });
}

function parsed<T>(schema: z.ZodType<T>, body: Buffer): T {
  const json = jsonText.safeParse(body.toString("utf8"));
  if (!json.success) throw badRequest(json.error);
  const result = schema.safeParse(json.data);
  if (!result.success) throw badRequest(result.error);
  return result.data;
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
      const answer = await design.get();
      if (!answer.ok) return answer;
      const compiled = answer.data.editable
        ? await design.preview({ action: PREVIEW_ACTION })
        : undefined;
      return {
        ...answer,
        data: {
          design: answer.data,
          publicVariables: compiled?.ok ? compiled.data.publicVariables : [],
          componentsCss: compiled?.ok ? compiled.data.componentsCss : "",
          hostedFonts: HOSTED_FONTS.map(({ family }) => family),
        },
      };
    }

    @Route("handler", "patch", "/")
    async write(@RawBody() body: Buffer): Promise<OpResult<DesignUpdated>> {
      await this.assertOwner();
      return design.update(
        ...designUpdateArgs(parsed(DESIGN_UPDATE_INPUT, body)),
      );
    }

    @Post("preview")
    async preview(@RawBody() body: Buffer): Promise<OpResult<DesignPreview>> {
      await this.assertOwner();
      const [update] = designUpdateArgs({
        action: PREVIEW_ACTION,
        ...parsed(previewInput, body),
      });
      return design.preview(update);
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
      const current = await design.get();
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
      return design.export();
    }

    @Post("palette")
    async palette(@RawBody() body: Buffer): Promise<DesignPaletteAnswer> {
      await this.assertOwner();
      if (!isBuilderEnabled(true)) throw new Error(BUILDER_DISABLED_MESSAGE);
      const { color } = parsed(paletteInput, body);
      const palette = generatePalette(color);
      const tokens = Object.fromEntries(
        PALETTE_STEPS.map((step) => [
          step,
          { $type: "color" as const, $value: palette.steps[step] },
        ]),
      );
      return { anchor: palette.anchor, tokens };
    }
  }
  return MockupDesignController;
}
