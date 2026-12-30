import assert from "node:assert/strict";
import test from "node:test";
import { CollectInviteExtensionPayloads } from "../dist/invite-extensions/internal/delivery.js";
import { CollectInviteExtensionEdits } from "../dist/invite-extensions/internal/edit.js";
import { registerBilling } from "./helpers/invite-extensions.mjs";
import { assertRefusal } from "./helpers/refusal.mjs";

const HUGE_DEPTH = 10_000;
const BOUND = 64;

/**
 * @param {number} depth
 * @returns {unknown[]}
 */
function nestedArrays(depth) {
  /** @type {unknown[]} */
  let nested = [];
  for (let level = 1; level < depth; level += 1) nested = [nested];
  return nested;
}

const registerPassThrough = () =>
  registerBilling({
    parse: (input) => input,
    safeParse: (data) => ({ success: true, data }),
  });

/** @param {() => unknown} run */
const assertTooDeep = (run) =>
  assertRefusal(run, "$dms.refusals.body.too_deep", { maxDepth: BOUND });

const flows = [
  {
    flow: "payloads",
    collect: CollectInviteExtensionPayloads,
    empty: { billing: {} },
  },
  {
    flow: "edits",
    collect: CollectInviteExtensionEdits,
    empty: {},
  },
];

for (const { flow, collect, empty } of flows) {
  await test(`${flow}: an unrelated field ${HUGE_DEPTH} arrays deep in a valid JSON body answers 400, not a RangeError`, () => {
    registerPassThrough();
    /** @type {unknown} */
    const body = JSON.parse(
      `{"billing__note":"x","unrelated":${"[".repeat(HUGE_DEPTH)}${"]".repeat(HUGE_DEPTH)}}`,
    );

    assertTooDeep(() => collect(body));
  });

  await test(`${flow}: a registered extension's field ${HUGE_DEPTH} arrays deep answers 400`, () => {
    registerPassThrough();

    assertTooDeep(() => collect({ billing__note: nestedArrays(HUGE_DEPTH) }));
  });

  await test(`${flow}: a cyclic body answers 400`, () => {
    registerPassThrough();
    /** @type {unknown[]} */
    const cycle = [];
    cycle.push(cycle);

    assertTooDeep(() => collect({ billing__note: "x", unrelated: cycle }));
  });

  await test(`${flow}: ${BOUND} levels, the body counted, pass and ${BOUND + 1} answer 400`, () => {
    registerPassThrough();
    const allowed = nestedArrays(BOUND - 1);

    assert.deepEqual(collect({ billing__note: allowed }), {
      billing: { note: allowed },
    });
    assertTooDeep(() => collect({ billing__note: nestedArrays(BOUND) }));
  });

  await test(`${flow}: a body holding a value that is not JSON is read as having no fields`, () => {
    registerPassThrough();

    assert.deepEqual(collect({ billing__note: new Date() }), empty);
    assert.deepEqual(
      collect({ billing__note: "x", unrelated: new Date() }),
      empty,
    );
  });
}
