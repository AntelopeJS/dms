import type { FieldData } from "@antelopejs/interface-data-api/metadata";
import type { FormMode } from "./form-mode";

/** Which routes of a data controller answer with the field. */
export interface ListableConfig {
  /** The rows of the table view. */
  list?: boolean;
  /** The rows a relation picker lists. */
  select?: boolean;
  /** The rows of an exported file. */
  export?: boolean;
}

/**
 * Field metadata from DataAPIMeta: its access (`mode`, `modeOverrides`) is the
 * data API's own, read with `GetEffectiveMode`.
 */
export interface FieldMetadata extends Pick<
  FieldData,
  "mode" | "modeOverrides"
> {
  /** Forms in which the field is required; a `view` form requires nothing. */
  mandatory?: Set<FormMode>;
  listable?: ListableConfig;
  sortable?: boolean;
}
