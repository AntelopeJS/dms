import assert from "node:assert/strict";
import { test } from "node:test";
import { FormFieldTypesAPIController } from "./field-types-api";

/** Resolves when the case has run. */
export const settled =
  test("the Field types form never answers its write-only token nor its password; keeping them serves them to every reader", async () => {
    const form = new FormFieldTypesAPIController();
    const secrets = { deployToken: "demo-token", adminPassword: "demo-pass" };
    const answers = [await form.save({ ...secrets, region: "us" }), form.get()];
    for (const answer of answers) {
      assert.equal(answer.region, "us");
      const text = JSON.stringify(answer);
      assert.ok(!text.includes(secrets.deployToken));
      assert.ok(!text.includes(secrets.adminPassword));
    }
  });
