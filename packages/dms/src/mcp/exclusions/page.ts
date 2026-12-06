import {
  Context,
  Delete,
  Get,
  HTTPResult,
  JSONBody,
  Parameter,
  Post,
  Put,
  type RequestContext,
} from "@antelopejs/interface-api";
import { assertValidation } from "@antelopejs/interface-api-util";
import type { User } from "@antelopejs/interface-dms/auth/db";
import { DefaultDisplays, HttpMethod } from "@antelopejs/interface-dms/base";
import { CustomComponent } from "@antelopejs/interface-dms/base/custom";
import { DefaultDataTypes } from "@antelopejs/interface-dms/base/data-types/default-types";
import { Form } from "@antelopejs/interface-dms/base/form";
import { TableView } from "@antelopejs/interface-dms/base/table-view";
import type { TableViewSourceColumn } from "@antelopejs/interface-dms/base/table-view/source";
import { AuthUserWithPermission } from "@antelopejs/interface-dms/guards";
import {
  PageController,
  pageRoutePath,
  RegisterPage,
  workspaceSettingsCategory,
} from "@antelopejs/interface-dms/page";
import { getRequestTenantId } from "@antelopejs/interface-dms/request-tenant";
import { z } from "zod";
import {
  readAiExclusions,
  readWorkspaceAiDataSettings,
  removeAiExclusion,
  saveAiExclusion,
  saveWorkspaceAiDataSettings,
} from "../../db";
import { routePath } from "../data/exclusions";
import {
  type AiExclusionCandidates,
  candidatesOf,
  fieldHeaders,
  tablesReading,
  visiblePages,
} from "./catalog";

/** Where the page lives in the dashboard. */
export const AI_EXCLUSIONS_PAGE_PATH = "/settings/workspace/ai-exclusions";
const TEXTS = "$page.settings.ai_exclusions";
const ICON = "i-ph-eye-slash";
const HTTP_BAD_REQUEST = 400;
const HTTP_NOT_FOUND = 404;
const FIELDS_COLUMN_WIDTH = 280;
const TABLES_COLUMN_WIDTH = 200;

const ENTRIES_URL = pageRoutePath(AI_EXCLUSIONS_PAGE_PATH, "/entries");
const REMOVE_URL = pageRoutePath(AI_EXCLUSIONS_PAGE_PATH, "/{{row._id}}");
const STRICT_URL = pageRoutePath(AI_EXCLUSIONS_PAGE_PATH, "/strict");

const SavedExclusionSchema = z.object({
  route: z.string().trim().min(1),
  fields: z.array(z.string().trim().min(1)),
});

const StrictSettingSchema = z.strictObject({ strict: z.boolean() });

/** The workspace's strict mode, as the page's form reads and saves it. */
interface StrictSetting {
  strict: boolean;
}

const STATUSES = ["active", "not_found"] as const;

/** One row of the page's table: a route and the fields hidden on it. */
export interface AiExclusionRow {
  _id: string;
  route: string;
  /** The tables reading the route, by their titles. */
  tables: string[];
  /** The hidden fields, by their column headers. */
  fields: string[];
  status: (typeof STATUSES)[number];
}

const COLUMNS = {
  tables: {
    name: `${TEXTS}.column.tables`,
    type: new DefaultDataTypes.StringType(),
    display: new DefaultDisplays.PillsDisplay({
      emptyLabel: `${TEXTS}.no_table`,
    }),
    size: TABLES_COLUMN_WIDTH,
    order: 1,
  },
  fields: {
    name: `${TEXTS}.column.fields`,
    type: new DefaultDataTypes.StringType(),
    display: new DefaultDisplays.PillsDisplay(),
    size: FIELDS_COLUMN_WIDTH,
    order: 2,
  },
  route: {
    name: `${TEXTS}.column.route`,
    type: new DefaultDataTypes.StringType(),
    display: new DefaultDisplays.MonoDisplay(),
    sortable: true,
    order: 3,
  },
  status: {
    name: `${TEXTS}.column.status`,
    type: new DefaultDataTypes.SelectType({
      items: STATUSES.map((status) => ({
        label: `${TEXTS}.status.${status}`,
        value: status,
      })),
    }),
    display: new DefaultDisplays.StatusPillDisplay({
      tones: { active: "success", not_found: "warning" },
    }),
    order: 4,
  },
} satisfies Record<string, TableViewSourceColumn>;

const EDITOR = CustomComponent("DmsAiExclusionEditor").meta({
  name: `${TEXTS}.editor.name`,
  description: `${TEXTS}.editor.description`,
  icon: ICON,
});

/**
 * Hide fields from AI: the fields of the workspace's data that no AI agent
 * reads through the DMS's MCP data tools, one row per data route, applied to
 * every table reading it. Stored in the workspace's own tenant: no other
 * workspace reads or changes it. Its page permission is the one that edits it.
 */
