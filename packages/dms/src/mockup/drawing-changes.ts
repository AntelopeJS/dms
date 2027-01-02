import { readdir } from "node:fs/promises";
import { Logging } from "@antelopejs/interface-core/logging";
import { mockupDesignSystem } from "../implementations/dms-builder/engine/design-systems";
import { onCompositionChanged } from "./composition-history";
import { onDesignWritten } from "./design-history";
import { projectRootOf } from "./files";
import type { RecordOptions } from "./history";
import { keepingHistory } from "./keeping-history";
import { type JsonObject, type MockupName, parseMockupName } from "./model";
import {
  checkSpec,
  parseSpecObject,
  readSpecFile,
  recordWithUses,
  withSpecLock,
} from "./source";
import { BACKEND_PHRASES } from "./summary-phrases";

/**
 * Records the spec of each mockup of `mockupsDir` that `reaches` says a
 * change reaches, its design system or a named composition it uses, as a
 * version by `meta`: the spec stayed and its drawing changed. A mockup
 * whose newest version was made with the design version and compositions it
 * is drawn with now records nothing, nor does one whose spec does not
 * compile. Each waits for its spec lock.
 */
async function recordDrawingChange(
  mockupsDir: string,
  meta: Pick<RecordOptions, "by" | "summary" | "phrases" | "group">,
  reaches: (spec: JsonObject, uses: readonly string[]) => boolean,
): Promise<void> {
  let entries: string[];
  try {
    entries = await readdir(mockupsDir);
  } catch {
    return;
  }
  for (const name of entries.flatMap((entry) => parseMockupName(entry) ?? [])) {
    await keepingHistory(`mockup "${name}"`, () =>
      withSpecLock(mockupsDir, name, async () => {
        const read = await readSpecFile(mockupsDir, name);
        const spec =
          read.kind === "text" ? parseSpecObject(read.text) : undefined;
        const checked = spec && (await checkSpec(mockupsDir, name, spec));
        if (!spec || !checked?.ok || !reaches(spec, checked.compiled.used)) {
          return;
        }
        await recordWithUses(
          mockupsDir,
          name,
          spec,
          { ...meta, drawingChanged: true },
          checked.compiled,
        );
      }),
    );
  }
}

/**
 * Records `spec`, the spec of `name`, as a version when what draws it, its
 * design version or a named composition it uses, is not that of the newest
 * version, as a change made outside the editor: a design system edited by
 * hand records nothing until then. A spec that does not compile records
 * nothing. Callers hold the spec lock of `name`.
 */
export async function recordOutsideDrawing(
  mockupsDir: string,
  name: MockupName,
  spec: JsonObject,
): Promise<void> {
  const checked = await checkSpec(mockupsDir, name, spec);
  if (!checked.ok) return;
  await recordWithUses(
    mockupsDir,
    name,
    spec,
    { by: "disk", ...BACKEND_PHRASES.outsideChange(), drawingChanged: true },
    checked.compiled,
  );
}

/**
 * Records a version of each mockup of `mockupsDir` whose drawing a change
 * reaches while its spec stays: a write to the design system it is drawn
 * with, by the writer of that write and in its write group, so the AI's one
 * run stays one version; and a named composition it uses that changed on
 * disk. Answers what stops it.
 */
export function recordDrawingChanges(mockupsDir: string): () => void {
  const root = projectRootOf(mockupsDir);
  const record = (
    meta: Pick<RecordOptions, "by" | "summary" | "phrases" | "group">,
    reaches: Parameters<typeof recordDrawingChange>[2],
  ) => {
    recordDrawingChange(mockupsDir, meta, reaches).catch((error: unknown) => {
      Logging.Warn(
        `[DMS] the mockups a change of their drawing reached could not be recorded: ${meta.summary ?? ""}`,
        error,
      );
    });
  };
  const stops = [
    onDesignWritten((system, { by, group }) =>
      record(
        {
          by,
          ...BACKEND_PHRASES.designChanged(system),
          ...(group !== undefined && { group }),
        },
        (spec) => mockupDesignSystem(root, spec) === system,
      ),
    ),
    onCompositionChanged((name) =>
      record(
        { by: "disk", ...BACKEND_PHRASES.compositionChanged(name) },
        (_spec, uses) => uses.includes(name),
      ),
    ),
  ];
  return () => {
    for (const stop of stops) stop();
  };
}
