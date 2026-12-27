import assert from "node:assert/strict";
import { test } from "node:test";
import { IsHTTPResult } from "@antelopejs/interface-api";
import { ImplementInterface } from "@antelopejs/interface-core";
import { ExecuteHooks, Hook } from "@antelopejs/interface-dms/hooks";
import { PublishMessage } from "@antelopejs/interface-dms/realtime";
import "./hooks";

const HTTP_FORBIDDEN = 403;
const invitation = { asTenantOwner: false, roleIds: [] };

ImplementInterface({ PublishMessage }, { PublishMessage: async () => {} });

/** Resolves when the case has run. */
export const settled =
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
  });
