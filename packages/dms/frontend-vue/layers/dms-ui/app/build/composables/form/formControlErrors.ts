import type { InjectionKey, Ref } from "vue";

/** Where a form collects the errors its controls report, by field id. */
export interface FormControlErrors {
  report: (fieldId: string, message: string | undefined) => void;
}

export const FORM_CONTROL_ERRORS_KEY: InjectionKey<FormControlErrors> = Symbol(
  "dms-form-control-errors",
);

/**
 * The name a control's errors go under where no form field of its own wraps
 * it: a cell of a repeater.
 */
export const FORM_CONTROL_NAME_KEY: InjectionKey<Readonly<Ref<string>>> =
  Symbol("dms-form-control-name");
