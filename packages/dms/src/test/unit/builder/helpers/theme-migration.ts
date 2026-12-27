import type {
  DesignUpdate,
  ThemeLayerMigration,
} from "@antelopejs/interface-dms-builder";
import { UpdateDesign } from "../../../../implementations/dms-builder";
import { expectOk } from "../harness";
import { registerProjectLayer } from "./design-harness";
import type { LayerFiles } from "./theme-layers";
import { writeLayer } from "./theme-migration-oracle";

export const STYLESHEET = "app/assets/css/theme.css";

export const ENTRY = `import "./app/assets/css/theme.css";
import type { DmsFrontendModule } from "#dms/frontend-module";

const projectFrontend: DmsFrontendModule = { setup() {} };

export default projectFrontend;
`;

/** Writes a theme layer whose entry imports `stylesheet`, with `more` files over it, and migrates it with `change` in the same update. */
export async function migrate(
  stylesheet: string,
  more: LayerFiles = {},
  change: Partial<DesignUpdate> = {},
): Promise<ThemeLayerMigration> {
  writeLayer({ "dms.frontend.ts": ENTRY, [STYLESHEET]: stylesheet, ...more });
  await registerProjectLayer();
  const updated = expectOk(
    await UpdateDesign({
      action: "Migrate",
      migrateThemeLayer: true,
      ...change,
    }),
    "UpdateDesign",
  );
  if (updated.themeLayer === undefined) throw new Error("no migration report");
  return updated.themeLayer;
}

export function reasonOf(report: ThemeLayerMigration, what: string): string {
  const kept = report.kept.find((entry) => entry.what === what);
  if (kept === undefined) throw new Error(`${what} is not kept`);
  return kept.reason;
}

export function destinationOf(
  report: ThemeLayerMigration,
  what: string,
): string {
  const moved = report.moved.find((entry) => entry.what === what);
  if (moved === undefined) throw new Error(`${what} did not move`);
  return moved.to;
}
