import { literalString } from "./constant-value";
import { errorText } from "./map-resources-pages";
import { propertyNamed } from "./modules";
import { ownModuleId } from "./own-connections";
import { MODULES, objectAt, StepRefusal } from "./project-config";
import { configureProject } from "./project-config-ops";
import { readableConfig } from "./project-config-readers";

const STAGING_URL_KEY = "stagingUrl";

/** What `antelope.config.ts` gives the DMS's `studio.stagingUrl`: nothing, a plain string, or code the Studio does not rewrite. */
export type WrittenStagingUrl =
  | { kind: "none" }
  | { kind: "plain"; address: string }
  | { kind: "code" };

export function writtenStagingUrl(): WrittenStagingUrl {
  const draft = readableConfig();
  if (!draft) return { kind: "none" };
  try {
    const studio = objectAt(draft, [
      MODULES,
      ownModuleId(),
      "config",
      "studio",
    ]);
    const property = studio && propertyNamed(studio, STAGING_URL_KEY);
    if (!property) return { kind: "none" };
    const address = literalString(property.getInitializer())?.trim();
    return address ? { kind: "plain", address } : { kind: "code" };
  } catch (error) {
    if (error instanceof StepRefusal) return { kind: "code" };
    throw error;
  }
}

/** Writes `address` as the DMS's `studio.stagingUrl` in `antelope.config.ts`, and answers why the configuration refused it, if it did. */
export function writeStagingUrl(address: string): string | undefined {
  const written = configureProject([
    {
      op: "ConfigureModule",
      id: ownModuleId(),
      entry: { config: { studio: { [STAGING_URL_KEY]: address } } },
    },
  ]);
  return written.ok ? undefined : errorText(written.error);
}
