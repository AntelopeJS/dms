import { ComponentBuilder } from "../component";
import type { z } from "zod";
import type {
  FormField,
  FormFieldSerialized,
} from "../component-options/form-field";
import type { BaseComponentProps, EnumOption, HttpMethod } from "./types";
/** The events a form sends, for a watch (`.watch()`, `.watchOn()`) to run on. */
export namespace FormEvents {
  /** Sent before the request, as `{ data }`: the body about to be sent. */
  export const SUBMIT = "DmsComponent.Form.Submit";
  /**
   * The server accepted the values: `{ data, response, submitUrl }`, with the
   * body sent, the JSON answered and the resolved URL. Sent before the success
   * toast and `redirectOnSuccess`.
   */
  export const SUBMIT_SUCCESS = "DmsComponent.Form.SubmitSuccess";
  /**
   * The request failed: `{ data, error }`, `error` being the body of the
   * server's answer, or the error message when it has none.
   */
  export const SUBMIT_ERROR = "DmsComponent.Form.SubmitError";
  /**
   * A field's value, as `{ fieldId, value, initial }`: once for each field
   * that holds a value as the form opens (a default, the loaded record), then on
   * each change. A watch keyed on `fieldId` alone therefore runs at load.
   * `initial` is `true` while the field still holds the value it started
   * from and never held another.
   */
  export const FIELD_CHANGE = "DmsComponent.Form.FieldChange";
  /**
   * The user put the starting values back: Discard, Reset, or Cancel on a form
   * holding changes. The payload is empty.
   */
  export const RESET = "DmsComponent.Form.Reset";
}

/**
 * The functions of a form a watch may run. `WatchFunctionParamMap` types the
 * `params` of each.
 */
export namespace FormFunctions {
  /**
   * Makes a field read-only. `setDisabled: false` lifts only what a watch set:
   * a field declared `disabled` or `readonly` stays so.
   */
  export const SET_FIELD_DISABLED = "DmsComponent.Form.SetFieldDisabled";
  /**
   * Hides a field, which is then not required. `setHidden: false` lifts only
   * what a watch set: a field its `visibleWhen` hides stays hidden.
   */
  export const SET_FIELD_HIDDEN = "DmsComponent.Form.SetFieldHidden";
  /**
   * Makes a field required. `setRequired: false` lifts only what a watch set:
   * a field declared `required` stays so.
   */
  export const SET_FIELD_REQUIRED = "DmsComponent.Form.SetFieldRequired";
  /**
   * Writes a field's value: `value`, or the entry of `valueMap` named by
   * the value of the field that changed. Never on the values the form
   * starts from (see {@link SetFieldValueParams}). The written field counts as
   * changed and sends its own `FIELD_CHANGE`, so two watches that write each
   * other's field loop.
   */
  export const SET_FIELD_VALUE = "DmsComponent.Form.SetFieldValue";
}

/**
 * What {@link FormFunctions.SET_FIELD_VALUE} writes, and where. Set `value`
 * for a fixed value, or `valueMap` to pick one by the value of the field
 * the event names (`{ won: 100, lost: 0 }` on a stage change); a value the
 * map has no entry for writes nothing.
 *
 * It runs on a change only: a `FIELD_CHANGE` the form sends for a value it
 * started from (a default, the loaded record) writes nothing, so a record
 * keeps its stored values as it opens and a field nobody edited is never
 * sent as changed.
 */
export interface SetFieldValueParams {
  /** Id of the field to write. */
  targetField: string;
  /** Ignored when `valueMap` is set. */
  value?: unknown;
  /**
   * The value to write, by the text, number or boolean the changed field now
   * holds. A changed field holding anything else (a list, nothing) writes
   * nothing.
   */
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- Published field mappings can assign arbitrary application field values; narrowing would change watch payloads.
  valueMap?: Record<string, unknown>;
}

export type {
  FieldCondition,
  FormField,
  FormFieldBadge,
  FormFieldLink,
  FormFieldReadonly,
  FormFieldSerialized,
} from "../component-options/form-field";

/**
 * Fields drawn under one label, as an entry of a form's `fields`. It changes
 * the layout only: each field keeps its own `id` as its key in the payload. A
 * group whose fields are all hidden is not drawn.
 */
export interface FieldGroup {
  /** Names the group within the form; it is no key of the payload. */
  id: string;
  /** Drawn beside the fields or above them: see `FormProps.fieldsOrientation`. */
  label?: string;
  /**
   * Help text under the label. Not shown when nothing in the form can be
   * changed.
   */
  description?: string;
  /** Their own `description` is not shown inside a group. */
  fields: FormField[];
  /** Side by side (`horizontal`, the default) or one above the other. */
  orientation?: "horizontal" | "vertical";
  /**
   * The groups giving an order trade the places they are declared at, lowest
   * first; fields and groups without one keep their place.
   */
  order?: number;
}

/** A {@link FieldGroup} as the frontend receives it. */
export interface FieldGroupSerialized extends Omit<FieldGroup, "fields"> {
  fields: FormFieldSerialized[];
}

