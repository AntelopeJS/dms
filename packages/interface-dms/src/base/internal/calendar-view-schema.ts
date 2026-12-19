import { z } from "zod";
import { type BlockOptionsFor, ui } from "../block-registry";
import type { CalendarView } from "../calendar";
import { blockTextSchema } from "./composed-text";
import {
  type CalendarSchemaConstants,
  timeOfDay,
  weekday,
} from "./calendar-values";

const viewId = () => ui(z.string().min(1).optional(), { label: "Key" });

const viewLabel = () =>
  ui(blockTextSchema().optional(), { label: "Label", widget: "text" });

const viewType = <Type extends CalendarView["type"]>(type: Type) =>
  ui(z.literal(type), { label: "Type", widget: "select" });

const viewHiddenDays = () =>
  ui(z.array(weekday).optional(), { label: "Hidden days", widget: "json" });

const viewDayStart = () =>
  ui(timeOfDay.optional(), { label: "Day starts at", widget: "text" });

const viewDayEnd = () =>
  ui(timeOfDay.optional(), { label: "Day ends at", widget: "text" });

const viewDays = () =>
  ui(z.number().int().min(1).optional(), {
    label: "Days spanned",
    widget: "number",
    min: 1,
  });

const viewResourcesAtOnce = () =>
  ui(z.number().int().min(1).optional(), {
    label: "Resources at once",
    widget: "number",
    min: 1,
  });

/**
 * The views, told apart by their `type`: a view takes only the options its type reads.
 *
 * @internal
 */
export function calendarViewSchema(
  scales: CalendarSchemaConstants["timelineScales"],
) {
  return z.discriminatedUnion("type", [
    z.strictObject({
      id: viewId(),
      type: viewType("day"),
      label: viewLabel(),
      hiddenDays: viewHiddenDays(),
      dayStart: viewDayStart(),
      dayEnd: viewDayEnd(),
    }),
    z.strictObject({
      id: viewId(),
      type: viewType("week"),
      label: viewLabel(),
      hiddenDays: viewHiddenDays(),
      dayStart: viewDayStart(),
      dayEnd: viewDayEnd(),
    }),
    z.strictObject({
      id: viewId(),
      type: viewType("days"),
      label: viewLabel(),
      days: viewDays(),
      hiddenDays: viewHiddenDays(),
      dayStart: viewDayStart(),
      dayEnd: viewDayEnd(),
    }),
    z.strictObject({
      id: viewId(),
      type: viewType("month"),
      label: viewLabel(),
      hiddenDays: viewHiddenDays(),
    }),
    z.strictObject({
      id: viewId(),
      type: viewType("list"),
      label: viewLabel(),
      days: viewDays(),
      hiddenDays: viewHiddenDays(),
    }),
    z.strictObject({
      id: viewId(),
      type: viewType("resources"),
      label: viewLabel(),
      days: viewDays(),
      hiddenDays: viewHiddenDays(),
      dayStart: viewDayStart(),
      dayEnd: viewDayEnd(),
      resourcesAtOnce: viewResourcesAtOnce(),
    }),
    z.strictObject({
      id: viewId(),
      type: viewType("timeline"),
      label: viewLabel(),
      days: viewDays(),
      hiddenDays: viewHiddenDays(),
      dayStart: viewDayStart(),
      dayEnd: viewDayEnd(),
      scale: ui(z.enum(scales).optional(), {
        label: "Timeline column",
        widget: "segmented",
      }),
      resourcesAtOnce: viewResourcesAtOnce(),
    }),
    z.strictObject({
      id: viewId(),
      type: viewType("year"),
      label: viewLabel(),
    }),
  ]) satisfies BlockOptionsFor<CalendarView>;
}

/**
 * The `views` option: a view type alone, or a view with its own options.
 *
 * @internal
 */
export function calendarViewsSchema(constants: CalendarSchemaConstants) {
  return z
    .array(
      z.union([
        z.enum(constants.viewTypes),
        calendarViewSchema(constants.timelineScales),
      ]),
    )
    .optional()
    .describe(
      "The views offered. A string is a view of that type. Defaults to month, week, day and list.",
    );
}
