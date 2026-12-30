import { DataType } from "../../dist/component-options/data-type.js";

export class PlainDataType extends DataType {
  defaultInputComponent() {
    throw new Error("not reached");
  }
  getValidation() {
    throw new Error("not reached");
  }
}
