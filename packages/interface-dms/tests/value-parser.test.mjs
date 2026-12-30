import assert from "node:assert/strict";
import test from "node:test";
import { parseValue } from "../dist/utils/internal/value-parser.js";

await test("a JSON object, array or quoted string parses to the value it holds", () => {
  assert.deepEqual(parseValue('{"key":"value","n":[1,{"a":null}]}'), {
    key: "value",
    n: [1, { a: null }],
  });
  assert.deepEqual(parseValue("[1,2,3]"), [1, 2, 3]);
  assert.equal(parseValue('"quoted"'), "quoted");
});
