import assert from "node:assert/strict";
import test from "node:test";
import { z } from "zod";
import {
  DataType,
  RegisterDataType,
  serializeType,
} from "../dist/component-options/data-type.js";
import { DefaultDataCompareTypes } from "../dist/base/data-types/compare-types.js";
import { StringType } from "../dist/base/data-types/default/numbers.js";
import { FormComponents } from "../dist/base/form-schema.js";

await test("serializeType emits compareModes, defaultCompareMode and noInput filter components", () => {
  const serialized = serializeType(new StringType());
  assert.ok(serialized);
  assert.equal(serialized.id, "string");
  assert.deepEqual(serialized.compareModes, [
    "is",
    "is_not",
    "contains",
    "not_contains",
    "is_empty",
    "is_not_empty",
  ]);
  assert.equal(serialized.defaultCompareMode, "contains");
  assert.equal(serialized.filterComponents.is_empty, "noInput");
  assert.equal(serialized.filterComponents.is_not_empty, "noInput");
  const defaultFilter = serialized.filterComponents.default;
  assert.ok(defaultFilter && defaultFilter !== "noInput");
  assert.equal(defaultFilter.componentName, "dms-input-text");
  assert.equal(serialized.inputComponent.componentName, "dms-input-text");
});

await test("serializeType skips unregistered compare modes and returns undefined for unregistered types", () => {
  class UnregisteredMode {
    filter() {
      return true;
    }
  }

  class MixedType extends DataType {
    constructor() {
      super(
        [
          DefaultDataCompareTypes.Is,
          UnregisteredMode,
          DefaultDataCompareTypes.IsEmpty,
        ],
        DefaultDataCompareTypes.Is,
      );
    }
    defaultInputComponent() {
      return FormComponents.InputText();
    }
    getValidation() {
      return z.string();
    }
  }
  RegisterDataType("test_mixed_serialize")(MixedType);

  const serialized = serializeType(new MixedType());
  assert.ok(serialized);
  assert.deepEqual(serialized.compareModes, ["is", "is_empty"]);
  assert.equal(serialized.filterComponents.is_empty, "noInput");
  assert.equal(serialized.defaultCompareMode, "is");

  class UnregisteredType extends DataType {
    constructor() {
      super([]);
    }
    defaultInputComponent() {
      return FormComponents.InputText();
    }
    getValidation() {
      return z.string();
    }
  }
  assert.equal(serializeType(new UnregisteredType()), undefined);
  assert.equal(serializeType(undefined), undefined);
});
