import { z } from "zod";
import { createLookupCache, type Freshness } from "./cache";
import { runNpm } from "./npm";
import type { PackageRelease } from "./types";

const RELEASE_LIFETIMES = { found: 60 * 60 * 1000, failed: 5 * 60 * 1000 };
const NPM_VIEW_TIMEOUT_MS = 30_000;
const LATEST_TAG = "latest";
export const INTERFACE_PACKAGE = "@antelopejs/interface-dms";

/** What `npm view` answers of a release, its malformed optional fields left out. */
const ReleaseViewSchema = z.object({
  version: z.string().min(1),
  description: z.string().trim().optional().catch(undefined),
  dependencies: z.record(z.string(), z.string()).optional().catch(undefined),
  antelopeJs: z
    .object({ implements: z.array(z.coerce.string()).catch([]) })
    .optional()
    .catch(undefined),
});

const releases = createLookupCache<PackageRelease>(RELEASE_LIFETIMES);

/**
 * `npm view <spec> <fields> --json`, run in the project so its npm
 * configuration (private registry, credentials) applies, read with `answer`.
 * Undefined when the registry has nothing to say or `answer` refuses it, and
 * once `signal` aborts.
 */
export async function npmView<Answer>(
  spec: string,
  fields: readonly string[],
  projectPath: string,
  answer: z.ZodType<Answer>,
  signal?: AbortSignal,
): Promise<Answer | undefined> {
  try {
    const stdout = await runNpm(["view", spec, ...fields, "--json"], {
      cwd: projectPath,
      timeout: NPM_VIEW_TIMEOUT_MS,
      signal,
    });
    return answer.parse(stdout.trim() ? JSON.parse(stdout) : undefined);
  } catch {
    return undefined;
  }
}

async function viewLatest(
  packageName: string,
  projectPath: string,
): Promise<PackageRelease | undefined> {
  const view = await npmView(
    `${packageName}@${LATEST_TAG}`,
    ["version", "description", "dependencies", "antelopeJs"],
    projectPath,
    ReleaseViewSchema,
  );
  if (!view) return undefined;
  const { version, description, dependencies, antelopeJs } = view;
  return {
    version,
    description: description || undefined,
    interfaceRange: dependencies?.[INTERFACE_PACKAGE],
    dependencies: dependencies ?? {},
    implements: antelopeJs?.implements ?? [],
  };
}

/**
 * The latest release of `packageName`, read with the project's npm
 * configuration so a private registry and its credentials apply. Cached for an
 * hour; undefined when the registry cannot say.
 */
export function latestRelease(
  packageName: string,
  projectPath: string,
  freshness: Freshness,
): Promise<PackageRelease | undefined> {
  return releases.get(packageName, () => viewLatest(packageName, projectPath), {
    freshness,
  });
}

/**
 * The `description` of the npm package `packageName`, from the lookup
 * {@link latestRelease} makes and caches. Undefined when the registry cannot
 * say or the package has none.
 */
export async function packageDescription(
  packageName: string,
  projectPath: string,
  freshness: Freshness = "cached",
): Promise<string | undefined> {
  return (await latestRelease(packageName, projectPath, freshness))
    ?.description;
}
