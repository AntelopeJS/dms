import { z } from "zod";
import { type BlockOptionsFor, RegisterBlockType, ui } from "./block-registry";
import { FORM_COMPONENT_NAME } from "./internal/form-block-schema";
import { RESOURCE_FORM_SAMPLE } from "./internal/resource-form-sample";
import { SubmitMessageOptions } from "./form-block-schema";
import type { FormProps } from "./form-types";

/** Which of a resource's forms: creating a row, editing one, or reading one. */
export const RESOURCE_FORM_MODES = ["new", "edit", "view"] as const;
/** One of {@link RESOURCE_FORM_MODES}. */
export type ResourceFormMode = (typeof RESOURCE_FORM_MODES)[number];

/**
 * The row a page reached as `…?id=<row>` is about. A page the builder writes
 * has no route segment of its own to carry an id, so the query string does.
 */
export const QUERY_ROW_ID = "{{query.id}}";

/** The row a page served under a `:id` route segment is about. */
export const ROUTE_PARAM_ROW_ID = "{{params.id}}";

/** What a form over a resource leaves open: everything but its fields and routes. */
export interface ResourceFormOptions extends Omit<
  FormProps,
  "fields" | "fetchUrl" | "fetchUrlMethod" | "submitUrl" | "submitUrlMethod"
> {
  /**
   * Where `edit` and `view` read the id of their row, as a token the form
   * resolves against its page's URL. `ResourceForm` defaults to
   * {@link QUERY_ROW_ID}; a table view's own form pages read
   * {@link ROUTE_PARAM_ROW_ID}.
   */
  rowId?: string;
}

/** The options `ResourceForm` accepts, after its controller argument. */
export interface ResourceFormBlockOptions extends ResourceFormOptions {
  /**
   * It picks the columns shown and the routes: `new` posts to the `new` route
   * and starts from the row `?duplicate=<id>` names, `edit` puts to the `edit`
   * route, and `view` loads the row and submits nothing.
   */
  mode: ResourceFormMode;
}

/**
 * The options `ResourceForm` accepts. Deliberately few: which fields it shows,
 * and where it loads and submits them, come from the resource and the mode —
 * a field is configured on the resource, not on each form that shows it.
 */
export const ResourceFormSchema = z.object({
  mode: ui(
    z
      .enum(RESOURCE_FORM_MODES)
      .describe("Create a row, edit one, or show one read-only."),
    { label: "Mode", order: 1, group: "content" },
  ),
  title: ui(
    z
      .string()
      .optional()
      .describe(
        "Heading of the form. The form shows neither heading nor description without it.",
      ),
    {
      label: "Title",
      order: 2,
      group: "content",
    },
  ),
  description: ui(
    z
      .string()
      .optional()
      .describe("Text under the title. It shows only when there is a title."),
    {
      label: "Description",
      order: 3,
      group: "content",
      widget: "textarea",
    },
  ),
  submitLabel: ui(
    z
      .string()
      .optional()
      .describe(
        'Text of the save button. "Create" by default in `new` mode, "Save changes" in `edit` mode.',
      ),
    {
      label: "Submit button label",
      order: 4,
      group: "content",
    },
  ),
  ...SubmitMessageOptions,
  fieldsOrientation: ui(
    z
      .enum(["horizontal", "vertical"])
      .optional()
      .describe(
        "Puts each label beside its field (`horizontal`, the default) or above it (`vertical`).",
      ),
    {
      label: "Field orientation",
      group: "layout",
      widget: "segmented",
    },
  ),
  redirectOnSuccess: ui(
    z
      .string()
      .optional()
      .describe(
        "The page to open once saved; {{response._id}} stands for the row just saved.",
      ),
    { label: "Then open", group: "behavior" },
  ),
  rowId: ui(
    z
      .string()
      .optional()
      .describe(
        `Where edit and view read the row id from. Defaults to ${QUERY_ROW_ID}.`,
      ),
    { label: "Row id from", group: "advanced", placeholder: QUERY_ROW_ID },
  ),
  submitDefaults: ui(
    z
      .record(z.string(), z.unknown())
      .optional()
      .describe(
        "Values sent with the form even when it has no field for them. The value of a field wins over the one given here.",
      ),
    {
      label: "Payload defaults",
      group: "advanced",
      widget: "json",
    },
  ),
}) satisfies BlockOptionsFor<ResourceFormBlockOptions>;

RegisterBlockType({
  type: "ResourceForm",
  componentName: FORM_COMPONENT_NAME,
  schema: ResourceFormSchema,
  controllerArg: true,
  meta: {
    name: "Table form",
    icon: "i-ph-note-pencil",
    description:
      "Form over a table: creates, edits or shows one of its rows, with the fields the table declares.",
    group: "data",
    level: "organism",
    madeOf: ["Form"],
  },
  sample: RESOURCE_FORM_SAMPLE,
});
