import type { ComponentFilterContext } from "../../component";
import { holdsPermissionGate } from "../../internal/permission-gate";
import { serveTargetBlock } from "../../page/internal/embedded-blocks";
import type { PermissionGate } from "../../permission-gate";
import type { CalendarProps, CalendarPropsSerialized } from "../calendar";
import type {
  ActionTarget,
  ActionTargetSerialized,
} from "../types/action-target";
import {
  serializeActionTarget,
  targetBlock,
} from "../../component-options/internal/action-target";

type DeclaredActions = Pick<CalendarProps, "eventActions" | "customButtons">;

/**
 * The calendar's options as one request is served them: an event action or
 * custom button whose permission the caller lacks is dropped, and the block
 * each remaining action's drawer, modal or side panel opens is filtered for the
 * caller at the calendar's position (`serveTargetBlock`).
 *
 * @internal
 */
export async function serveCalendarActions(
  declared: DeclaredActions,
  served: CalendarPropsSerialized,
  permissions: Set<string>,
  permissionId: string,
  context: ComponentFilterContext,
): Promise<CalendarPropsSerialized> {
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
  const [eventActions, customButtons] = await Promise.all([
    serve(declared.eventActions, served.eventActions),
    serve(declared.customButtons, served.customButtons),
  ]);
  return {
    ...served,
    ...(eventActions && { eventActions }),
    ...(customButtons && { customButtons }),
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
 * The serialized `eventActions` and `customButtons` of the declared ones: each
 * target serialized and each gate left out. A list the page did not declare is
 * left out.
 *
 * @internal
 */
export function serializeCalendarActions(declared: DeclaredActions) {
  return {
    ...(declared.eventActions && {
      eventActions: declared.eventActions.map(serializeAction),
    }),
    ...(declared.customButtons && {
      customButtons: declared.customButtons.map(serializeAction),
    }),
  };
}