/** An entry of a form's `fields`; {@link isFieldGroup} tells which. */
export type FormFieldOrGroup = FormField | FieldGroup;
/** An entry as the frontend receives it; {@link isFieldGroupSerialized} tells which. */
export type FormFieldOrGroupSerialized =
  | FormFieldSerialized
  | FieldGroupSerialized;

/** Whether an entry holds a list of fields, which only a group does. */
export function isFieldGroup(item: FormFieldOrGroup): item is FieldGroup {
  return "fields" in item && Array.isArray(item.fields);
}

/** {@link isFieldGroup} for the entries of a serialized form. */
export function isFieldGroupSerialized(
  item: FormFieldOrGroupSerialized,
): item is FieldGroupSerialized {
  return "fields" in item && Array.isArray(item.fields);
}

/** How a form offers to save: see `FormProps.saveMode`. */
export const FORM_SAVE_MODES = ["bar", "footer", "none", "instant"] as const;

/** One of {@link FORM_SAVE_MODES}. */
export type FormSaveMode = (typeof FORM_SAVE_MODES)[number];

/** How a sectioned form lists its sections: see `FormProps.sectionNav`. */
export const FORM_SECTION_NAVS = ["side", "jump", "none"] as const;

/** One of {@link FORM_SECTION_NAVS}. */
export type FormSectionNav = (typeof FORM_SECTION_NAVS)[number];

/**
 * A titled part of a form: one card of fields, reached from the form's
 * section navigation. Every section saves with the rest of the form.
 */
export interface FormSection {
  /** Anchor of the section, unique within the form. */
  id: string;
  /** Title of the section's card and of its entry in the navigation. */
  label: string;
  /** Line under the title of the section's card. */
  description?: string;
  /** Icon of the section's entry in the side navigation. */
  icon?: string;
  /**
   * Heading the section's entry sits under in the navigation (an i18n key
   * with `$`, or a literal): consecutive sections giving the same one share
   * it, so a long form reads as "Billing" and "Legal" parts. The side list
   * titles each run; the row of chips leads each run with its label.
   */
  navGroup?: string;
  fields: FormFieldOrGroup[];
}

/** A section as the client reads it: the entries of the form it holds. */
export interface FormSectionSerialized extends Omit<FormSection, "fields"> {
  /** Ids of the entries of the form's `fields` the section holds, in order. */
  fieldIds: string[];
}

/** What a form edits: see `FormProps.kind`. */
export const FORM_KINDS = ["record", "create", "action"] as const;

/** One of {@link FORM_KINDS}. */
export type FormKind = (typeof FORM_KINDS)[number];

