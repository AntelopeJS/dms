import type { AiConfig } from "@antelopejs/interface-dms/ai";
import { Logging } from "@antelopejs/interface-core/logging";
import { z } from "zod";
import type { DmsAiConfig } from "./internal/ai-config";

const DmsAiConfigSchema = z
  .strictObject({
    analyst: z.union([z.literal(false), z.enum(["structure", "data"])]),
    actions: z.boolean(),
    subscription: z.enum(["member", "server"]),
  })
  .partial()
  .optional() satisfies z.ZodType<DmsAiConfig | undefined>;

/** The AI configuration a module that sets none runs with, in production. */
const PRODUCTION_DEFAULTS: AiConfig = {
  analyst: false,
  actions: false,
  subscription: "member",
};

let resolved: AiConfig = PRODUCTION_DEFAULTS;

/**
 * Reads the `ai` configuration once, as the module constructs: defaults
 * applied, the subscription always the machine's own in development, and
 * Read on rows in development when the configuration leaves it off.
 *
 * @throws Error on a value outside the documented ones, or on `actions: true`
 * with `analyst: false`
 */
export function applyAiConfig(raw: unknown, dev: boolean): AiConfig {
  const parsed = DmsAiConfigSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(
      `[DMS] The ai config is invalid: ${parsed.error.issues
        .map((issue) => `ai.${issue.path.join(".")}: ${issue.message}`)
        .join("; ")}`,
    );
  }
  const configured = { ...PRODUCTION_DEFAULTS, ...parsed.data };
  if (configured.actions && configured.analyst === false) {
    throw new Error(
      '[DMS] ai.actions is true while ai.analyst is false: an agent cannot act on data it cannot read. Set ai.analyst to "structure" or "data", or ai.actions to false.',
    );
  }
  if (configured.actions && configured.analyst === "structure") {
    Logging.Warn(
      '[DMS] ai.actions is true while ai.analyst is "structure": agents see no row values, so they run no action. Set ai.analyst to "data" for agents to act.',
    );
  }
  resolved = dev
    ? {
        ...configured,
        analyst: configured.analyst === false ? "data" : configured.analyst,
        subscription: "server",
      }
    : configured;
  return resolved;
}

/** The AI configuration of this run, as {@link applyAiConfig} resolved it. */
export function aiConfig(): AiConfig {
  return resolved;
}

/**
 * Whether members reach `/dms/mcp` and its OAuth routes: while Read is on,
 * which it always is in development.
 */
export function memberMcpServed(): boolean {
  return resolved.analyst !== false;
}

/** Whether agents see the structure of the data and no value of it. */
export function structureOnly(): boolean {
  return resolved.analyst === "structure";
}
