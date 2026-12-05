import type { JsonValue } from "../../../../dms-core/app/types/json";
import { isString } from "../../../../dms-core/app/utils/type-check";
import { isObjectValue } from "./json";

/** An atom of the Components canvas, as the preview names a marked element. */
export interface PreviewAtom {
  atom: string;
  variant: string;
}

const ATOM_NAME = /^[a-z][a-zA-Z]{0,39}$/;
const ATOM_VARIANT = /^[\w?-]{1,80}$/;

/** The atom a message of the preview names, or undefined when `value` is not one. */
export function parsePreviewAtom(
  value: JsonValue | undefined,
): PreviewAtom | undefined {
  if (!isObjectValue(value)) return undefined;
  const { atom, variant } = value;
  return isString(atom) &&
    isString(variant) &&
    ATOM_NAME.test(atom) &&
    ATOM_VARIANT.test(variant)
    ? { atom, variant }
    : undefined;
}
