import { isModuleEntry } from "./modules";
import type { OpenResource } from "./resource-ops";
import { findImporters, type Transaction } from "./writable";

/**
 * Takes the resource's two files out of the index file beside them. An index left with nothing
 * goes with every import of it, unless it is its module's entry.
 */
export function unlinkFromIndex(
  transaction: Transaction,
  { project, databaseFile, dataApiFile }: OpenResource,
): void {
  const indexFile = databaseFile
    .getDirectory()
    .getSourceFile((file) => file.getBaseName() === "index.ts");
  if (!indexFile) {
    return;
  }
  const indexPath = indexFile.getFilePath();
  const indexImporters = findImporters(project, indexPath);
  transaction.track(indexFile);
  for (const target of [databaseFile, dataApiFile]) {
    for (const importer of findImporters(project, target.getFilePath())) {
      if (importer.getSourceFile() === indexFile) {
        importer.remove();
      }
    }
  }
  if (indexFile.getStatements().length > 0 || isModuleEntry(indexPath)) {
    return;
  }
  for (const importer of indexImporters) {
    transaction.track(importer.getSourceFile());
    importer.remove();
  }
  transaction.trackDelete(indexFile);
}
