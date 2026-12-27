import { words } from "./name-words";
import { contentVersion } from "./page-structure";

const DIGEST_LENGTH = 8;

/**
 * A database name as a folder and a segment of a route: its words, or a digest of a name that
 * holds none.
 */
export function pathPart(name: string): string {
  return words(name).join("-") || contentVersion(name).slice(0, DIGEST_LENGTH);
}
