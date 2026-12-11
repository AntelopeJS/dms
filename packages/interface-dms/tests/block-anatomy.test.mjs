import assert from "node:assert/strict";
import test from "node:test";
import { COMPONENT_LEVELS, DESIGN_ATOMS } from "../dist/component-anatomy.js";
import { ListBlockTypes } from "../dist/base/block-types.js";

const EXPECTED_BLOCK_TYPES = 42;
const levels = COMPONENT_LEVELS.map(String);
const atoms = DESIGN_ATOMS.map(String);

/** @param {string | undefined} level */
const rank = (level) => levels.indexOf(String(level));

await test("every core block type declares a level and the parts it is built from, none above it", () => {
  const descriptors = ListBlockTypes();
  const byType = new Map(descriptors.map((entry) => [entry.type, entry]));
  const failures = [];
  for (const { type, meta } of descriptors) {
    if (!levels.includes(String(meta.level))) {
      failures.push(`${type}: meta.level is ${JSON.stringify(meta.level)}`);
      continue;
    }
    if (!Array.isArray(meta.madeOf)) {
      failures.push(`${type}: meta.madeOf is ${JSON.stringify(meta.madeOf)}`);
      continue;
    }
    if (meta.level === "atom" && meta.madeOf.length > 0) {
      failures.push(`${type}: an atom is made of ${meta.madeOf.join(", ")}`);
    }
    /** @type {readonly string[]} */
    const parts = meta.madeOf;
    for (const part of parts) {
      const block = byType.get(part);
      if (part === type) {
        failures.push(`${type}: madeOf names itself`);
      } else if (block === undefined && !atoms.includes(part)) {
        failures.push(
          `${type}: "${part}" is neither a design atom nor a block type`,
        );
      } else if (block && rank(block.meta.level) > rank(meta.level)) {
        failures.push(
          `${type} (${meta.level}) is made of ${part} (${block.meta.level}), a higher level`,
        );
      }
    }
  }
  assert.equal(descriptors.length, EXPECTED_BLOCK_TYPES);
  assert.deepEqual(failures, []);
});

await test("every core block type declares a sample, null when it draws nothing on its own", () => {
  const undeclared = ListBlockTypes()
    .filter((entry) => entry.sample === undefined)
    .map((entry) => `${entry.type}: sample is undefined`);
  assert.deepEqual(undeclared, []);
});
