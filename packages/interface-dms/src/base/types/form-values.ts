export type { DefaultValue } from "../../component-options/form-field";

export type FormFieldValue =
  | string
  | number
  | boolean
  | Date
  | null
  | FormFieldValue[];
