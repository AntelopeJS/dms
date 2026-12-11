import {
  ImplementInterface,
  type InterfaceToImpl,
} from "@antelopejs/interface-core";
import { Logging } from "@antelopejs/interface-core/logging";
import { BUILDER_DISABLED_MESSAGE, isBuilderEnabled } from "./config";

type BuilderInterface = typeof import("@antelopejs/interface-dms-builder");

export { BUILDER_DISABLED_MESSAGE };

function refuseBuilderCall(): Promise<never> {
  return Promise.reject(new Error(BUILDER_DISABLED_MESSAGE));
}

/** Every operation of the interface's `Operations` map, under its own name and in the map, each rejecting at once, so a caller fails fast instead of waiting for a provider. */
function disabledBuilder(
  declaration: BuilderInterface,
): InterfaceToImpl<BuilderInterface> {
  const refusing = Object.fromEntries(
    Object.keys(declaration.Operations).map((name) => [
      name,
      refuseBuilderCall,
    ]),
  );
  return { ...refusing, Operations: refusing };
}

/**
 * Turns each design draft a project kept from 0.27 (`mockups/<name>/design-draft/`)
 * into a design system its mockup names, once per start. A failure leaves the
 * drafts on disk for the next start and does not stop this one.
 */
function migrateDraftsLeftByAnOlderVersion(
  migrateDesignDrafts: () => readonly { mockup: string; system: string }[],
): void {
  try {
    for (const { mockup, system } of migrateDesignDrafts()) {
      Logging.Info(
        `[DMS] the design draft of mockup ${mockup} is now the design system ${system}`,
      );
    }
  } catch (error) {
    Logging.Warn(
      `[DMS] design drafts left in mockups/ were not turned into design systems: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

/**
 * Serves `@antelopejs/interface-dms-builder` from this module. When the
 * builder is enabled (in development, or when `builder.enabled` says so) the
 * engine answers; otherwise every operation rejects at once with
 * {@link BUILDER_DISABLED_MESSAGE}. The engine's imports are dynamic so a
 * production start never loads the engine or `ts-morph`.
 *
 * @param dev Whether the runtime is in development mode.
 * @param env The configuration environment core launched with, which decides
 * the access of each external connection.
 */
export async function startBuilder(dev: boolean, env: string): Promise<void> {
  if (!isBuilderEnabled(dev)) {
    const declaration = await import("@antelopejs/interface-dms-builder");
    ImplementInterface(declaration, disabledBuilder(declaration));
    return;
  }
  const {
    envFileText,
    migrateDesignDrafts,
    recordInheritedVariables,
    recordLaunchEnvironment,
  } = await import("./implementations/dms-builder/engine");
  recordLaunchEnvironment(env);
  recordInheritedVariables(envFileText());
  migrateDraftsLeftByAnOlderVersion(migrateDesignDrafts);
  void ImplementInterface(
    await import("@antelopejs/interface-dms-builder"),
    await import("./implementations/dms-builder"),
  );
}