/** The options `Form` takes. */
export interface FormProps extends BaseComponentProps {
  /**
   * Heading of the form (i18n key with `$`, or a literal). Without it the form
   * draws no heading, `description` included. It also names the block in the
   * editors, "Form" without it.
   */
  title?: string;
  /** Text under `title`, which it needs to show (i18n key or literal). */
  description?: string;
  /**
   * The form's fields and groups. Beside `sections`, they come first, outside
   * any section.
   */
  fields?: FormFieldOrGroup[];
  /**
   * The form's fields split into titled cards, on one page and saved together:
   * a navigation leads to each (see `sectionNav`), and marks the sections
   * holding unsaved changes or invalid values.
   */
  sections?: FormSection[];
  /**
   * How a sectioned form lists its sections. `side`: a list beside the
   * sections that follows the scroll (a row of chips on a narrow screen);
   * `jump`: a row of chips above them; `none`: no navigation. Defaults to
   * `side` from three sections, `none` below.
   */
  sectionNav?: FormSectionNav;
  /**
   * Route the form loads its starting values from. Takes the page URL tokens
   * (`{{params.X}}`, `{{query.X}}`); nothing is requested while one has no
   * value.
   */
  fetchUrl?: string;
  /** Defaults to `GET`. */
  fetchUrlMethod?: EnumOption<HttpMethod>;
  /**
   * Route the form sends its values to. Without it the form offers no save
   * button. Takes the page URL tokens (`{{params.X}}`, `{{query.X}}`); while
   * one has no value, a submit sends nothing and shows an error.
   */
  submitUrl?: string;
  /**
   * Defaults to `PUT`. A form that loads a record (`fetchUrl`) sends only the
   * fields that changed, unless the method is `POST`.
   */
  submitUrlMethod?: EnumOption<HttpMethod>;
  /**
   * Text of the toast shown once the server accepted the values (i18n key with
   * `$`, or a literal). Defaults to "Data has been successfully saved"; a
   * `warning` in the server's answer replaces it.
   */
  successMessage?: string;
  /**
   * i18n key (its `$` optional) of the toast shown when a submit fails and the
   * server gave no message of its own, which wins. Defaults to "An unknown
   * error occurred". A literal is not shown: a generic message takes its place.
   * Errors the server reports on a field show under that field instead.
   */
  errorMessage?: string;
  /**
   * Label of the submit button (i18n key or literal). Defaults to "Create" on
   * a `create` form and to the generic "Save changes" label elsewhere.
   */
  submitLabel?: string;
  /**
   * How the form offers to save. `bar` (the default): a sticky bar that shows
   * while there are unsaved changes, names them and offers Discard and Save.
   * `footer`: the buttons in the form's footer. `none`: no buttons, the form
   * is read or saved by something else. `instant`: no buttons, each change
   * saves on its own — the changed field alone, sent to `submitUrl` (which
   * must accept a partial body), a pick at once and a text once typing
   * pauses; a refused save is put back, with a retry. An `action` form saves
   * with the bar instead. In a drawer or a modal, `bar` and `footer` both use
   * the container's footer.
   */
  saveMode?: FormSaveMode;
  /**
   * What the form edits. `record` (the default): a record, a settings page,
   * a table view's edit form; it keeps its values once saved, and offers
   * Cancel when it has somewhere to go back to (`backTo`, the drawer or
   * modal it sits in, or the page of the app the user came from): changes or
   * not, Cancel drops them and leaves, in one click. `create`: a form that
   * makes a new record (a table view's add form and the duplicate it opens,
   * a relation's add form); its submit reads "Create" and shows from the
   * start, and its fields list no changes, since all it holds is new.
   * Declared, never guessed from the method: a settings page posting the
   * record it read stays a `record`. `action`: a form that does something
   * each time it is sent — send a message, invite someone, run a job; its `submitLabel`
   * shows from the start, so its defaults can be sent as they are, with
   * Reset once a value changes (in a drawer or a modal, Cancel before that),
   * and it empties after a successful submit: each field goes back to its
   * `defaultValue`, or to what `fetchUrl` loaded.
   */
  kind?: FormKind;
  /**
   * Where Cancel leads a `record` form placed on a page opened directly (a
   * link from outside the app, a bookmark); reached from another page of the
   * app, Cancel goes back to it. Without either, the form offers no Cancel.
   * Table views set it on their form pages, to the list.
   * Takes the page URL tokens (`{{params.X}}`, `{{query.X}}`).
   */
  backTo?: string;
  /**
   * Where each field's label sits: beside its control (`horizontal`, the
   * default) or above it (`vertical`).
   */
  fieldsOrientation?: "horizontal" | "vertical";
  /**
   * Path to navigate to after a successful submit. Supports the same token
   * substitution as `submitUrl` (`{{params.X}}`, `{{query.X}}`) plus
   * `{{response.X}}` which resolves against the JSON response body of the
   * submit request — useful for redirecting to the detail page of a freshly
   * created entity (e.g. `/items/{{response.id}}/edit`).
   */
  redirectOnSuccess?: string;
  /**
   * Default values merged into the submit payload (sent even when the field is
   * absent from the form). String values support the same token substitution
   * as `submitUrl` (`{{params.X}}`, `{{query.X}}`), resolved against the form's
   * route at submit time; entries whose tokens cannot be resolved are dropped.
   * An entry named after a field of the form also fills that field as the form
   * opens, and the value the field then holds is the one sent. Used to inherit
   * context (e.g. a parent id from `queryParamFilters`) into a page-rendered
   * "new" form.
   */
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- Published defaults are application-owned form fields and are validated by the submitting route.
  submitDefaults?: Record<string, unknown>;
  /**
   * Opens the form to a contributor: whoever owns the slot rewrites these
   * options — typically by merging in its own fields — as the page layout is
   * served, so a module extending the form long after it was declared is still
   * picked up. See `interfaces/dms/component-slots`.
   */
  slotId?: string;
  /**
   * Field of the loaded row that names it. On a page, the breadcrumb ends
   * with its value ("… › Tasks › Write the docs") once the form has loaded.
   * Table views set it on their edit and details pages from their own
   * `labelKey`.
   */
  labelKey?: string;
  /**
   * The form is about the record its `fetchUrl` loads, and has nothing to
   * show without it: while a route value that URL names is missing (a page
   * reached without its `?id=`), it says no entry is selected instead of
   * showing its fields with their defaults. `ResourceForm` sets it in `edit`
   * and `view`.
   */
  requiresRecord?: boolean;
}

/** The options of a form as the frontend receives them. */
export interface FormPropsSerialized extends Omit<
  FormProps,
  "fields" | "sections"
> {
  /** Every entry of the form: its own, then each section's. */
  fields: FormFieldOrGroupSerialized[];
  /** Absent when the form declares none. */
  sections?: FormSectionSerialized[];
  /**
   * JSON Schema of the submitted values, which `Form` builds from the data
   * types of the fields and the browser validates against.
   */
  schema?: z.core.JSONSchema.BaseSchema;
}

/** What `Form` returns; `formSchema` accepts it as it stands. */
export type FormBuilder = ComponentBuilder<FormPropsSerialized> & {
  /** The entries as declared, unserialized: its own, then each section's. */
  readonly fields: FormFieldOrGroup[];
};
