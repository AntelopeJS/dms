import type { Component, ComponentInfoSerialized } from "../component";
import { serializeFormField } from "./internal/form-field";
import type { ActionTarget } from "./action-target";
import type { ButtonColor } from "./button";
import type { FormField, FormFieldSerialized } from "./form-field";

/** One dependent a confirmed action affects, listed in its dialog. */
export interface ConfirmDialogImpact {
  /** Drawn before the label; an icon name (`i-ph-file`). */
  icon: string;
  /** `$`-prefixed: an i18n key, receiving the dialog's `params`. */
  label: string;
  /**
   * How many are affected, drawn at the end of the line. A string is a text,
   * interpolated like the label. Without it the line shows no count.
   */
  count?: number | string;
}

/**
 * A file a dialog's secondary action downloads, the dialog staying open. The
 * URL is fetched with the user's session, like an `api` target: a path is
 * read from the DMS API, an absolute URL as it is.
 */
export interface ConfirmDialogDownloadTarget {
  type: "download";
  /**
   * Takes the page URL tokens (`{{params.X}}`, `{{query.X}}`), then the
   * dialog's parameters and the row's fields (`{{row.field}}`).
   */
  url: string;
  /**
   * Name the file is saved under, with the same tokens as `url`, written as
   * they are. Defaults to the name the response's
   * `Content-Disposition` gives, else the URL's last path segment.
   */
  filename?: string;
}

/**
 * Where a dialog's secondary action leads: a link (`external`, as on an
 * action), or a file to download.
 */
export type ConfirmDialogSecondaryTarget =
  | Extract<ActionTarget, { type: "external" }>
  | ConfirmDialogDownloadTarget;

/**
 * A button drawn next to cancel and confirm that neither answers the
 * dialog: it runs its target and leaves the dialog open ("Download a backup"
 * before removing).
 */
export interface ConfirmDialogSecondaryAction {
  /** Text of the button, interpolated like the dialog's other texts. */
  label: string;
  /** Drawn before the label; the button has no icon without it. */
  icon?: string;
  /**
   * Its URL is filled in with the dialog's `params` and, on a row action,
   * the row's fields (`{name}`).
   */
  target: ConfirmDialogSecondaryTarget;
}

/**
 * The dialog an action asks in before it runs, the same for every action:
 * built-in (delete, archive, edit…) and custom, whatever its target. Texts
 * are i18n keys (with `$`) or literals, both interpolated with `params` —
 * and, on a row action, with the row's fields ("Remove {name}?").
 *
 * @docsApi
 */
export interface ConfirmDialog {
  title: string;
  /**
   * Text under the title. Without it, deleting, archiving or restoring keeps
   * the text of the built-in dialog.
   */
  description?: string;
  /**
   * Values the texts are interpolated with, besides the row's fields: a key
   * here wins over the row's. Deleting, archiving and restoring also give the
   * texts `count`, how many rows they run on. A numeric `count` pluralizes the
   * i18n keys.
   */
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- Published interpolation payloads accept application-defined values; no fixed message schema exists here.
  params?: Record<string, unknown>;
  /** Header icon. Defaults to one chosen by `color`. */
  icon?: string;
  /**
   * Color of the confirm button and the header icon well. Defaults to
   * `primary`, or to the color of the built-in dialog when a row is deleted,
   * archived or restored.
   */
  color?: ButtonColor;
  /**
   * Text of the confirm button. Defaults to "Confirm", or to the text of the
   * built-in dialog when a row is deleted, archived or restored.
   */
  confirmLabel?: string;
  /** Text of the cancel button. Defaults to "Cancel". */
  cancelLabel?: string;
  /** What the action takes with it, listed above the buttons. */
  impact?: ConfirmDialogImpact[];
  /**
   * A button next to cancel and confirm, leaving the dialog open: a link,
   * or a file to download first.
   */
  secondaryAction?: ConfirmDialogSecondaryAction;
  /**
   * The action cannot run (the last owner, a locked row): the dialog only
   * explains why, with a close button.
   */
  blocked?: boolean;
  /**
   * Text the user must type to confirm (type-to-confirm). A `$`-prefixed i18n
   * key is translated, and `{field}` reads the row like the other texts
   * (`"{name}"`: the row's name).
   */
  confirmText?: string;
  /**
   * Compares the typed text with `confirmText` ignoring case (`acme` matches
   * `ACME`): for a name the user reads but would not care to retype exactly.
   */
  confirmTextCaseInsensitive?: boolean;
  /**
   * Fields the user fills in before confirming. Their values are sent with
   * the action's request — merged into an `api` target's `body`, the input
   * winning — and a field error the server answers shows under its field.
   * In a dialog a {@link ConfirmDialogFrom} route answers, a field drawn by
   * any input but a built-in one that reads no URL makes the dialog fail.
   */
  fields?: FormField[];
  /**
   * Escape hatch: a frontend component drawn in the dialog's body, resolved
   * by name from the global registry. The dashboard leaves it out of a dialog
   * a {@link ConfirmDialogFrom} route answers.
   */
  component?: Component;
}

/**
 * A confirmation the server words for the row an action targets: a URL
 * answering a {@link ConfirmDialogSerialized}. On a row action, built-in or
 * custom, `{{row.id}}` is filled in with the row's id (read through the
 * table's `rowIdKey`) and `{{row.<field>}}` with any of the row's fields;
 * a bulk custom action appends its selection to the query instead.
 * The page URL's `{{params.X}}` / `{{query.X}}` are filled first, as in an
 * action's target URL.
 */
export interface ConfirmDialogFrom {
  /** The URL, read with GET. The action does not run when it fails. */
  from: string;
}

/** The confirmation of an action: a fixed dialog, or one the server words. */
export type ActionConfirm = ConfirmDialog | ConfirmDialogFrom;

/** A confirmation dialog as it reaches the client. */
export interface ConfirmDialogSerialized extends Omit<
  ConfirmDialog,
  "fields" | "component"
> {
  fields?: FormFieldSerialized[];
  component?: ComponentInfoSerialized;
}

/** The confirmation of an action as it reaches the client. */
export type ActionConfirmSerialized =
  | ConfirmDialogSerialized
  | ConfirmDialogFrom;

/**
 * A confirmation dialog as the client reads it: its fields and component
 * serialized. A route answering a `confirm: { from }` request returns this.
 */
export function serializeConfirmDialog(
  dialog: ConfirmDialog,
): ConfirmDialogSerialized {
  const { fields, component, ...texts } = dialog;
  const serialized: ConfirmDialogSerialized = texts;
  if (fields) serialized.fields = fields.map(serializeFormField);
  if (component) serialized.component = component.serializeSync();
  return serialized;
}
