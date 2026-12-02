import type { CompositionDefinition } from "@antelopejs/interface-dms/base/composition";
import { Logging } from "@antelopejs/interface-core/logging";
import { readDefinitionFile } from "../../mockup/compositions";
import { defaultMockupsDir, projectRootOf } from "../../mockup/files";

/**
 * The named composition `name` as the project's
 * `design/components/<name>.json` holds it now, read on each call so every
 * page follows an edit; a file that does not read as one is logged.
 */
export async function ReadCompositionDefinition(
  name: string,
): Promise<CompositionDefinition | undefined> {
  const read = await readDefinitionFile(
    projectRootOf(defaultMockupsDir()),
    name,
  );
  if (read && !read.ok) {
    Logging.Warn(
      `[DMS] design/components/${name}.json is no named composition: ${read.reason}`,
    );
  }
  return read?.ok ? read.definition : undefined;
}
