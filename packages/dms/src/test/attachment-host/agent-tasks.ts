import {
  Context,
  Controller,
  Get,
  HTTPResult,
  JSONBody,
  Post,
  type RequestContext,
} from "@antelopejs/interface-api";
import {
  DataController,
  RegisterDataController,
} from "@antelopejs/interface-data-api";
import {
  Access,
  AccessMode,
  Listable,
  ModelReference,
} from "@antelopejs/interface-data-api/metadata";
import {
  BasicDataModel,
  Field,
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";
import { DefaultDataTypes } from "@antelopejs/interface-dms/base/data-types/default-types";
import {
  ArchiveField,
  Column,
  TableView,
  TableViewRoutes,
} from "@antelopejs/interface-dms/base/table-view";
import { TENANT_SCHEMA_NAME } from "@antelopejs/interface-dms/constants";
import {
  RegisterPage,
  RootPageController,
} from "@antelopejs/interface-dms/page";
import { TenantScopedModel } from "@antelopejs/interface-dms/tenant-scoped-model";
import { z } from "zod";

export const AGENT_TASKS_PAGE = "agent-test-tasks";
export const AGENT_TASKS_ROUTE = "/api/agent-test/tasks";
export const AGENT_FLAGS_ROUTE = "/api/agent-test/flags";
/** The reason the flag route refuses, so a test can make an execute fail. */
export const FAILING_REASON = "fail";
const TABLE = "agent_test_tasks";
const HTTP_UNPROCESSABLE = 422;

@RegisterTable(TABLE, TENANT_SCHEMA_NAME)
export class AgentTask extends Table {
  @Field("string") declare _id: string;
  @Field("string") declare label: string;
  @Field("boolean") declare isArchived?: boolean;
}

export class AgentTaskModel extends BasicDataModel(AgentTask, TABLE) {}

/** A tenant's tasks, archived rather than deleted. */
@RegisterDataController()
export class AgentTasksDataAPI extends DataController(
  AgentTask,
  TableViewRoutes.All,
  Controller(AGENT_TASKS_ROUTE),
) {
  @ModelReference()
  @TenantScopedModel(AgentTaskModel)
  declare model: AgentTaskModel;

  @Listable()
  @Access(AccessMode.ReadOnly)
  declare _id: string;

  @Listable()
  @Column({ name: "Label", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadWrite)
  declare label: string;

  @ArchiveField()
  @Access(AccessMode.ReadOnly)
  declare isArchived: boolean;
}

const FlagBodySchema = z.object({
  reason: z.string(),
  note: z.string().optional(),
});

/** One call a custom row action's route received. */
export interface FlagCall {
  path: string;
  ids: string[];
  body: z.infer<typeof FlagBodySchema>;
}

const flagCalls: FlagCall[] = [];

/** The routes the tasks' custom row actions call; `calls` answers what they received. */
export class AgentFlagsController extends Controller(AGENT_FLAGS_ROUTE) {
  @Post("/flag")
  flag(@Context() ctx: RequestContext, @JSONBody() body: unknown) {
    return this.record(ctx, body);
  }

  @Post("/mark")
  mark(@Context() ctx: RequestContext, @JSONBody() body: unknown) {
    return this.record(ctx, body);
  }

  @Get("/blocked-confirm")
  blockedConfirm() {
    return {
      title: "Locked",
      description: "This task cannot be flagged.",
      blocked: true,
    };
  }

  @Get("/note-confirm")
  noteConfirm() {
    return {
      title: "Note task",
      fields: [{ id: "reason", label: "Why", required: true, type: "string" }],
    };
  }

  @Get("/calls")
  calls() {
    return { calls: flagCalls };
  }

  private record(ctx: RequestContext, body: unknown) {
    const parsed = FlagBodySchema.parse(body);
    flagCalls.push({
      path: ctx.url.pathname,
      ids: ctx.url.searchParams
        .getAll("ids")
        .concat(ctx.url.searchParams.getAll("id")),
      body: parsed,
    });
    if (parsed.reason === FAILING_REASON) {
      return new HTTPResult(HTTP_UNPROCESSABLE, { error: "refused" });
    }
    return { ok: true };
  }
}

const SUCCESS = "Done";

/**
 * A table whose custom row actions cover what an agent may and may not run:
 * a flag with a dialog field, a bulk mark, a destructive tone, a `DELETE`, a
 * type-to-confirm dialog, an `allMatching` bulk, a page-URL token, a
 * `confirm.from` dialog with a field, a blocked `confirm.from` dialog, and a
 * restore whose dialog has a field.
 */
@RegisterPage()
export class AgentTasksPage extends RootPageController(AGENT_TASKS_PAGE, {
  displayName: "Agent tasks",
}) {
  static content = TableView(AgentTasksDataAPI, {
    realtime: false,
    archiveMode: true,
    rowActions: {
      archive: true,
      restore: {
        confirm: {
          title: "Restore task",
          fields: [
            {
              id: "note",
              label: "Note",
              type: new DefaultDataTypes.StringType(),
            },
          ],
        },
      },
      custom: [
        {
          id: "flag",
          label: "Flag",
          target: {
            type: "api",
            url: `${AGENT_FLAGS_ROUTE}/flag?id={{row._id}}`,
            successMessage: SUCCESS,
          },
          confirm: {
            title: "Flag task",
            impact: [{ icon: "i-ph-flag", label: "Flagged tasks" }],
            fields: [
              {
                id: "reason",
                label: "Reason",
                type: new DefaultDataTypes.StringType(),
                required: true,
              },
            ],
          },
        },
        {
          id: "mark",
          label: "Mark",
          bulk: true,
          target: {
            type: "api",
            url: `${AGENT_FLAGS_ROUTE}/mark`,
            body: { reason: "bulk" },
            successMessage: SUCCESS,
          },
        },
        {
          id: "wipe",
          label: "Wipe",
          color: "error",
          target: {
            type: "api",
            url: `${AGENT_FLAGS_ROUTE}/flag?id={{row._id}}`,
            successMessage: SUCCESS,
          },
        },
        {
          id: "erase",
          label: "Erase",
          target: {
            type: "api",
            method: "DELETE",
            url: `${AGENT_FLAGS_ROUTE}/flag?id={{row._id}}`,
            successMessage: SUCCESS,
          },
        },
        {
          id: "typed",
          label: "Typed",
          target: {
            type: "api",
            url: `${AGENT_FLAGS_ROUTE}/flag?id={{row._id}}`,
            successMessage: SUCCESS,
          },
          confirm: { title: "Sure?", confirmText: "{label}" },
        },
        {
          id: "everything",
          label: "Everything",
          bulk: { allMatching: true },
          target: {
            type: "api",
            url: `${AGENT_FLAGS_ROUTE}/mark`,
            successMessage: SUCCESS,
          },
        },
        {
          id: "paged",
          label: "Paged",
          target: {
            type: "api",
            url: `${AGENT_FLAGS_ROUTE}/flag?from={{query.from}}`,
            successMessage: SUCCESS,
          },
        },
        {
          id: "note",
          label: "Note",
          target: {
            type: "api",
            url: `${AGENT_FLAGS_ROUTE}/flag?id={{row._id}}`,
            successMessage: SUCCESS,
          },
          confirm: {
            from: `${AGENT_FLAGS_ROUTE}/note-confirm?id={{row._id}}`,
          },
        },
        {
          id: "locked",
          label: "Locked",
          target: {
            type: "api",
            url: `${AGENT_FLAGS_ROUTE}/flag?id={{row._id}}`,
            successMessage: SUCCESS,
          },
          confirm: {
            from: `${AGENT_FLAGS_ROUTE}/blocked-confirm?id={{row._id}}`,
          },
        },
      ],
    },
  });
}
