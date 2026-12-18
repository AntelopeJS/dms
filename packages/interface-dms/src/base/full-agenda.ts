import {
  Action,
  ComponentBuilder,
  type ComponentFilterContext,
} from "../component";
import type { ActionTargetSerialized } from "../component-options/action-target";
import { holdsPermissionGate } from "../internal/permission-gate";
import {
  declareEmbeddedBlocks,
  serveTargetBlock,
} from "../page/internal/embedded-blocks";
import type { PermissionGate } from "../permission-gate";
import { z } from "zod";
import { type BlockOptionsFor, RegisterBlockType, ui } from "./block-registry";
import { blockRealtimeTopicOption } from "./display";
import { FULL_AGENDA_SAMPLE } from "./full-agenda-sample";
import { blockTextSchema } from "./internal/composed-text";
import {
  AgendaCalendarSchema,
  AgendaCreateSchema,
  AgendaDetailsSchema,
  AgendaEventActionSchema,
  AgendaEventContentSchema,
  AgendaFacetSchema,
  AgendaFieldSchema,
  AgendaLegendSchema,
  AgendaProposeSchema,
  AgendaResourceGroupSchema,
  AgendaResourceSchema,
  AgendaSidebarSchema,
  AgendaSlotSchema,
  AgendaToolbarActionSchema,
  AgendaToolbarSchema,
  AgendaViewSchema,
  isTimeZone,
  timeOfDay,
  weekday,
} from "./internal/full-agenda-schema";
import { attachRealtimeTopicsHook } from "./internal/realtime-topics";
import {
  BLOCK_EDIT_ACTION,
  withholdSaveUrlWithoutEdit,
} from "./internal/save-grant";
import {
  AGENDA_VIEW_TYPES,
  type AgendaEventActionSerialized,
  type AgendaToolbarActionSerialized,
  type FullAgendaPropsSerialized,
} from "./full-agenda-types";
import type { ActionTarget } from "./types/action-target";
import type { BaseComponentProps } from "./types";
import {
  serializeActionTarget,
  targetBlock,
} from "./types/internal/action-target";

export * from "./full-agenda-route";
export * from "./full-agenda-save";
export * from "./full-agenda-types";

const FULL_AGENDA_COMPONENT_NAME = "dms-full-agenda-block";
const DEFAULT_ICON = "i-ph-calendar-dots";

/**
 * An action on an event, as a page declares it: its target is the target a
 * page writes.
 *
 * `permission` and `permissionId` gate it like a custom row action: a string
 * names one of the agenda's actions (e.g. `"edit"`), an `Action` any
 * component's, and `permissionId` is an absolute id that wins over
 * `permission`. The action is stripped for a caller without it.
 *
 * It only hides the action: the route its target calls must check the
 * permission itself.
 */
export interface AgendaEventAction
  extends Omit<AgendaEventActionSerialized, "target">, PermissionGate {
  target: ActionTarget;
}

/**
 * A button of the toolbar, as a page declares it: its target is the target a
 * page writes.
 *
 * `permission` and `permissionId` gate it like a custom row action: a string
 * names one of the agenda's actions (e.g. `"edit"`), an `Action` any
 * component's, and `permissionId` is an absolute id that wins over
 * `permission`. The button is stripped for a caller without it.
 *
 * It only hides the button: the route its target calls must check the
 * permission itself.
 */
export interface AgendaToolbarAction
  extends Omit<AgendaToolbarActionSerialized, "target">, PermissionGate {
  target: ActionTarget;
}

/** The options `FullAgenda` takes, as a page declares them: the targets of its actions are the targets a page writes. */
export interface FullAgendaProps
  extends
    BaseComponentProps,
    Omit<FullAgendaPropsSerialized, "eventActions" | "toolbarActions"> {
  eventActions?: AgendaEventAction[];
  toolbarActions?: AgendaToolbarAction[];
}

/** The builder of a `FullAgenda`. */
export class FullAgendaBuilder extends ComponentBuilder<FullAgendaPropsSerialized> {
  /**
   * The action that lets a caller edit the agenda. A caller without it is
   * served no `saveUrl`, and the save route guards itself with it:
   * `@AuthUserWithPermission(MyPage.agenda.editAction)`.
   */
  readonly editAction = new Action(
    BLOCK_EDIT_ACTION,
    { title: "$dms.agenda.action_edit", icon: "i-ph-pencil-simple" },
    this,
  );

