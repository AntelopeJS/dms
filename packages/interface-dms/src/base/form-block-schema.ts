import type { ComponentInfoSerialized } from "../component";
import { z } from "zod";
import {
  type BlockOptionsFor,
  opaqueOption,
  RegisterBlockType,
  requiredOpaqueOption,
  ui,
} from "./block-registry";
import type { DataType } from "./data-types/core";
import {
  FORM_KINDS,
  FORM_SAVE_MODES,
  FORM_SECTION_NAVS,
  type FieldGroup,
  type FormField,
  type FormProps,
  type FormSection,
} from "./form-types";
import type { DefaultValue } from "./types";
import { HttpMethod } from "./types/http";
import { FORM_COMPONENT_NAME } from "./internal/form-block-schema";
import { FORM_SAMPLE } from "./internal/form-sample";

const FIELD_ORIENTATIONS = ["horizontal", "vertical"] as const;

const FormFieldSchema = ui(
  z.object({
    id: ui(z.string().describe("Field key in the submitted payload."), {
      label: "Key",
      derivedFrom: "label",
    }),
    label: ui(
      z
        .string()
        .optional()
        .describe(
          "Name of the field, shown next to it. The list of unsaved changes shows the key without it.",
        ),
      { label: "Label" },
    ),
    description: ui(
      z
        .string()
        .optional()
        .describe(
          "Text under the label. A form nobody can edit does not show it.",
        ),
      {
        label: "Help text",
        widget: "textarea",
      },
    ),
    hint: ui(
      z
        .string()
        .optional()
        .describe(
          "Grey line under the control. It does not show while the field cannot be edited.",
        ),
      {
        label: "Hint under the control",
        widget: "textarea",
      },
    ),
    type: ui(
      requiredOpaqueOption<DataType>().describe("The field's data type."),
      {
        label: "Type",
        widget: "dataType",
      },
    ),
    inputComponent: ui(
      opaqueOption<ComponentInfoSerialized>()
        .optional()
        .describe("The input shown in place of the one the data type picks."),
      {
        hidden: true,
      },
    ),
    disabled: ui(
      z
        .boolean()
        .optional()
        .describe("Shows the value without letting anyone change it."),
      {
        label: "Disabled",
        widget: "switch",
      },
    ),
    readonly: ui(
      opaqueOption<FormField["readonly"]>()
        .optional()
        .describe(
          "Shows the value, not an input. An object adds a pill (`badge`) or a link to where the value is changed (`link`).",
        ),
      {
        label: "Read-only",
        widget: "json",
        advanced: true,
      },
    ),
    showEmptyOnCreate: ui(
      z
        .boolean()
        .optional()
        .describe(
          "Keeps an empty read-only field on a form that creates a record. Without it, the form leaves that field out.",
        ),
      {
        label: "Shown empty on create",
        widget: "switch",
        advanced: true,
      },
    ),
    required: ui(
      z
        .boolean()
        .optional()
        .describe(
          "The form cannot be sent while the field is empty. A checkbox must be ticked.",
        ),
      {
        label: "Required",
        widget: "switch",
      },
    ),
    defaultValue: ui(
      opaqueOption<DefaultValue>()
        .optional()
        .describe("The value the field starts with on a new record."),
      {
        label: "Default value",
        widget: "json",
        typedBy: "type",
      },
    ),
    offersDefault: ui(
      z
        .boolean()
        .optional()
        .describe(
          "Shows the default value while the field holds another one, with a button to put it back.",
        ),
      {
        label: "Offer the default",
        widget: "switch",
        advanced: true,
      },
    ),
    localized: ui(
      z
        .boolean()
        .optional()
        .describe("Holds one value per language instead of a single value."),
      {
        label: "Translatable",
        widget: "switch",
      },
    ),
  }) satisfies BlockOptionsFor<FormField>,
  { label: "Field" },
);

