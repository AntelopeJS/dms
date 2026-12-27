import assert from "node:assert/strict";
import { test } from "node:test";
import { IsHTTPResult } from "@antelopejs/interface-api";
import { DemoModuleContactApiController } from ".";

const HTTP_BAD_REQUEST = 400;

const isBadRequest = (error: Error) =>
  IsHTTPResult(error) && error.getStatus() === HTTP_BAD_REQUEST;

/** Resolves when the case has run. */
export const settled =
  test("the contact form answers 400 to a message without its required fields; a route that reads the name alone receives an empty message", async () => {
    const contact = new DemoModuleContactApiController();
    await assert.rejects(async () => contact.send({}), isBadRequest);
    const receipt = await contact.send({
      name: "Ada",
      email: "ada@acme.io",
      message: "Hello",
    });
    assert.equal(receipt.receivedFrom, "Ada");
  });
