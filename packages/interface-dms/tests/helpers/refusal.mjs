import assert from "node:assert/strict";
import { IsHTTPResult } from "@antelopejs/interface-api";

const BAD_REQUEST = 400;

/**
 * @param {() => unknown} attempt
 * @param {string} message
 * @param {unknown} [params]
 */
export function assertRefusal(attempt, message, params) {
  let error;
  try {
    attempt();
  } catch (thrown) {
    error = thrown;
  }
  assert.ok(
    IsHTTPResult(error),
    `expected an HTTPResult, got ${String(error)}`,
  );
  assert.equal(error.getStatus(), BAD_REQUEST);
  assert.deepEqual(JSON.parse(String(error.getBody())), {
    message,
    ...(params !== undefined && { params }),
  });
}
