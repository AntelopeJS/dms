import assert from "node:assert/strict";
import { mock, test } from "node:test";
import type { User } from "@antelopejs/interface-dms/auth/db";
import { IsHTTPResult } from "@antelopejs/interface-api";
import {
  GetModel,
  RegisterSchema,
} from "@antelopejs/interface-database-decorators";
import { User as UserTable } from "@antelopejs/interface-dms/auth/db";
import { CORE_SCHEMA_NAME } from "@antelopejs/interface-dms/constants";
import { fireAndForget } from "@antelopejs/interface-dms/utils/fire-and-forget";
import { type Task, TaskModel } from "../database";
import { CustomRowActionsController } from "./actions-api";

fireAndForget(RegisterSchema(CORE_SCHEMA_NAME), "demo schema");

const HTTP_NOT_FOUND = 404;
const user: User = new UserTable();

/** The controller over the given tasks, and what they hold after its writes. */
function demoOver(rows: Partial<Task>[]) {
  const tasks = new Map(rows.map((row) => [row._id, row]));
  const model = GetModel(TaskModel);
  mock.method(model, "get", async (id: string) => tasks.get(id));
  mock.method(model, "update", async (id: string, patch: Partial<Task>) => {
    const task = tasks.get(id);
    if (task) Object.assign(task, patch);
    return task ? 1 : 0;
  });
  const controller = new CustomRowActionsController();
  controller.model = model;
  return { controller, tasks };
}

/** Resolves when every case has run. */
export const settled = Promise.all([
  test("completing or cancelling a task that is gone answers 404, not a success toast", async () => {
    const { controller } = demoOver([]);
    const isNotFound = (error: Error) =>
      IsHTTPResult(error) && error.getStatus() === HTTP_NOT_FOUND;
    await assert.rejects(controller.complete("gone", user), isNotFound);
    await assert.rejects(controller.cancel("gone", user), isNotFound);
  }),
  test("a completed task is done at 100%, and cancelling it takes the tick back; writing the status alone leaves both stale", async () => {
    const { controller, tasks } = demoOver([
      { _id: "1", status: "pending", done: false, completion_percentage: 0.15 },
    ]);
    await controller.complete("1", user);
    assert.deepEqual(tasks.get("1"), {
      _id: "1",
      status: "completed",
      done: true,
      completion_percentage: 1,
    });
    await controller.cancel("1", user);
    assert.equal(tasks.get("1")?.status, "cancelled");
    assert.equal(tasks.get("1")?.done, false);
  }),
]);
