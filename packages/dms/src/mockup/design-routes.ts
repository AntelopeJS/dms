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
  type DesignStructure,
  type DesignUpdate,
  type DesignUpdated,
  GetDesign,
  type MutationOpts,
  type OpResult,
  UpdateDesign,
} from "@antelopejs/interface-dms-builder";
import { z } from "zod";
import { BUILDER_DISABLED_MESSAGE } from "../builder";
import { isBuilderEnabled } from "../config";
import type { DesignPreview } from "../implementations/dms-builder/engine/design";
import { JsonObjectSchema } from "../mcp/json";
import { DESIGN_UPDATE_INPUT } from "../mcp/tools/design";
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
}

/** What the design routes run: design_get, design_update, and a compile of an update that writes nothing. */
export interface DesignOperations {
  get(): Promise<OpResult<DesignStructure>>;
  update(
    update: DesignUpdate,
    opts?: MutationOpts,
  ): Promise<OpResult<DesignUpdated>>;
  preview(update: DesignUpdate): Promise<OpResult<DesignPreview>>;
}

/**
 * The builder's design operations. The preview loads the engine on its first
 * call, as the builder does, and is refused, like every builder operation,
 * where the builder is not enabled.
 */
export const BUILDER_DESIGN: DesignOperations = {
  get: () => GetDesign(),
  update: (update, opts) => UpdateDesign(update, opts),
  preview: async (update) => {
    if (!isBuilderEnabled(true)) throw new Error(BUILDER_DISABLED_MESSAGE);
    const { previewDesign } =
      await import("../implementations/dms-builder/engine/design");
    return previewDesign(update);
  },
};

function parsed<T>(schema: z.ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new HTTPResult(HTTP_BAD_REQUEST, { message: result.error.message });
  }
  return result.data;
}

function withTheme<T extends { theme?: unknown }>(
  input: T,
): Omit<T, "theme"> & Pick<DesignUpdate, "theme"> {
  const { theme, ...rest } = input;
  return theme === undefined
    ? rest
    : { ...rest, theme: JsonObjectSchema.parse(theme) };
}

/**
 * The routes the mockup editor's Design system mode reads and writes
 * `design/` through: the same builder operations as the design_get and
 * design_update tools, with their input, and a compile that writes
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
      const { expectedVersion, ...update } = withTheme(
        parsed(DESIGN_UPDATE_INPUT, body),
      );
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
        ...withTheme(parsed(previewInput, body)),
      });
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
