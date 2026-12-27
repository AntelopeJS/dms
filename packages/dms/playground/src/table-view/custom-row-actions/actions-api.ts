import {
  Context,
  Controller,
  Get,
  HTTPResult,
  JSONBody,
  Parameter,
  Post,
  type QueryValue,
  type RequestContext,
} from "@antelopejs/interface-api";
import { Model } from "@antelopejs/interface-database-decorators";
import type { User } from "@antelopejs/interface-dms/auth/db";
import type { ConfirmDialogSerialized } from "@antelopejs/interface-dms/base/table-view";
import { AuthUserWithPermission } from "@antelopejs/interface-dms/guards";
import { queryText } from "../../query-text";
import { TaskModel } from "../database";
import { tableAction } from "../table-action";
import { PageTableViewCustomRowActions } from "./page";

const HTTP_NOT_FOUND = 404;
const HTTP_BAD_REQUEST = 400;
const JSON_TYPE = "application/json";
const SHARE_BASE_URL = "https://share.example.com/tasks";
const PRIORITIES = ["low", "medium", "high"] as const;
/** What a completed task holds, as the seeded ones do. */
const COMPLETED = {
  status: "completed",
  done: true,
  completion_percentage: 1,
} as const;

const readTasks = tableAction(PageTableViewCustomRowActions.table, "list");
const editTasks = tableAction(PageTableViewCustomRowActions.table, "edit");
const deleteTasks = tableAction(PageTableViewCustomRowActions.table, "delete");

interface PriorityBody {
  priority?: string;
}

interface TaskShare {
  url: string;
}

function refuse(status: number, message: string): HTTPResult {
  return new HTTPResult(status, JSON.stringify({ message }), JSON_TYPE);
}

/**
 * The routes the actions and buttons of the "Custom Row Actions" demo call:
 * each one really changes the row, so the table shows what the action did,
 * and each one asks for the permission of the table's action it stands for.
 */
export class CustomRowActionsController extends Controller(
  "/api/tasks/custom-row-actions",
) {
  @Model(TaskModel)
  declare model: TaskModel;

  private async findTask(id: string) {
    const task = await this.model.get(id);
    if (!task) throw refuse(HTTP_NOT_FOUND, "Task not found");
    return task;
  }

  /** The "Complete all pending" button: every pending task, at once. */
  @Post("complete-all")
  async completeAll(
    @AuthUserWithPermission(editTasks) _user: User,
  ): Promise<{ count: number }> {
    const pending = await this.model.getBy("status", "pending");
    await Promise.all(
      pending.map((task) => this.model.update(task._id, COMPLETED)),
    );
    return { count: pending.length };
  }

  @Post("complete")
  async complete(
    @Parameter("id", "query") id: QueryValue,
    @AuthUserWithPermission(editTasks) _user: User,
  ) {
    const task = await this.findTask(queryText(id) ?? "");
    await this.model.update(task._id, COMPLETED);
    return { ok: true };
  }

  @Post("cancel")
  async cancel(
    @Parameter("id", "query") id: QueryValue,
    @AuthUserWithPermission(editTasks) _user: User,
  ) {
    const task = await this.findTask(queryText(id) ?? "");
    await this.model.update(task._id, { status: "cancelled", done: false });
    return { ok: true };
  }

  /** Answers a link the "Copy share link" action copies (`copy: "url"`). */
  @Post("share")
  share(
    @Parameter("id", "query") id: QueryValue,
    @AuthUserWithPermission(readTasks) _user: User,
  ): TaskShare {
    return {
      url: `${SHARE_BASE_URL}/${encodeURIComponent(queryText(id) ?? "")}`,
    };
  }

  /** The file the "Download JSON" action saves. */
  @Get("export")
  async exportTask(
    @Parameter("id", "query") id: QueryValue,
    @AuthUserWithPermission(readTasks) _user: User,
  ) {
    return this.findTask(queryText(id) ?? "");
  }

  /** The bulk "Set priority" drawer: the selected ids and the picked value. */
  @Post("set-priority")
  async setPriority(
    @Context() ctx: RequestContext,
    @JSONBody() body: PriorityBody,
    @AuthUserWithPermission(editTasks) _user: User,
  ): Promise<{ count: number }> {
    const candidate = body?.priority ?? "";
    const priority = PRIORITIES.find((value) => value === candidate);
    if (!priority) {
      throw refuse(HTTP_BAD_REQUEST, "Unknown priority");
    }
    const ids = ctx.url.searchParams.getAll("ids");
    const found = await Promise.all(ids.map((id) => this.model.get(id)));
    const tasks = found.flatMap((task) => task ?? []);
    await Promise.all(
      tasks.map((task) => this.model.update(task._id, { priority })),
    );
    return { count: tasks.length };
  }

  /**
   * The delete confirmation, worded by the server for the row
   * (`delete.confirm.from`): a completed task cannot go.
   */
  @Get("removal-confirm")
  async removalConfirm(
    @Parameter("id", "query") id: QueryValue,
    @AuthUserWithPermission(deleteTasks) _user: User,
  ): Promise<ConfirmDialogSerialized> {
    const task = await this.findTask(queryText(id) ?? "");
    if (task.status === "completed") {
      return {
        title: "This task cannot be deleted",
        description:
          "A completed task stays for the record: archive it instead.",
        icon: "i-ph-lock",
        blocked: true,
      };
    }
    return {
      title: "Delete {name}?",
      description: `It is ${task.status.replace("_", " ")}; its assignees lose it.`,
      icon: "i-ph-trash",
      color: "error",
      confirmLabel: "Delete",
    };
  }
}
