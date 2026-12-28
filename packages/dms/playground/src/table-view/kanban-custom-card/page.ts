import {
  Controller,
  HTTPResult,
  Parameter,
  Post,
  type QueryValue,
} from "@antelopejs/interface-api";
import {
  DataController,
  RegisterDataController,
} from "@antelopejs/interface-data-api";
import { Model } from "@antelopejs/interface-database-decorators";
import type { User } from "@antelopejs/interface-dms/auth/db";
import { AuthUserWithPermission } from "@antelopejs/interface-dms/guards";
import { PageController, RegisterPage } from "@antelopejs/interface-dms/page";
import { CustomComponent } from "@antelopejs/interface-dms/base/custom";
import { DefaultLayout } from "@antelopejs/interface-dms/base/layouts";
import { TableView } from "@antelopejs/interface-dms/base/table-view";
import { tableViewCategory } from "../category";
import { taskDataAPI } from "../data-api";
import { Task, TaskModel } from "../database";
import { demoFormPages } from "../form-texts";
import { demoGuide } from "../guide";
import { tableAction } from "../table-action";
import { queryText } from "../../query-text";

const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;
const JSON_TYPE = "application/json";

@RegisterDataController()
class kanbanCardTaskDataAPI extends DataController(
  Task,
  {},
  Controller("/api/tasks/kanban-custom-card", taskDataAPI),
) {}

@RegisterPage()
export class PageTableViewKanbanCustomCard extends PageController(
  "table-view-kanban-custom-card",
  {
    displayName: "Kanban & cards (no grid)",
    icon: "i-ph-cards",
    category: tableViewCategory,
    order: 100,
    description:
      'A board and a card grid drawing each task with a custom card, and no table (displays without { id: "table" }). Switch displays, then press "Start" on a pending card.',
  },
  DefaultLayout({ fullWidth: true }),
) {
  static guide = demoGuide([
    {
      label: "Display switcher",
      text: 'displays lists the built-in "cards" display without { id: "table" }: the switcher offers the card grid and the kanban board only.',
    },
    {
      label: "Custom card",
      text: "card.component (KanbanTaskCard) draws both displays' cards from the same props: row, actions, selected, select(), open().",
    },
    {
      label: "Start",
      text: 'A custom row action with id "start" and a rule (pending only): the card finds it in actions.customFor(row) and runs it with actions.custom(action, row).',
    },
  ]);

  static table = TableView(kanbanCardTaskDataAPI, {
    caption: "Tasks - Kanban & cards",
    labelKey: "name",
    formContainer: { type: "page", pages: demoFormPages("task") },
    rowActions: {
      add: true,
      copyLink: true,
      delete: { isVisible: true },
      details: true,
      duplicate: true,
      edit: { isVisible: true },
      hasSelection: true,
      custom: [
        {
          id: "start",
          label: "Start",
          icon: "i-ph-play",
          permission: "edit",
          rule: { field: "status", equals: "pending" },
          target: {
            type: "api",
            url: "/api/tasks/kanban-custom-card/start?id={{row._id}}",
            method: "POST",
            successMessage: "Task started",
          },
        },
      ],
    },
    kanban: { groupByField: "status" },
    card: { component: CustomComponent("KanbanTaskCard") },
    displays: [{ id: "cards" }],
    defaultDisplay: "kanban",
  });
}

const editTasks = tableAction(PageTableViewKanbanCustomCard.table, "edit");

/** The cards' "Start" button: a custom row action the card places itself. */
export class KanbanCardActionsController extends Controller(
  "/api/tasks/kanban-custom-card",
) {
  @Model(TaskModel)
  declare model: TaskModel;

  @Post("start")
  async start(
    @Parameter("id", "query") id: QueryValue,
    @AuthUserWithPermission(editTasks) _user: User,
  ) {
    const task = await this.model.get(queryText(id) ?? "");
    if (!task) {
      throw new HTTPResult(
        HTTP_NOT_FOUND,
        JSON.stringify({ message: "Task not found" }),
        JSON_TYPE,
      );
    }
    if (task.status !== "pending") {
      throw new HTTPResult(
        HTTP_CONFLICT,
        JSON.stringify({ text: "Only a pending task can start." }),
        JSON_TYPE,
      );
    }
    await this.model.update(task._id, { status: "in_progress" });
    return { ok: true };
  }
}