const FieldGroupSchema = ui(
  z.object({
    id: ui(z.string().describe("Key the group is known by."), {
      label: "Key",
      derivedFrom: "label",
    }),
    label: ui(
      z.string().optional().describe("Title the fields of the group share."),
      { label: "Title" },
    ),
    description: ui(
      z
        .string()
        .optional()
        .describe(
          "Text under the group's title. A form nobody can edit does not show it.",
        ),
      {
        label: "Help text",
        widget: "textarea",
      },
    ),
    fields: ui(
      z
        .array(FormFieldSchema)
        .describe(
          "The fields of the group. Their own help text does not show.",
        ),
      { label: "Fields" },
    ),
    orientation: ui(
      z
        .enum(FIELD_ORIENTATIONS)
        .optional()
        .describe(
          "Lays the fields side by side (`horizontal`, the default) or one above the other (`vertical`).",
        ),
      {
        label: "Field orientation",
        widget: "segmented",
      },
    ),
    order: ui(
      z
        .number()
        .optional()
        .describe(
          "Groups with an order trade places, lowest first. Fields and groups without one stay where they are.",
        ),
      { label: "Order" },
    ),
  }) satisfies BlockOptionsFor<FieldGroup>,
  { label: "Group" },
);

const FormEntriesSchema = z.array(z.union([FieldGroupSchema, FormFieldSchema]));

const FormSectionSchema = ui(
  z.object({
    id: ui(z.string().describe("Anchor of the section."), {
      label: "Key",
      derivedFrom: "label",
    }),
    label: ui(
      z
        .string()
        .describe(
          "Title of the section's card and of its entry in the navigation.",
        ),
      { label: "Title" },
    ),
    description: ui(
      z.string().optional().describe("Line under the section's title."),
      {
        label: "Help text",
        widget: "textarea",
      },
    ),
    icon: ui(
      z
        .string()
        .optional()
        .describe("Icon of the section in the side navigation."),
      { label: "Icon", widget: "icon" },
    ),
    navGroup: ui(
      z
        .string()
        .optional()
        .describe("Heading the section sits under in the navigation."),
      { label: "Navigation group" },
    ),
    fields: ui(FormEntriesSchema, { label: "Fields" }),
  }) satisfies BlockOptionsFor<FormSection>,
  { label: "Section" },
);

const SUBMIT_MESSAGES = "Custom submit messages";

/**
 * The two messages a form shows once it is submitted.
 *
 * Left out, the form says its own, in the reader's language — or, on a failure,
 * whatever the server answered. They sit behind one switch, and what they
 * suggest is those same words in English, for an author to start from. A reason
 * the server gives wins over `errorMessage` too, which shows only when it is an
 * i18n key.
 */
export const SubmitMessageOptions = {
  successMessage: ui(
    z
      .string()
      .optional()
      .describe(
        "Message shown once the form is saved. A standard message without it.",
      ),
    {
      label: "Success message",
      group: "content",
      placeholder: "Data has been successfully saved",
      optIn: SUBMIT_MESSAGES,
    },
  ),
  errorMessage: ui(
    z
      .string()
      .optional()
      .describe(
        "Translation key of the message shown when saving fails and the server gives no reason. Plain text does not show.",
      ),
    {
      label: "Error message",
      group: "content",
      placeholder: "An unknown error occurred",
      optIn: SUBMIT_MESSAGES,
    },
  ),
};

