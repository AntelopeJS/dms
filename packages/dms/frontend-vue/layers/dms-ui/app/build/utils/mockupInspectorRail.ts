import { isString } from "../../../../dms-core/app/utils/type-check";
import type { MockupBlockType } from "./mockupCatalog";
import { blockName } from "./mockupOutline";
import { MOCKUP_SKETCH_TYPE, type MockupSpecNode } from "./mockupSpec";

/** How many characters of a selection's name the rail keeps before it cuts the name with an ellipsis. */
export const INSPECTOR_RAIL_NAME_LIMIT = 28;

/** The rail's two phrases, in the editor's language. */
export interface InspectorRailPhrases {
  /** The rail with nothing selected. */
  bare: string;
  /** The rail naming a selection. */
  named: (name: string) => string;
}

/**
 * The text written vertically on an inspector's rail: the inspector's name,
 * then the selection's, all in capitals. A name longer than
 * {@link INSPECTOR_RAIL_NAME_LIMIT} characters is cut and ends with an
 * ellipsis; with no name, or a blank one, the rail says the inspector's name
 * alone.
 */
export function inspectorRailText(
  name: string | undefined,
  phrases: InspectorRailPhrases,
  locale: string,
): string {
  const letters = Array.from(name?.trim() ?? "");
  if (letters.length === 0) return phrases.bare.toLocaleUpperCase(locale);
  const shown =
    letters.length > INSPECTOR_RAIL_NAME_LIMIT
      ? `${letters.slice(0, INSPECTOR_RAIL_NAME_LIMIT).join("").trimEnd()}…`
      : letters.join("");
  return phrases.named(shown).toLocaleUpperCase(locale);
}

/**
 * What the Pages inspector's rail calls a selected block: the block's own
 * title, else its type's name, `sketchName` for a sketch.
 */
export function blockSelectionName(
  node: MockupSpecNode,
  catalog: ReadonlyMap<string, MockupBlockType>,
  sketchName: string,
): string {
  const title = node.options?.title;
  if (isString(title) && title.trim() !== "") return title.trim();
  return node.type === MOCKUP_SKETCH_TYPE
    ? sketchName
    : blockName(node, catalog);
}

/** What the Components inspector's rail calls a selected atom variant: the atom's name, then the variant's. */
export function variantSelectionName(atom: string, variant: string): string {
  return `${atom} · ${variant}`;
}
