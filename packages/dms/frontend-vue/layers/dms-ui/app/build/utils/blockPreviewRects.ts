import type { JsonValue } from "../../../../dms-core/app/types/json";
import { isNumber, isString } from "../../../../dms-core/app/utils/type-check";
import type {
  PreviewBlockRect,
  PreviewFont,
  PreviewRect,
} from "./blockPreviewMessages";
import { isObjectValue } from "./json";

function isFiniteNumber(value: JsonValue | undefined): value is number {
  return isNumber(value) && Number.isFinite(value);
}

/** A rectangle a preview reported, or undefined when any side is not a finite number. */
export function parseRect(
  value: JsonValue | undefined,
): PreviewRect | undefined {
  if (!isObjectValue(value)) return undefined;
  const { x, y, width, height } = value;
  return isFiniteNumber(x) &&
    isFiniteNumber(y) &&
    isFiniteNumber(width) &&
    isFiniteNumber(height)
    ? { x, y, width, height }
    : undefined;
}

/** The type a preview reported for a text, or undefined when a field is missing. */
export function parseFont(
  value: JsonValue | undefined,
): PreviewFont | undefined {
  if (!isObjectValue(value)) return undefined;
  const { family, size, weight, lineHeight, letterSpacing, color, align } =
    value;
  return isString(family) &&
    isString(size) &&
    isString(weight) &&
    isString(lineHeight) &&
    isString(letterSpacing) &&
    isString(color) &&
    isString(align)
    ? { family, size, weight, lineHeight, letterSpacing, color, align }
    : undefined;
}

function parseBlockRect(
  value: JsonValue | undefined,
): PreviewBlockRect | undefined {
  if (!isObjectValue(value) || !isString(value.path)) return undefined;
  const rect = parseRect(value.rect);
  return rect ? { path: value.path, rect } : undefined;
}

/** Where each block of a preview sits, or undefined when any entry is malformed. */
export function parseBlockRects(
  value: JsonValue | undefined,
): PreviewBlockRect[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const blocks = value.map(parseBlockRect);
  return blocks.every((block) => block !== undefined) ? blocks : undefined;
}

/** Whether two layouts place the same blocks, in the same order, in the same boxes. */
export function sameBlockRects(
  left: readonly PreviewBlockRect[] | undefined,
  right: readonly PreviewBlockRect[],
): boolean {
  return (
    left !== undefined &&
    left.length === right.length &&
    left.every((block, index) => {
      const other = right[index];
      return (
        other !== undefined &&
        block.path === other.path &&
        block.rect.x === other.rect.x &&
        block.rect.y === other.rect.y &&
        block.rect.width === other.rect.width &&
        block.rect.height === other.rect.height
      );
    })
  );
}
