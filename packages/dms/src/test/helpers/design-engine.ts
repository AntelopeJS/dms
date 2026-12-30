import type { AxiosInstance } from "axios";
import { z } from "zod";
import { GetDesign, UpdateDesign } from "../../implementations/dms-builder";
import { BUILDER_DESIGN, type DesignOperations } from "../../mockup";
import {
  createDesignFixture,
  destroyDesignFixture,
  OP_TIMEOUT,
} from "../unit/builder/helpers/design-harness";
import { serveMockupRoutes } from "./mockup-routes";

/** The design routes' operations on the builder engine itself, without the interface in between. */
export const ENGINE_DESIGN: DesignOperations = {
  ...BUILDER_DESIGN,
  get: GetDesign,
  update: UpdateDesign,
};

/**
 * Serves the mockup routes over {@link ENGINE_DESIGN} for the enclosing suite,
 * on a fresh design fixture per test, with an optional per-test setup hook.
 */
export function serveDesign(
  suite: Mocha.Suite | Mocha.Context,
  setup?: () => void,
): () => AxiosInstance {
  suite.timeout(OP_TIMEOUT);
  const served = serveMockupRoutes(JSON.stringify({ version: 1, pages: [] }), {
    design: ENGINE_DESIGN,
  });
  beforeEach(() => {
    createDesignFixture();
    setup?.();
  });
  afterEach(() => {
    destroyDesignFixture();
  });
  return () => served().owner;
}

/** A design update body that sets `ui.radius` to `rem`. */
export const radiusUpdate = (rem: number) => ({
  action: `Radius ${rem}rem`,
  tokens: {
    base: {
      ui: {
        radius: { $type: "dimension", $value: { value: rem, unit: "rem" } },
      },
    },
  },
});

export const designSystemEntrySchema = z.object({
  name: z.string(),
  platform: z.boolean(),
  seq: z.number(),
});

export const createdSystemSchema = z.object({
  ok: z.literal(true),
  data: designSystemEntrySchema,
});

export const designHistoryListSchema = z.object({
  versions: z.array(z.object({ seq: z.number(), summary: z.string() })),
});
