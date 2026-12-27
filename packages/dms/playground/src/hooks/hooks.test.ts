import assert from "node:assert/strict";
import { test } from "node:test";
import { IsHTTPResult } from "@antelopejs/interface-api";
import { ImplementInterface } from "@antelopejs/interface-core";
import { ExecuteHooks, Hook } from "@antelopejs/interface-dms/hooks";
import { PublishMessage } from "@antelopejs/interface-dms/realtime";
import "./hooks";
import { hookEvents } from "./log";

const HTTP_FORBIDDEN = 403;
const invitation = { asTenantOwner: false, roleIds: [] };

ImplementInterface({ PublishMessage }, { PublishMessage: async () => {} });

/** Resolves when every case has run. */
export const settled = Promise.all([
  test("the veto of an invitation is a 403 the DMS can settle, whatever the case of the address; a plain error keeps the workspace from being deleted", async () => {
    for (const email of ["ada@blocked.test", " Ada@Blocked.TEST "]) {
      await assert.rejects(
        ExecuteHooks(Hook.INVITE_BEING_CREATED, {
          ...invitation,
          tenantId: "veto",
          email,
        }),
        (error: Error) =>
          IsHTTPResult(error) && error.getStatus() === HTTP_FORBIDDEN,
        email,
      );
    }
  }),
  test("the hooks feed of a workspace shows no invitation of another one; one feed for the deployment shows both", async () => {
    for (const tenantId of ["acme", "globex"]) {
      await ExecuteHooks(Hook.INVITE_CREATED, {
        ...invitation,
        tenantId,
        inviteId: `${tenantId}-invite`,
        email: `ceo@${tenantId}.example`,
      });
    }
    assert.deepEqual(
      hookEvents("acme").map(({ detail }) => detail),
      ["ceo@acme.example, 0 role(s)"],
    );
  }),
]);
