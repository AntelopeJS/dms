import {
  Controller,
  Get,
  HTTPResult,
  JSONBody,
  Post,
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
  type LogoSlot,
  type MutationOpts,
  type OpResult,
  UpdateDesign,
} from "@antelopejs/interface-dms-builder";
import { z } from "zod";
import {
  type DesignPreview,
  previewDesign,
  previewDocument,
} from "../implementations/dms-builder/engine/design-preview";
import {
  designObject,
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

const LOGO_SLOTS = [
  "default",
  "collapsed",
  "email",
  "favicon",
] as const satisfies readonly LogoSlot[];

/** design_update's input, which the builder checks again before it writes. */
const updateInput = z.strictObject({
  action: z.string(),
  theme: designObject.optional(),
  vision: z.string().nullable().optional(),
  tokens: z
    .strictObject({
      base: designObject.optional(),
      light: designObject.optional(),
      dark: designObject.optional(),
    })
    .optional(),
  uploads: z
    .array(
      z.strictObject({
        slot: z.enum(LOGO_SLOTS),
        mode: z.enum(["light", "dark"]),
        contentType: z.string(),
        base64Content: z.string(),
      }),
    )
    .optional(),
});
const writeInput = updateInput.extend({
  expectedVersion: z.string().optional(),
});
const previewInput = updateInput.omit({ action: true, uploads: true });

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

/** What the design routes run: design_get, design_update, and compiles of an update or a whole design that write nothing. */
export interface DesignOperations {
  get(): Promise<OpResult<DesignStructure>>;
  update(
    update: DesignUpdate,
    opts?: MutationOpts,
  ): Promise<OpResult<DesignUpdated>>;
  preview(update: DesignUpdate): Promise<OpResult<DesignPreview>>;
  compile(document: DesignDocument): Promise<OpResult<DesignPreview>>;
}

/** The builder's design operations. */
export const BUILDER_DESIGN: DesignOperations = {
  get: () => GetDesign(),
  update: (update, opts) => UpdateDesign(update, opts),
  preview: previewDesign,
  compile: previewDocument,
};

function parsed<T>(schema: z.ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new HTTPResult(HTTP_BAD_REQUEST, { message: result.error.message });
  }
  return result.data;
}

/**
 * The routes the mockup editor's Design system mode reads and writes
 * `design/` through: the same builder operations as the design_get and
 * design_update tools, with design_update's input, and a compile that writes
 * nothing, which draws a change while it is made. Development only, and
 * platform owners only, like the rest of the mockup API.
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
          hostedFonts: HOSTED_FONTS.map(({ family }) => family),
        },
      };
    }

    @Route("handler", "patch", "/")
    async write(@JSONBody() body: unknown): Promise<OpResult<DesignUpdated>> {
      await this.assertOwner();
      const { expectedVersion, ...update } = parsed(writeInput, body);
      return design.update(
        update,
        expectedVersion === undefined ? undefined : { expectedVersion },
      );
    }

    @Post("preview")
    async preview(@JSONBody() body: unknown): Promise<OpResult<DesignPreview>> {
      await this.assertOwner();
      return design.preview({
        action: PREVIEW_ACTION,
        ...parsed(previewInput, body),
      });
    }

    @Post("import")
    async import(
      @JSONBody(IMPORT_BODY_LIMIT) body: unknown,
    ): Promise<OpResult<MockupImportAnswer>> {
      await this.assertOwner();
      const input = parsed(importInput, body);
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

    @Post("palette")
    async palette(@JSONBody() body: unknown): Promise<DesignPaletteAnswer> {
      await this.assertOwner();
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
