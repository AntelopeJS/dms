import type { ComponentInfoSerialized } from "../../component";
import { z } from "zod";
import { FormComponents } from "../form-schema";
import { DataType, RegisterDataType } from "./core";
import { DefaultDataCompareTypes } from "./compare-types";

/**
 * The `status` data type: a boolean edited as a checkbox and shown as a coloured
 * pill, online or offline. It filters with `is` (the default) and `is_not`.
 *
 * @docsApi
 */
@RegisterDataType("status")
export class StatusType extends DataType {
  constructor(
    public readonly options: {
      /**
       * Text of the pill for `true` (i18n key or literal). Defaults to
       * `$common.status.online`.
       */
      onlineLabel?: string;
      /**
       * Text of the pill for `false` (i18n key or literal). Defaults to
       * `$common.status.offline`.
       */
      offlineLabel?: string;
      /** One of `TONES`. Defaults to `primary`. */
      onlineColor?: string;
      /** One of `TONES`. Defaults to `neutral`. */
      offlineColor?: string;
    } = {
      onlineLabel: "$common.status.online",
      offlineLabel: "$common.status.offline",
      onlineColor: "primary",
      offlineColor: "neutral",
    },
  ) {
    super(
      [DefaultDataCompareTypes.Is, DefaultDataCompareTypes.IsNot],
      DefaultDataCompareTypes.Is,
      options,
    );
  }

  protected defaultInputComponent() {
    const component: ComponentInfoSerialized = FormComponents.InputCheckbox();
    component.options = this.options;
    return component;
  }

  getValidation() {
    return z.boolean();
  }
}