@RegisterPage()
export class AiExclusionsSettingsController extends PageController(
  "ai-exclusions",
  {
    displayName: "$menu.ai_exclusions",
    category: workspaceSettingsCategory,
    icon: ICON,
    order: 4,
    description: "$page.settings.description.ai_exclusions",
  },
) {
  static strict = Form({
    saveMode: "instant",
    sectionNav: "none",
    fetchUrl: STRICT_URL,
    submitUrl: STRICT_URL,
    submitUrlMethod: HttpMethod.post,
    sections: [
      {
        id: "strict",
        label: `${TEXTS}.strict.section_title`,
        description: `${TEXTS}.strict.section_description`,
        fields: [
          {
            id: "strict",
            type: new DefaultDataTypes.BooleanType({
              display: "card",
              icon: "i-ph-shield-check",
              label: `${TEXTS}.strict.title`,
              description: `${TEXTS}.strict.description`,
            }),
            required: true,
            defaultValue: false,
          },
        ],
      },
    ],
  }).meta({ name: `${TEXTS}.strict.section_title`, icon: "i-ph-shield-check" });

  static entries = TableView.fromSource({
    fetchUrl: ENTRIES_URL,
    caption: `${TEXTS}.caption`,
    columns: COLUMNS,
    labelKey: "route",
    defaultSort: { field: "route", desc: false },
    customButtons: [
      {
        id: "add",
        label: `${TEXTS}.add`,
        icon: "i-ph-plus",
        target: {
          type: "modal",
          component: EDITOR,
          title: `${TEXTS}.add_title`,
          description: `${TEXTS}.add_description`,
        },
      },
    ],
    rowActions: {
      custom: [
        {
          label: `${TEXTS}.edit`,
          icon: "i-ph-pencil-simple",
          isDefault: true,
          isVisible: true,
          target: {
            type: "modal",
            component: EDITOR,
            title: `${TEXTS}.edit_title`,
            description: `${TEXTS}.add_description`,
          },
        },
        {
          label: `${TEXTS}.remove`,
          icon: "i-ph-trash",
          isVisible: true,
          confirm: {
            title: `${TEXTS}.remove_confirm.title`,
            description: `${TEXTS}.remove_confirm.description`,
            confirmLabel: `${TEXTS}.remove`,
          },
          target: {
            type: "api",
            url: REMOVE_URL,
            method: "DELETE",
            successMessage: `${TEXTS}.removed`,
          },
        },
      ],
    },
    footer: { countLabel: `${TEXTS}.count` },
    emptyStates: {
      firstRun: {
        title: `${TEXTS}.empty.title`,
        description: `${TEXTS}.empty.description`,
        icon: ICON,
      },
      error: {
        title: `${TEXTS}.error.title`,
        description: `${TEXTS}.error.description`,
        icon: "i-ph-warning",
      },
    },
  }).meta({ name: `${TEXTS}.caption`, icon: ICON });

  @AuthUserWithPermission(AiExclusionsSettingsController)
  declare user: User;

  /**
   * The workspace's rows. A row whose route no table the user can see reads
   * any more stays listed, and enforced.
   */
  @Get("entries")
  async entries(
    @Context() ctx: RequestContext,
  ): Promise<{ results: AiExclusionRow[]; total: number }> {
    const [entries, pages] = await Promise.all([
      readAiExclusions(getRequestTenantId(ctx)),
      visiblePages(ctx, this.user),
    ]);
    const headers = fieldHeaders(pages);
    const results = entries.map(({ _id, route, fields }): AiExclusionRow => {
      const tables = tablesReading(pages, route);
      const shown = headers.get(route);
      return {
        _id,
        route,
        tables,
        fields: [...fields].sort().map((field) => shown?.get(field) ?? field),
        status: tables.length > 0 ? "active" : "not_found",
      };
    });
    return { results, total: results.length };
  }

  /** Whether the workspace is in strict mode. */
  @Get("strict")
  async getStrict(@Context() ctx: RequestContext): Promise<StrictSetting> {
    const { strict } = await readWorkspaceAiDataSettings(
      getRequestTenantId(ctx),
    );
    return { strict };
  }

  /**
   * Turns strict mode on or off for the request workspace. A body that is not
   * exactly `{ strict: boolean }` is refused with a 400 and nothing is written.
   */
  @Post("strict")
  async saveStrict(
    @Context() ctx: RequestContext,
    @JSONBody() body: unknown,
  ): Promise<StrictSetting> {
    const patch = assertValidation(body, (value) =>
      StrictSettingSchema.parse(value),
    );
    const { strict } = await saveWorkspaceAiDataSettings(
      getRequestTenantId(ctx),
      patch,
    );
    return { strict };
  }

  /** The pages and tables the editor offers, and each route's fields. */
  @Get("candidates")
  async candidates(
    @Context() ctx: RequestContext,
  ): Promise<AiExclusionCandidates> {
    const [entries, pages] = await Promise.all([
      readAiExclusions(getRequestTenantId(ctx)),
      visiblePages(ctx, this.user),
    ]);
    return candidatesOf(pages, entries);
  }

  /**
   * Sets the fields hidden on a route: its row made, replaced, or removed
   * when no field is left.
   */
  @Put("entries")
  async save(
    @Context() ctx: RequestContext,
    @JSONBody() body: unknown,
  ): Promise<{ route: string; fields: string[] } | HTTPResult> {
    const parsed = SavedExclusionSchema.safeParse(body);
    if (!parsed.success) {
      return new HTTPResult(HTTP_BAD_REQUEST, {
        message: `${TEXTS}.invalid`,
      });
    }
    const route = routePath(parsed.data.route);
    const fields = [...new Set(parsed.data.fields)];
    await saveAiExclusion(getRequestTenantId(ctx), route, fields);
    return { route, fields };
  }

  @Delete("/:id")
  async remove(
    @Context() ctx: RequestContext,
    @Parameter("id", "param") id: string,
  ): Promise<{ isRemoved: true } | HTTPResult> {
    if (!(await removeAiExclusion(getRequestTenantId(ctx), id))) {
      return new HTTPResult(HTTP_NOT_FOUND, { message: `${TEXTS}.not_found` });
    }
    return { isRemoved: true };
  }
}
