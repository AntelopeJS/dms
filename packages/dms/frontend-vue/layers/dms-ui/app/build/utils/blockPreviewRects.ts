import type { JsonValue } from "../../../../dms-core/app/types/json";
import { isNumber, isString } from "../../../../dms-core/app/utils/type-check";
import type { BlockItemAddress } from "./blockItems";
import { isObjectValue } from "./json";

/** A box in the preview's document, in CSS pixels from its top-left corner. */
export interface PreviewRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Inline CSS positioning for `rect`, in pixels from its container's top-left corner. */
export function rectStyle(rect: PreviewRect) {
  return {
    left: `${rect.x}px`,
    top: `${rect.y}px`,
    width: `${rect.width}px`,
    height: `${rect.height}px`,
  };
}

/** Whether `point` sits inside `rect`, edges included. */
export function containsPoint(
  rect: PreviewRect,
  point: { x: number; y: number },
): boolean {
  return (
    point.x >= rect.x &&
    point.x <= rect.x + rect.width &&
    point.y >= rect.y &&
    point.y <= rect.y + rect.height
  );
}

/** How a text is drawn, so an input laid over it reads the same. */
export interface PreviewFont {
  family: string;
  size: string;
  weight: string;
  lineHeight: string;
  letterSpacing: string;
  color: string;
  align: string;
}

/** Where one block of the preview sits. */
export interface PreviewBlockRect {
  /** Layout path of the block, as `select` names it. */
  path: string;
  rect: PreviewRect;
}

/** Where one static item of a list block sits. */
export interface PreviewItemRect extends BlockItemAddress {
  /** Layout path of the block that draws the item, as `select` names it. */
  path: string;
  rect: PreviewRect;
}

/** Whether `value` is a finite number. */
export function isFiniteNumber(value: JsonValue | undefined): value is number {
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

/** The address of an item a preview reported, or undefined when the option is no string or the index no whole number. */
export function parseBlockItemAddress(
  value: JsonValue | undefined,
): BlockItemAddress | undefined {
  if (!isObjectValue(value)) return undefined;
  const { option, index } = value;
  return isString(option) &&
    isNumber(index) &&
    Number.isInteger(index) &&
    index >= 0
    ? { option, index }
    : undefined;
}

function parseItemRect(
  value: JsonValue | undefined,
): PreviewItemRect | undefined {
  if (!isObjectValue(value) || !isString(value.path)) return undefined;
  const address = parseBlockItemAddress(value);
  const rect = parseRect(value.rect);
  return address && rect ? { path: value.path, ...address, rect } : undefined;
}

/** Where each static item of a preview sits, none when it reported none, or undefined when any entry is malformed. */
export function parseItemRects(
  value: JsonValue | undefined,
): PreviewItemRect[] | undefined {
  if (value === undefined) return [];
  if (!Array.isArray(value)) return undefined;
  const items = value.map(parseItemRect);
  return items.every((item) => item !== undefined) ? items : undefined;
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
