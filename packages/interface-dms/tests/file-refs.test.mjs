import assert from "node:assert/strict";
import test from "node:test";
import {
  collectFileRefs,
  remapRecordFileKeys,
} from "../dist/base/helpers/file-refs.js";
import { DefaultDataTypes } from "../dist/base/data-types/default-types.js";

const columns = {
  contract: { type: new DefaultDataTypes.FileType() },
  photos: { type: new DefaultDataTypes.ImageType() },
};
const row = {
  contract: ["", "docs/a.pdf"],
  photos: [{ key: "", alt: "none" }, { key: "img/a.png" }],
};

await test("a cleared file or image names no file, to collect or to copy (fails when an empty key is handed to the storage)", async () => {
  assert.deepEqual(
    collectFileRefs(columns, row).map(({ key }) => key),
    ["docs/a.pdf", "img/a.png"],
  );
  /** @type {string[]} */
  const asked = [];
  const copy = await remapRecordFileKeys(columns, row, async (key) => {
    asked.push(key);
    return `copy/${key}`;
  });
  assert.deepEqual(
    asked.toSorted((a, b) => a.localeCompare(b)),
    ["docs/a.pdf", "img/a.png"],
  );
  assert.deepEqual(copy, {
    contract: ["", "copy/docs/a.pdf"],
    photos: [{ key: "", alt: "none" }, { key: "copy/img/a.png" }],
  });
});
