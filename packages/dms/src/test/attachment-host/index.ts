import "./derived";
import "./native";
import "./capabilities";
import "./archive";
import "./computed";
import "./conditions";
import "./tenant-models";
import "./column-values";
import "./money";
import "./import";
import "./owner-only";
import "./custom-route";
import "./module-table";
import "./external-connection";
import "./grouped-order";
import "./hand-ordered";
import "./audited";
import "./audited-outside";
import "./audited-notes";
import "./agent-tasks";
import "./row-id-key";
import "./member-visits";
import "./observed-notes";
import "./picker-targets";
import "./record-pages";
import { registerObservedDeletionHooks } from "./observed-notes-deletion-hooks";

/**
 * Registers from `start()`, after every module constructed, so its handlers run
 * after the DMS's own, as a module installed beside the DMS's would.
 */
export function start(): void {
  registerObservedDeletionHooks();
}
