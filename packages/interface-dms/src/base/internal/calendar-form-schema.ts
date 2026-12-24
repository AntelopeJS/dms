import { z } from "zod";
import { type BlockOptionsFor, ui } from "../block-registry";
import type {
  CalendarCreate,
  CalendarDetails,
  CalendarEditing,
  CalendarField,
  CalendarFieldOption,
  CalendarRelation,
  CalendarRelationField,
  CalendarValueField,
  CalendarValueFieldKind,
} from "../calendar";
import { blockTextSchema } from "./composed-text";
import type { CalendarSchemaConstants } from "./calendar-values";

/** @internal */
export const CalendarFieldOptionSchema = z.strictObject({
  value: ui(z.string().describe("The value kept when the choice is picked."), {
    label: "Value",
  }),
  label: ui(blockTextSchema(), { label: "Label", widget: "text" }),
  icon: ui(
    z.string().optional().describe("Drawn before the label. Defaults to none."),
    { label: "Icon", widget: "icon" },
  ),
}) satisfies BlockOptionsFor<CalendarFieldOption>;

const CalendarCreateSchema = z.strictObject({
  trigger: ui(
    z
      .enum(["click", "doubleClick", "drag"])
      .optional()
      .describe(
        "What creates an event on an empty slot. `drag` creates one over the range dragged. Defaults to `click`.",
      ),
    { label: "Trigger", widget: "segmented" },
  ),
  buttonLabel: ui(
    blockTextSchema()
      .optional()
      .describe(
        'The label of the create button of the toolbar. Defaults to "New event".',
      ),
    { label: "Button label", widget: "text" },
  ),
}) satisfies BlockOptionsFor<CalendarCreate>;

const CalendarDetailsSchema = z.strictObject({
  container: ui(
    z
      .enum(["drawer", "modal", "popover"])
      .optional()
      .describe(
        "Where the details of an event open. A popover opens as a drawer in a narrow calendar. Defaults to `drawer`.",
      ),
    { label: "Container", widget: "segmented" },
  ),
  editDirectly: ui(
    z
      .boolean()
      .optional()
      .describe(
        "Opens the form at once on an event that can be edited, in place of the read view. Defaults to `false`.",
      ),
    { label: "Open the form at once", widget: "switch" },
  ),
}) satisfies BlockOptionsFor<CalendarDetails>;

const CalendarRelationSchema = z.strictObject({
  searchUrl: ui(
    z
      .string()
      .min(1)
      .describe(
        "A relation picker's route: read with `?search=<text>` answering `{ results, total }`, and with `?ids=` for the record already chosen.",
      ),
    { label: "Search route", widget: "url" },
  ),
  keyMapping: ui(
    z
      .strictObject({
        label: z.string().min(1).optional(),
        value: z.string().min(1).optional(),
      })
      .optional()
      .describe(
        "The keys of a result that hold its label and its value. Default to `label` and `value`.",
      ),
    { label: "Result keys", widget: "json" },
  ),
}) satisfies BlockOptionsFor<CalendarRelation>;

const calendarFieldId = () =>
  ui(
    z
      .string()
      .min(1)
      .describe("A built-in field, or a key of the event's data."),
    { label: "Key" },
  );

const calendarFieldLabel = () =>
  ui(
    blockTextSchema()
      .optional()
      .describe(
        "Defaults to the label of the built-in field, else to the key.",
      ),
    { label: "Label", widget: "text" },
  );

const calendarFieldRequired = () =>
  ui(
    z
      .boolean()
      .optional()
      .describe(
        "The form cannot be saved while the field is empty. Defaults to `true` for the built-in title, start and end, else to `false`.",
      ),
    { label: "Required", widget: "switch" },
  );

const calendarFieldPlaceholder = () =>
  ui(
    blockTextSchema()
      .optional()
      .describe(
        "Shown while the field is empty. A `datetime` field draws none.",
      ),
    { label: "Placeholder", widget: "text" },
  );

