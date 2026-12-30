import { z } from "zod";
import type {
  Component,
  ComponentFilterContext,
  ComponentInfoSerialized,
} from "../../../component";
import type { ActionConfirmSerialized } from "../../../component-options/confirm-dialog";
import {
  serveConfirmBlock,
  serveEmbeddedBlock,
} from "../../../page/internal/embedded-blocks";
import { isObject } from "../../../utils/internal/type-check";
import { confirmBlock } from "../../../component-options/internal/confirm-dialog";
import { targetBlock } from "../../../component-options/internal/action-target";
import {
  CARDS_DISPLAY_ID,
  KANBAN_DISPLAY_ID,
  type TableViewDisplayOptionSerialized,
  type TableViewEmptyStates,
  type TableViewEmptyStatesSerialized,
  type TableViewOptions,
  type TableViewOptionsSerialized,
  type TableViewRowActionOptions,
  type TableViewRowActionOptionsSerialized,
} from "../options";
import { offeredDisplays } from "./validation";

const BUILT_IN_ROW_ACTIONS = [
  "add",
  "edit",
  "duplicate",
  "delete",
  "archive",
  "restore",
  "details",
  "copyLink",
] as const;

const EMPTY_STATE_KINDS = [
  "firstRun",
  "filtered",
  "error",
] as const satisfies readonly (keyof TableViewEmptyStates)[];

/** The displays whose options carry the table view's `card`. */
const CARD_DISPLAYS = new Set([CARDS_DISPLAY_ID, KANBAN_DISPLAY_ID]);

const servedBlockSchema: z.ZodType<ComponentInfoSerialized> = z.looseObject({
  componentName: z.string(),
  get children() {
    return z
      .array(
        z.looseObject({
          id: z.string(),
          component: servedBlockSchema,
          slot: z.string().optional(),
        }),
      )
      .optional();
  },
});

/** The `card` a cards or kanban display's options carry. */
const servedCardSchema = z.looseObject({
  component: servedBlockSchema.optional(),
});

/**
 * What a table view declares that embeds a block in its options, besides its
 * custom buttons and row actions: the confirmations of its built-in row
 * actions, its expandable rows, its empty states, its displays and its card.
 *
 * @internal
 */
export type TableViewEmbeds<T extends object> = Pick<
  TableViewOptions<T>,
  "rowActions" | "expandable" | "emptyStates" | "displays" | "card"
>;

/**
 * Every block a table view's options embed: the block each custom button and
 * custom row action opens and its confirmation draws, the confirmation of each
 * built-in row action, the expandable row, the empty states, the displays and
 * the card, which only the cards and kanban displays draw.
 *
 * @internal
 */
export function tableViewEmbeddedBlocks<T extends object>(
  declared: TableViewEmbeds<T> &
    Pick<TableViewOptions<T>, "customButtons" | "kanban">,
): (Component | undefined)[] {
  const { customButtons, rowActions, expandable, emptyStates, displays, card } =
    declared;
  const actions = [...(customButtons ?? []), ...(rowActions?.custom ?? [])];
  return [
    ...actions.flatMap((action) => [
      targetBlock(action.target),
      confirmBlock(action.confirm),
    ]),
    ...BUILT_IN_ROW_ACTIONS.map((name) => {
      const config = rowActions?.[name];
      return isObject(config) ? confirmBlock(config.confirm) : undefined;
    }),
    expandable?.component,
    ...EMPTY_STATE_KINDS.map((kind) => emptyStates?.[kind]?.component),
    ...(displays ?? []).map((display) => display.component),
    offeredDisplays(declared).some((display) => CARD_DISPLAYS.has(display.id))
      ? card?.component
      : undefined,
  ];
}

/** Serves the block a host embeds, as `serveEmbeddedBlock` does. */
type ServeHost = <Host extends { component?: ComponentInfoSerialized }>(
  block: Component | undefined,
  host: Host,
) => Promise<Host>;

/** Serves the block a confirmation draws, as `serveConfirmBlock` does. */
type ServeConfirm = (
  block: Component | undefined,
  confirm: ActionConfirmSerialized,
) => Promise<ActionConfirmSerialized>;

async function serveRowActionConfirms<T extends object>(
  declared: TableViewRowActionOptions<T> | undefined,
  served: TableViewRowActionOptionsSerialized,
  serve: ServeConfirm,
): Promise<TableViewRowActionOptionsSerialized> {
  const result = { ...served };
  for (const name of BUILT_IN_ROW_ACTIONS) {
    const config = served[name];
    const declaredConfig = declared?.[name];
    if (!isObject(config) || !config.confirm || !isObject(declaredConfig))
      continue;
    result[name] = {
      ...config,
      confirm: await serve(
        confirmBlock(declaredConfig.confirm),
        config.confirm,
      ),
    };
  }
  return result;
}

async function serveEmptyStates(
  declared: TableViewEmptyStates | undefined,
  served: TableViewEmptyStatesSerialized,
  serve: ServeHost,
): Promise<TableViewEmptyStatesSerialized> {
  const result = { ...served };
  for (const kind of EMPTY_STATE_KINDS) {
    const state = served[kind];
    if (state) result[kind] = await serve(declared?.[kind]?.component, state);
  }
  return result;
}

async function serveDisplay<T extends object>(
  declared: TableViewEmbeds<T>,
  display: TableViewDisplayOptionSerialized,
  serve: ServeHost,
): Promise<TableViewDisplayOptionSerialized> {
  const own = declared.displays?.find((entry) => entry.id === display.id);
  const served = await serve(own?.component, display);
  if (!CARD_DISPLAYS.has(display.id) || !declared.card?.component)
    return served;
  const card = servedCardSchema.safeParse(served.options?.card);
  if (!card.success) return served;
  return {
    ...served,
    options: {
      ...served.options,
      card: await serve(declared.card.component, card.data),
    },
  };
}

/**
 * The options of a table view as one request is served them: each block its
 * options embed outside its custom buttons and row actions (a built-in row
 * action's confirmation, the expandable row, an empty state, a display, the
 * card of the cards and kanban displays) is filtered for the caller at the
 * table view's position (`serveEmbeddedBlock`).
 *
 * @internal
 */
export async function serveTableViewEmbeds<
  T extends object,
  Served extends TableViewOptionsSerialized,
>(
  declared: TableViewEmbeds<T>,
  served: Served,
  permissions: Set<string>,
  permissionId: string,
  context: ComponentFilterContext,
): Promise<Served> {
  const serve: ServeHost = (block, host) =>
    serveEmbeddedBlock(block, host, permissions, permissionId, context);
  const serveConfirm: ServeConfirm = (block, confirm) =>
    serveConfirmBlock(block, confirm, permissions, permissionId, context);
  const { rowActions, expandable, emptyStates, displays } = served;
  return {
    ...served,
    rowActions:
      rowActions &&
      (await serveRowActionConfirms(
        declared.rowActions,
        rowActions,
        serveConfirm,
      )),
    expandable:
      expandable && (await serve(declared.expandable?.component, expandable)),
    emptyStates:
      emptyStates &&
      (await serveEmptyStates(declared.emptyStates, emptyStates, serve)),
    displays:
      displays &&
      (await Promise.all(
        displays.map((display) => serveDisplay(declared, display, serve)),
      )),
  };
}
