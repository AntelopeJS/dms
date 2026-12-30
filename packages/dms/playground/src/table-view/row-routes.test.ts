import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { IsHTTPResult } from "@antelopejs/interface-api";
import {
  GetModel,
  RegisterSchema,
} from "@antelopejs/interface-database-decorators";
import { User } from "@antelopejs/interface-dms/auth/db";
import { CORE_SCHEMA_NAME } from "@antelopejs/interface-dms/constants";
import { TableView } from "@antelopejs/interface-dms/base/table-view";
import { fireAndForget } from "@antelopejs/interface-dms/utils/fire-and-forget";
import { cellAccountDataAPI } from "./cell-displays/data-api";
import { CellAccount, CellAccountModel } from "./cell-displays/database";
import { taskDataAPI } from "./data-api";
import { type Task, TaskModel } from "./database";
import { defaultTasks } from "./defaultValues";
import { KanbanCardActionsController } from "./kanban-custom-card/page";
import { jobRunDataAPI } from "./views/data-api";
import { JobRun, JobRunModel } from "./views/database";

fireAndForget(RegisterSchema(CORE_SCHEMA_NAME), "demo schema");

const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;
const user = new User();

const answers = (status: number) => (error: Error) =>
  IsHTTPResult(error) && error.getStatus() === status;

/** The Start route over one task of this status. */
function startOver(status: Task["status"]) {
  const task: Partial<Task> = { _id: "1", status };
  const model = GetModel(TaskModel);
  mock.method(model, "get", async () => task);
  mock.method(model, "update", async (_id: string, patch: Partial<Task>) => {
    Object.assign(task, patch);
    return 1;
  });
  const controller = new KanbanCardActionsController();
  controller.model = model;
  return { task, start: () => controller.start("1", user) };
}

/** Resolves when every case has run. */
export const settled = Promise.all([
  test("Start takes a pending task only; fails on a route that reopens a completed or cancelled one", async () => {
    const pending = startOver("pending");
    await pending.start();
    assert.equal(pending.task.status, "in_progress");
    for (const status of ["completed", "cancelled"] as const) {
      const { task, start } = startOver(status);
      await assert.rejects(start(), answers(HTTP_CONFLICT));
      assert.equal(task.status, status);
    }
  }),
  test("assigning answers 404 for a row that is gone only; fails on a route that answers success for no row, or 404 for a row its caller already owns, whose write changes nothing", async () => {
    let isThere = false;
    const runs = GetModel(JobRunModel);
    mock.method(runs, "get", async () => (isThere ? new JobRun() : undefined));
    mock.method(runs, "update", async () => 0);
    const accounts = GetModel(CellAccountModel);
    mock.method(accounts, "get", async () =>
      isThere ? new CellAccount() : undefined,
    );
    mock.method(accounts, "update", async () => 0);
    const controllers = [
      Object.assign(new jobRunDataAPI(), { model: runs }),
      Object.assign(new cellAccountDataAPI(), { model: accounts }),
    ];
    for (const controller of controllers)
      await assert.rejects(
        controller.assignToMe("gone", user),
        answers(HTTP_NOT_FOUND),
      );
    isThere = true;
    for (const controller of controllers)
      assert.deepEqual(await controller.assignToMe("1", user), { ok: true });
  }),
  test("no seeded task was updated in the future; fails when the days since its creation are counted from 90", () => {
    const now = Date.now();
    assert.deepEqual(
      defaultTasks.filter(({ updatedAt }) => updatedAt && +updatedAt > now),
      [],
    );
  }),
  test("seeded tasks build localized TaskModel rows and taskDataAPI never lists or exposes owner in table columns", () => {
    assert.ok(defaultTasks.length > 0);
    for (const raw of defaultTasks) {
      const row = TaskModel.fromPlainData(raw);
      row.localize("en");
      assert.ok(row.name.length > 0);
      assert.match(row.email, /@/);
    }
    const serialized = JSON.stringify(TableView(taskDataAPI).serializeSync());
    assert.doesNotMatch(serialized, /"listable":true[^}]*"owner"/);
    assert.match(
      JSON.stringify(TableView(jobRunDataAPI).serializeSync()),
      /"readonlyBehavior":"hidden"/,
    );
  }),
]);
