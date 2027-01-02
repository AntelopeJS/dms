import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeFrontendModulesUnder } from "../../store/frontend";

/**
 * An empty folder for the frontend modules the enclosing suite registers,
 * whose modules and the folder go once the suite ends, so no later suite of
 * the process serves them or walks a folder through them.
 */
export function suiteFrontendLayer(): string {
  const folder = mkdtempSync(join(tmpdir(), "dms-frontend-layer-"));
  after(() => {
    removeFrontendModulesUnder(folder);
    rmSync(folder, { recursive: true, force: true });
  });
  return folder;
}
