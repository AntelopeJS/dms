import { HTTPResult, IsHTTPResult } from "@antelopejs/interface-api";
import { assert, expect } from "chai";

/**
 * The `HTTPResult` that `call` rejects with. Fails when the call resolves, and
 * rethrows any other rejection so its message reaches the test report.
 */
export async function httpRejectionOf(
  call: Promise<unknown>,
): Promise<HTTPResult> {
  try {
    await call;
  } catch (error: unknown) {
    if (IsHTTPResult(error)) return error;
    throw error;
  }
  throw new Error("expected the call to be rejected with an HTTPResult");
}

/** Asserts that `run` synchronously throws an `HTTPResult` with `status` and `body`. */
export function expectHttpRefusal(
  run: () => void,
  status: number,
  body: string,
): void {
  try {
    run();
  } catch (error: unknown) {
    assert.instanceOf(error, HTTPResult);
    expect(error.getStatus()).to.equal(status);
    expect(error.getBody()).to.equal(body);
    return;
  }
  expect.fail(`expected a ${status} refusal with "${body}"`);
}