/** The one kind each built-in field that holds a typed value accepts. */
const BUILT_IN_HELD_KIND: ReadonlyMap<
  string,
  { kind: CalendarValueFieldKind; holds: string }
> = new Map([
  ["start", { kind: "datetime", holds: "a moment" }],
  ["end", { kind: "datetime", holds: "a moment" }],
  ["allDay", { kind: "boolean", holds: "a flag" }],
  ["resourceIds", { kind: "select", holds: "a list of ids" }],
  ["categoryId", { kind: "select", holds: "one id" }],
]);

function calendarValueFieldSchema(
  kinds: CalendarSchemaConstants["valueFieldKinds"],
) {
  return z
    .strictObject({
      id: calendarFieldId(),
      label: calendarFieldLabel(),
      kind: ui(
        z
          .enum(kinds)
          .optional()
          .describe(
            "The input the field is filled in with. Defaults to the kind of the built-in field, else to `text`.",
          ),
        { label: "Kind", widget: "select" },
      ),
      options: ui(
        z
          .array(CalendarFieldOptionSchema)
          .optional()
          .describe("The choices of a `select` field."),
        { label: "Choices", widget: "json" },
      ),
      required: calendarFieldRequired(),
      placeholder: calendarFieldPlaceholder(),
    })
    .superRefine((field, context) => {
      const held = BUILT_IN_HELD_KIND.get(field.id);
      if (
        held === undefined ||
        field.kind === undefined ||
        field.kind === held.kind
      )
        return;
      context.addIssue({
        code: "custom",
        message: `The built-in \`${field.id}\` field holds ${held.holds}: its kind is \`${held.kind}\`, not \`${field.kind}\`. Leave the kind out`,
        path: ["kind"],
      });
    }) satisfies BlockOptionsFor<CalendarValueField>;
}

function calendarRelationFieldSchema(
  builtIn: CalendarSchemaConstants["builtInFields"],
) {
  return z
    .strictObject({
      id: calendarFieldId(),
      label: calendarFieldLabel(),
      kind: ui(z.literal("relation"), { label: "Kind", widget: "select" }),
      relation: ui(
        CalendarRelationSchema.describe(
          "The route the field finds its records with.",
        ),
        { label: "Records", widget: "json" },
      ),
      required: calendarFieldRequired(),
      placeholder: calendarFieldPlaceholder(),
    })
    .refine((field) => !builtIn.some((id) => id === field.id), {
      message:
        "A relation field keeps its record in the data of the event: its key is not a built-in field",
      path: ["id"],
    }) satisfies BlockOptionsFor<CalendarRelationField>;
}

/** A field of the details form: a field that holds a value, or a `relation` field that names where its records are. */
function calendarFieldSchema(constants: CalendarSchemaConstants) {
  return z.union([
    calendarValueFieldSchema(constants.valueFieldKinds),
    calendarRelationFieldSchema(constants.builtInFields),
  ]) satisfies BlockOptionsFor<CalendarField>;
}

/** @internal */
export function calendarEditingSchema(constants: CalendarSchemaConstants) {
  return z.strictObject({
    create: ui(
      z
        .union([z.boolean(), CalendarCreateSchema])
        .optional()
        .describe(
          "How events are created from the calendar. `false` creates none. Defaults to `true` when `source.saveUrl` is set.",
        ),
      { label: "Create events", widget: "json" },
    ),
    fields: ui(
      z
        .array(calendarFieldSchema(constants))
        .optional()
        .describe(
          "The fields of the details form. Defaults to the built-in fields.",
        ),
      { label: "Details fields", widget: "json" },
    ),
    details: ui(
      CalendarDetailsSchema.optional().describe(
        "Where the details of an event open, and whether they open on the form. Defaults to a drawer on the read view.",
      ),
      { label: "Details", widget: "json" },
    ),
  }) satisfies BlockOptionsFor<CalendarEditing>;
}
