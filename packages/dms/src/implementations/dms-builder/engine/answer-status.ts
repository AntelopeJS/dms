import type { QueryResponseBody } from "@antelopejs/interface-dms-builder";
import { isPlainObject } from "./plain-object";

/** Whether a previewed answer would render as an empty or all-zero block. */
export function answerStatus(body: QueryResponseBody): "ok" | "empty" | "zero" {
  if (!isPlainObject(body)) {
    return "zero";
  }
  const { series, items, value } = body;
  if (Array.isArray(items)) {
    if (items.length === 0) {
      return "empty";
    }
    return items.every((item) => !(isPlainObject(item) && item.value))
      ? "zero"
      : "ok";
  }
  if (Array.isArray(series)) {
    const points = series.flatMap((entry): unknown[] =>
      isPlainObject(entry) && Array.isArray(entry.data) ? entry.data : [entry],
    );
    if (points.length === 0) {
      return "empty";
    }
    return points.every((point) => !(isPlainObject(point) ? point.y : point))
      ? "zero"
      : "ok";
  }
  return value === undefined || value === null || value === 0 ? "zero" : "ok";
}
