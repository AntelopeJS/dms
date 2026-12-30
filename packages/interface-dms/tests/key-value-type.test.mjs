import assert from "node:assert/strict";
import test from "node:test";
import { KeyValueType } from "../dist/base/data-types/field-types.js";
import { NumberType } from "../dist/base/data-types/default/numbers.js";

await test("KeyValueType defaults to text validation and input component when no valueType is given", () => {
  const type = new KeyValueType();
  const validation = type.getValidation();

  assert.equal(validation.safeParse({ env: "prod", note: null }).success, true);
  assert.equal(validation.safeParse({ env: 42 }).success, false);
  assert.equal(validation.safeParse({ "": "non-empty" }).success, false);
  assert.equal(validation.safeParse([["a", "b"]]).success, false);

  const component = type.inputComponent();
  assert.equal(component.componentName, "dms-key-value");
  assert.equal(
    component.options?.value?.component?.componentName,
    "dms-input-text",
  );
});

await test("KeyValueType uses an explicit valueType and toggleable wrapper when configured", () => {
  const type = new KeyValueType({
    toggleable: true,
    valueType: new NumberType(),
  });
  const validation = type.getValidation();

  assert.equal(
    validation.safeParse({ retries: { value: 3, enabled: true } }).success,
    true,
  );
  assert.equal(validation.safeParse({ retries: 3 }).success, false);
  assert.equal(type.inputComponent().options?.value?.type, "number");
});
