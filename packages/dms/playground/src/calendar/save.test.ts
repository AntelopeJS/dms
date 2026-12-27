import assert from "node:assert/strict";
import { test } from "node:test";
import { IsHTTPResult } from "@antelopejs/interface-api";
import { actionId, missing } from "./save";

/** Resolves when every case has run. */
export const settled = Promise.all([
  test("a 404 holds its sentence in text; fails on a sentence in message, which the DMS reads as a translation key and does not show", () => {
    const answer = missing("No room is free in the next two weeks.");
    assert.equal(answer.getStatus(), 404);
    assert.deepEqual(JSON.parse(String(answer.getBody())), {
      text: "No room is free in the next two weeks.",
    });
  }),
  test("an action without an id is refused with its sentence in text; fails on a sentence in message", () => {
    assert.throws(
      () => actionId(new URLSearchParams()),
      (error) =>
        IsHTTPResult(error) &&
        error.getStatus() === 400 &&
        String(error.getBody()).startsWith('{"text":'),
    );
  }),
]);
