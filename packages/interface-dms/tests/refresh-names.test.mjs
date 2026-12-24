import assert from "node:assert/strict";
import test from "node:test";
import { ComponentBuilder } from "../dist/component.js";

await test("a refresh name is served beside the options, on the block and on a child", async () => {
  const page = new ComponentBuilder("Card")
    .refreshName("card")
    .child(
      "facts",
      new ComponentBuilder("Facts").options({ a: 1 }).refreshName("facts"),
    )
    .child("plain", new ComponentBuilder("Plain"));
  for (const served of [await page.serialize(), page.serializeSync()]) {
    assert.equal(served.refreshName, "card");
    const [facts, plain] = served.children;
    assert.equal(facts.component.refreshName, "facts");
    assert.deepEqual(facts.component.options, { a: 1 });
    assert.equal("refreshName" in plain.component, false);
  }
});