  constructor() {
    super(FULL_AGENDA_COMPONENT_NAME);
    this._actions[BLOCK_EDIT_ACTION] = this.editAction;
  }
}

/**
 * The agenda's options as one request is served them: an event or toolbar
 * action whose permission the caller lacks is dropped, and the block each
 * remaining action's drawer, modal or side panel opens is filtered for the
 * caller at the agenda's position (`serveTargetBlock`).
 */
async function serveActions(
  declared: Pick<FullAgendaProps, "eventActions" | "toolbarActions">,
  served: FullAgendaPropsSerialized,
  permissions: Set<string>,
  permissionId: string,
  context: ComponentFilterContext,
): Promise<FullAgendaPropsSerialized> {
  const serve = async <Served extends { target: ActionTargetSerialized }>(
    declaredActions:
      | readonly (PermissionGate & { target: ActionTarget })[]
      | undefined,
    actions: Served[] | undefined,
  ) => {
    if (!actions) return undefined;
    const offered = await Promise.all(
      actions.map(async (action, index) => {
        const declaredAction = declaredActions?.[index];
        if (
          !(await holdsPermissionGate(
            permissions,
            declaredAction,
            permissionId,
          ))
        ) {
          return undefined;
        }
        return {
          ...action,
          target: await serveTargetBlock(
            targetBlock(declaredAction?.target),
            action.target,
            permissions,
            permissionId,
            context,
          ),
        };
      }),
    );
    return offered.filter((action) => action !== undefined);
  };
  const [eventActions, toolbarActions] = await Promise.all([
    serve(declared.eventActions, served.eventActions),
    serve(declared.toolbarActions, served.toolbarActions),
  ]);
  return {
    ...served,
    ...(eventActions && { eventActions }),
    ...(toolbarActions && { toolbarActions }),
  };
}

/** An action as the layout serves it: its target serialized and its gate left out. */
function serializeAction<
  Declared extends PermissionGate & { target: ActionTarget },
>({
  permission: _permission,
  permissionId: _permissionId,
  ...action
}: Declared) {
  return { ...action, target: serializeActionTarget(action.target) };
}

/**
 * A calendar of events by month, week, day, list or year, or per resource in
 * columns or on a timeline, moved and resized by dragging, with a sidebar
 * (mini calendar, legend, resources, upcoming events) and the
 * details of an event in a drawer, a modal or a popover. Each change is saved
 * at once through `saveUrl`, or kept until the user saves with
 * `saveMode: "staged"`, with a review of the changes when `review` is on.
 * Only a caller holding the block's `edit` action is served `saveUrl`, and
 * the save route guards itself with `editAction`. An event or toolbar action
 * naming a `permission` is offered only to a caller holding it. The agenda
 * fills a full page, sits in a boxed page, in a grid column or in a modal,
 * and adapts to the width it is given. `options` is optional so a page under construction
 * may write the bare call `FullAgenda()`.
 *
 * @example
 * ```typescript
 * FullAgenda({
 *   title: "Team calendar",
 *   fetchUrl: "/api/team/events",
 *   saveUrl: "/api/team/save",
 *   views: ["week", "month", "list"],
 *   calendars: [{ id: "design", label: "Design", color: "info" }],
 * })
 * ```
 *
 * @docsApi
 */
export function FullAgenda(options?: FullAgendaProps): FullAgendaBuilder {
  const { eventActions, toolbarActions, ...rest } = options ?? {};
  const serialized: FullAgendaPropsSerialized = {
    ...rest,
    ...(eventActions && {
      eventActions: eventActions.map(serializeAction),
    }),
    ...(toolbarActions && {
      toolbarActions: toolbarActions.map(serializeAction),
    }),
  };
  const builder = new FullAgendaBuilder();
  declareEmbeddedBlocks(
    builder,
    [...(eventActions ?? []), ...(toolbarActions ?? [])].map((action) =>
      targetBlock(action.target),
    ),
  );
  return attachRealtimeTopicsHook(
    builder
      .options(serialized)
      .meta({ name: "Full agenda", icon: DEFAULT_ICON })
      .blockFilter(withholdSaveUrlWithoutEdit)
      .blockFilter((permissions, served, permissionId, context) =>
        serveActions(
          { eventActions, toolbarActions },
          served,
          permissions,
          permissionId,
          context,
        ),
      ),
    options?.realtimeTopic,
  );
}

