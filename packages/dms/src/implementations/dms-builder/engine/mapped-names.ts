import type { FieldSpec } from "@antelopejs/interface-dms-builder";
import { refuse } from "./mapping-refusal";
import { words } from "./name-words";
import { contentVersion } from "./page-structure";
import { MAPPED_FILE_IMPORTS } from "./reserved-names";
import type { ResourceNames } from "./resource-emit";

const DIGEST_LENGTH = 8;

/**
 * A database name as a folder and a segment of a route: its words, or a digest of a name that
 * holds none.
 */
export function pathPart(name: string): string {
  return words(name).join("-") || contentVersion(name).slice(0, DIGEST_LENGTH);
}

/** Refuses the names of a relation whose files already use one of them for something else. */
export function refuseClashingNames(
  relation: string,
  { className, modelName }: ResourceNames,
  fields: FieldSpec[],
): void {
  const usesRecord = fields.some((field) =>
    field.dbField?.ts.startsWith("Record<"),
  );
  const clash = [className, modelName].find(
    (name) =>
      MAPPED_FILE_IMPORTS.has(name) || (usesRecord && name === "Record"),
  );
  if (clash) {
    refuse(
      `relation ${relation} needs another className: "${clash}" is a name its files already use`,
    );
  }
}
