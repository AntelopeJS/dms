import { nextTick, reactive } from "vue";
import type { resolveApiErrorMessage } from "./resolveApiError";
import { isString } from "../utils/type-check";
import {
  fieldErrorMessage,
  resolveFieldErrors,
  type FieldErrorCode,
} from "../build/composables/field-errors";

export * from "../build/composables/field-errors";

/** Id of the element holding a field's inline error. */
export function fieldErrorId(controlId: string): string {
  return `${controlId}-error`;
}

/** Accessibility attributes of a control, from its inline error. */
export interface FieldErrorAria {
  "aria-invalid": true | undefined;
  "aria-describedby": string | undefined;
}

/**
 * The control of a field, focused when an error lands on it: its element id,
 * or a getter for a control whose id the caller cannot set (an input inside
 * a `UFormField`, which owns the id).
 */
export type FieldControl = string | (() => HTMLElement | null | undefined);

export interface UseFieldErrorsOptions<F extends string> {
  /** Each field of the form with its control (focused on error). */
  fields: Readonly<Record<F, FieldControl>>;
  /** API error codes that belong to a field; see {@link resolveFieldErrors}. */
  codes?: Readonly<Record<string, FieldErrorCode<NoInfer<F>>>>;
}

export interface HandleApiErrorOptions {
  /** i18n key of the toast title when the error belongs to no field. */
  toastTitle: string;
  /**
   * i18n key of the toast description; the API's message (translated) by
   * default.
   */
  toastDescription?: string;
}

/**
 * The dashboard's error rule: an error that belongs to one field (a value
 * refused by validation, a wrong current password, an address already used,
 * a name already taken…) shows under that field only; anything else (network
 * failure, permission denied, rate limit, server error) is a toast.
 *
 * This module tells the two apart from what `$authFetch` / `$fetch` threw.
 *
 * Inline errors of a form, following the dashboard's error rule: a
 * field-tied error shows under its field (red text, the control marked
 * `aria-invalid` and described by it, focused on a failed submit), anything
 * else is a toast.
 *
 * Bind `errors[field]` to the message element (id `errorId(field)`) and
 * `aria(field)` onto the control; call `clear(field)` when its value changes.
 *
 * `applyApiError` resolves `true` only when the whole error went under
 * fields; on `false` the rest is the caller's to show, even when part of it
 * went under a field. `handleApiError` adds that toast and resolves the same.
 */
export function useFieldErrors<F extends string>(
  options: UseFieldErrorsOptions<F>,
) {
  const errorPresenter = useApiErrorPresenter();
  const fieldIds = Object.keys(options.fields).filter((key): key is F =>
    Object.hasOwn(options.fields, key),
  );
  const knownFields = new Set<string>(fieldIds);
  const isField = (name: string): name is F => knownFields.has(name);
  const errors: Partial<Record<F, string>> = reactive({});

  function controlId(field: F): string {
    const control = options.fields[field];
    return isString(control) ? control : `field-${field}`;
  }

  function errorId(field: F): string {
    return fieldErrorId(controlId(field));
  }

  function aria(field: F): FieldErrorAria {
    const hasError = !!errors[field];
    return {
      "aria-invalid": hasError || undefined,
      "aria-describedby": hasError ? errorId(field) : undefined,
    };
  }

  function clear(field?: F): void {
    for (const key of field ? [field] : fieldIds)
      Reflect.deleteProperty(errors, key);
  }

  async function focus(field: F): Promise<void> {
    await nextTick();
    if (typeof document === "undefined") return;
    const control = options.fields[field];
    const element = isString(control)
      ? document.getElementById(control)
      : control();
    element?.focus();
  }

  async function setError(field: F, translatedMessage: string): Promise<void> {
    errors[field] = translatedMessage;
    await focus(field);
  }

  async function applyApiError(
    error: Parameters<typeof resolveApiErrorMessage>[0],
  ): Promise<boolean> {
    const { fields, hasUnmatched } = resolveFieldErrors(error, {
      fields: fieldIds,
      codes: options.codes,
    });
    const [first] = fields;
    if (!first) return false;
    clear();
    for (const entry of fields) {
      if (!isField(entry.field)) continue;
      errors[entry.field] = fieldErrorMessage(
        entry,
        errorPresenter.resolveError,
      );
    }
    if (isField(first.field)) await focus(first.field);
    return !hasUnmatched;
  }

  function toastError(
    error: Parameters<typeof resolveApiErrorMessage>[0],
    toastOptions: HandleApiErrorOptions,
  ) {
    errorPresenter.presentError(error, {
      fallbackKey: toastOptions.toastDescription ?? toastOptions.toastTitle,
    });
  }

  async function handleApiError(
    error: Parameters<typeof resolveApiErrorMessage>[0],
    toastOptions: HandleApiErrorOptions,
  ): Promise<boolean> {
    if (await applyApiError(error)) return true;
    toastError(error, toastOptions);
    return false;
  }

  return {
    errors,
    errorId,
    aria,
    clear,
    focus,
    setError,
    applyApiError,
    handleApiError,
    toastError,
  };
}