/** The options `FullAgenda` accepts. */
export const FullAgendaSchema = z.object({
  title: ui(blockTextSchema().optional(), {
    label: "Title",
    group: "content",
    widget: "text",
  }),
  description: ui(blockTextSchema().optional(), {
    label: "Description",
    group: "content",
    widget: "text",
  }),
  fetchUrl: ui(
    z.string().optional().describe("Where the events are read from."),
    { label: "Data source", group: "data", widget: "dataSource" },
  ),
  realtimeTopic: blockRealtimeTopicOption(),
  saveUrl: ui(
    z
      .string()
      .optional()
      .describe(
        "Where changes are written. Without it, nothing can be edited.",
      ),
    { label: "Save route", group: "data", widget: "url" },
  ),
  saveMode: ui(z.enum(["immediate", "staged"]).optional(), {
    label: "Save",
    group: "behavior",
    widget: "segmented",
    valueLabels: { immediate: "At once", staged: "When the user saves" },
  }),
  review: ui(
    z
      .boolean()
      .optional()
      .describe(
        "Lists the changes for the user to check before they are saved.",
      ),
    { label: "Review changes", group: "behavior", widget: "switch" },
  ),
  conflicts: ui(
    z
      .enum(["overwrite", "detect"])
      .optional()
      .describe(
        "`detect` makes the save route answer a change made over an event that moved meanwhile. Defaults to `overwrite`.",
      ),
    { label: "Conflicts", group: "behavior", widget: "segmented" },
  ),
  calendars: ui(z.array(AgendaCalendarSchema).optional(), {
    label: "Calendars",
    group: "data",
    widget: "json",
  }),
  resources: ui(
    z
      .array(AgendaResourceSchema)
      .optional()
      .describe(
        "The columns of a resources view and the rows of a timeline, in the order drawn.",
      ),
    { label: "Resources", group: "data", widget: "json" },
  ),
  resourceGroups: ui(z.array(AgendaResourceGroupSchema).optional(), {
    label: "Resource groups",
    group: "data",
    widget: "json",
  }),
  slots: ui(
    z
      .array(AgendaSlotSchema)
      .optional()
      .describe("The named parts of the day of a timeline by slot."),
    { label: "Named slots", group: "data", widget: "json" },
  ),
  views: ui(
    z
      .array(z.union([z.enum(AGENDA_VIEW_TYPES), AgendaViewSchema]))
      .optional()
      .describe(
        "The views offered. A string is a view of that type. Defaults to month, week, day and list.",
      ),
    { label: "Views", group: "appearance", widget: "json" },
  ),
  initialView: ui(
    z
      .string()
      .optional()
      .describe("The id of the view shown first. Defaults to the first view."),
    { label: "First view", group: "appearance", widget: "text" },
  ),
  weekStartsOn: ui(
    z
      .union([z.literal(0), z.literal(1), z.literal(6)])
      .optional()
      .describe(
        "0 is Sunday, 1 is Monday and 6 is Saturday. Defaults to the regional preference of the reader.",
      ),
    { label: "Week starts on", group: "appearance", widget: "json" },
  ),
  timeZone: ui(
    z
      .string()
      .refine(isTimeZone, "An IANA time zone, as Europe/Brussels")
      .optional()
      .describe("An IANA time zone. Defaults to the time zone of the reader."),
    { label: "Time zone", group: "advanced", widget: "text" },
  ),
  hiddenDays: ui(
    z
      .array(weekday)
      .optional()
      .describe("Days of the week left out of every view, 0 being Sunday."),
    { label: "Hidden days", group: "appearance", widget: "json" },
  ),
  dayStart: ui(
    timeOfDay
      .optional()
      .describe("First hour of time grids. Defaults to 00:00."),
    { label: "Day starts at", group: "appearance", widget: "text" },
  ),
  dayEnd: ui(
    timeOfDay
      .optional()
      .describe("Last hour of time grids. Defaults to 24:00."),
    { label: "Day ends at", group: "appearance", widget: "text" },
  ),
  slotMinutes: ui(
    z
      .number()
      .int()
      .min(5)
      .max(240)
      .optional()
      .describe("Grid lines every N minutes. Defaults to 30."),
    {
      label: "Grid line every (min)",
      group: "appearance",
      widget: "number",
      min: 5,
    },
  ),
  hourHeight: ui(
    z
      .number()
      .int()
      .min(16)
      .max(240)
      .optional()
      .describe("Pixels per hour in time grids. Defaults to 48."),
    {
      label: "Hour height (px)",
      group: "appearance",
      widget: "number",
      min: 16,
    },
  ),
  scrollTime: ui(
    timeOfDay
      .optional()
      .describe("Where time grids open scrolled to. Defaults to 08:00."),
    { label: "Scroll to", group: "appearance", widget: "text" },
  ),
  weekNumbers: ui(z.boolean().optional(), {
    label: "Week numbers",
    group: "appearance",
    widget: "switch",
  }),
  overlap: ui(
    z
      .enum(["columns", "stack"])
      .optional()
      .describe(
        "Overlapping events sit side by side (`columns`, the default) or stacked with an offset (`stack`).",
      ),
    { label: "Overlapping events", group: "appearance", widget: "segmented" },
  ),
  tooltips: ui(z.boolean().optional(), {
    label: "Tooltips",
    group: "appearance",
    widget: "switch",
  }),
  height: ui(
    z
      .string()
      .min(1)
      .optional()
      .describe("`fill`, or a CSS length such as 44rem."),
    { label: "Height", group: "appearance", widget: "text" },
  ),
  create: ui(
    z
      .union([z.boolean(), AgendaCreateSchema])
      .optional()
      .describe(
        "How events are created from the agenda. `false` creates none. Defaults to `true` when `saveUrl` is set.",
      ),
    { label: "Create events", group: "behavior", widget: "json" },
  ),
  details: ui(AgendaDetailsSchema.optional(), {
    label: "Details",
    group: "features",
    widget: "json",
  }),
  fields: ui(
    z
      .array(AgendaFieldSchema)
      .optional()
      .describe(
        "The fields of the details form. Defaults to the built-in fields.",
      ),
    { label: "Details fields", group: "data", widget: "json" },
  ),
  recurringEdit: ui(
    z
      .enum(["ask", "occurrence", "series"])
      .optional()
      .describe(
        "Which part of a recurring event an edit applies to. Defaults to `ask`.",
      ),
    {
      label: "Editing a recurring event",
      group: "behavior",
      widget: "segmented",
    },
  ),
  eventActions: ui(z.array(AgendaEventActionSchema).optional(), {
    label: "Event actions",
    group: "features",
    widget: "json",
  }),
  toolbarActions: ui(z.array(AgendaToolbarActionSchema).optional(), {
    label: "Toolbar actions",
    group: "features",
    widget: "json",
  }),
  facets: ui(z.array(AgendaFacetSchema).optional(), {
    label: "Facets",
    group: "features",
    widget: "json",
  }),
  sidebar: ui(
    z
      .union([z.boolean(), AgendaSidebarSchema])
      .optional()
      .describe("`false` hides the sidebar. Defaults to `true`."),
    { label: "Sidebar", group: "features", widget: "json" },
  ),
  legend: ui(
    z
      .union([z.boolean(), AgendaLegendSchema])
      .optional()
      .describe(
        "`false` hides the legend of the calendars. Defaults to `true`.",
      ),
    { label: "Legend", group: "features", widget: "json" },
  ),
  search: ui(z.boolean().optional(), {
    label: "Search",
    group: "features",
    widget: "switch",
  }),
  toolbar: ui(
    z
      .union([z.boolean(), AgendaToolbarSchema])
      .optional()
      .describe("`false` hides the toolbar. Defaults to every part."),
    { label: "Toolbar", group: "features", widget: "json" },
  ),
  eventContent: ui(AgendaEventContentSchema.optional(), {
    label: "Event content",
    group: "appearance",
    widget: "json",
  }),
  undoSeconds: ui(
    z
      .number()
      .int()
      .min(0)
      .optional()
      .describe(
        "Seconds an Undo stays offered after a change is written. Defaults to 6. 0 offers none.",
      ),
    { label: "Undo window (s)", group: "behavior", widget: "number", min: 0 },
  ),
  propose: ui(AgendaProposeSchema.optional(), {
    label: "Booking mode",
    group: "features",
    widget: "json",
  }),
}) satisfies BlockOptionsFor<FullAgendaPropsSerialized>;

RegisterBlockType({
  type: "FullAgenda",
  componentName: FULL_AGENDA_COMPONENT_NAME,
  schema: FullAgendaSchema,
  meta: {
    name: "Full agenda",
    icon: DEFAULT_ICON,
    description:
      "A calendar by month, week, day, list, year, resource or timeline, edited by dragging and saved at once or on demand, with a sidebar and event details.",
    group: "data",
    level: "organism",
    madeOf: [
      "card",
      "segmented",
      "button",
      "badge",
      "input",
      "status",
      "table",
    ],
  },
  sample: FULL_AGENDA_SAMPLE,
});
