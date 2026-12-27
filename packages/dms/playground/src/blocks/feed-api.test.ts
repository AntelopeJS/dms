import assert from "node:assert/strict";
import { test } from "node:test";
import { IsHTTPResult } from "@antelopejs/interface-api";
import { BlocksFeedApiController } from "./feed-api";

const HTTP_BAD_REQUEST = 400;
const NAME_LIMIT = 60;

const isBadRequest = (error: Error) =>
  IsHTTPResult(error) && error.getStatus() === HTTP_BAD_REQUEST;

/** Resolves when the case has run. */
export const settled =
  test("the workspace route refuses a name its form refuses; a route that takes any text saves an empty one", async () => {
    const feed = new BlocksFeedApiController();
    const before = feed.getWorkspace();
    for (const name of ["", "x".repeat(NAME_LIMIT + 1)]) {
      await assert.rejects(
        async () => feed.updateWorkspace({ name }),
        isBadRequest,
      );
    }
    assert.deepEqual(feed.getWorkspace(), before);
    const saved = await feed.updateWorkspace({ name: "x".repeat(NAME_LIMIT) });
    assert.equal(saved.name.length, NAME_LIMIT);
  });