/** The options `Form` accepts, without loading its runtime or models. */
export const FormSchema = z.object({
  title: ui(
    z
      .string()
      .optional()
      .describe(
        "Heading of the form. The form shows neither heading nor description without it.",
      ),
    { label: "Title", group: "content" },
  ),
  description: ui(
    z
      .string()
      .optional()
      .describe("Text under the title. It shows only when there is a title."),
    {
      label: "Description",
      group: "content",
      widget: "textarea",
    },
  ),
  fields: ui(
    FormEntriesSchema.optional().describe(
      "The fields and field groups the form renders.",
    ),
    { label: "Fields", group: "content" },
  ),
  sections: ui(
    z
      .array(FormSectionSchema)
      .optional()
      .describe("The form's fields split into titled cards."),
    { label: "Sections", group: "content" },
  ),
  sectionNav: ui(
    z
      .enum(FORM_SECTION_NAVS)
      .optional()
      .describe(
        "How a sectioned form lists its sections: beside them, as chips above them, or not at all.",
      ),
    {
      label: "Section navigation",
      group: "layout",
      widget: "segmented",
      valueLabels: { side: "Side", jump: "Chips", none: "None" },
    },
  ),
  fetchUrl: ui(
    z.string().optional().describe("Endpoint the initial values come from."),
    {
      label: "Load from",
      group: "data",
      widget: "url",
      advanced: true,
    },
  ),
  fetchUrlMethod: ui(
    z
      .nativeEnum(HttpMethod)
      .optional()
      .describe("HTTP method that loads the initial values, `GET` by default."),
    {
      label: "Load method",
      group: "data",
      widget: "select",
      advanced: true,
    },
  ),
  submitUrl: ui(
    z
      .string()
      .optional()
      .describe(
        "Endpoint the form sends its values to. The form has no save button without it.",
      ),
    {
      label: "Submit to",
      group: "data",
      widget: "url",
      advanced: true,
    },
  ),
  submitUrlMethod: ui(
    z
      .nativeEnum(HttpMethod)
      .optional()
      .describe(
        "HTTP method that sends the values, `PUT` by default. A form that loaded a record sends only what changed, except with `POST`.",
      ),
    {
      label: "Submit method",
      group: "data",
      widget: "select",
      advanced: true,
    },
  ),
  ...SubmitMessageOptions,
  submitLabel: ui(
    z
      .string()
      .optional()
      .describe(
        'Text of the save button. "Create" by default on a create form, "Save changes" on the others.',
      ),
    {
      label: "Submit button label",
      group: "content",
    },
  ),
  saveMode: ui(
    z
      .enum(FORM_SAVE_MODES)
      .optional()
      .describe(
        "How the form offers to save: a sticky bar while there are changes, footer buttons, none, or each change on its own.",
      ),
    {
      label: "Save buttons",
      group: "appearance",
      widget: "select",
      valueLabels: {
        bar: "Save bar",
        footer: "Footer buttons",
        none: "None",
        instant: "Instant",
      },
    },
  ),
  kind: ui(
    z
      .enum(FORM_KINDS)
      .optional()
      .describe(
        "A record keeps its values once saved; a create form makes a new record; an action (send, invite, run) empties after a submit.",
      ),
    {
      label: "Form kind",
      group: "behavior",
      widget: "segmented",
      valueLabels: { record: "Record", create: "Create", action: "Action" },
    },
  ),
  backTo: ui(
    z.string().optional().describe("Where Cancel leads a record form."),
    {
      label: "Cancel leads to",
      group: "behavior",
      widget: "url",
      advanced: true,
    },
  ),
  labelKey: ui(
    z
      .string()
      .optional()
      .describe("Field of the loaded record that ends the page's breadcrumb."),
    { label: "Record label field", group: "data", advanced: true },
  ),
  fieldsOrientation: ui(
    z
      .enum(FIELD_ORIENTATIONS)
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
    z.string().optional().describe("The page to open once the form is sent."),
    {
      label: "Redirect on success",
      group: "behavior",
    },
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
  slotId: ui(
    z.string().optional().describe("Lets another module contribute fields."),
    {
      label: "Slot id",
      group: "advanced",
    },
  ),
}) satisfies BlockOptionsFor<FormProps>;

RegisterBlockType({
  type: "Form",
  componentName: FORM_COMPONENT_NAME,
  schema: FormSchema,
  meta: {
    name: "Form",
    icon: "i-ph-note-pencil",
    description: "Field-by-field form that loads and submits its own values.",
    group: "data",
    level: "organism",
    madeOf: ["card", "input", "button"],
  },
  sample: FORM_SAMPLE,
});
