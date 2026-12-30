import type {
  ColumnDisplay,
  DataTypeValue,
} from "@antelopejs/interface-dms-builder";

/**
 * The DataType a mapped display writes on a mockup column. A mockup has no rows to read badge
 * items or a currency from, so both are written as values. A price always states its unit, minor when the display leaves it out.
 */
export function displayValuesDataType(display: ColumnDisplay): DataTypeValue {
  if (display.kind === "price") {
    const unit = display.unit ?? "minor";
    return {
      $dataType: "price",
      config: display.currency
        ? { currency: display.currency, unit }
        : { unit },
    };
  }
  return {
    $dataType: "select",
    config: {
      items: display.items.map((item) => ({
        label: item.label,
        value: item.value,
        textColor: item.tone,
      })),
    },
  };
}
