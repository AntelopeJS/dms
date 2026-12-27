import type {
  Action,
  ComponentBuilder,
} from "@antelopejs/interface-dms/component";

/** The action `id` of a demo table, for the guard of a route that does its work. */
export function tableAction(
  table: Pick<ComponentBuilder, "getAction">,
  id: string,
): Action {
  const action = table.getAction(id);
  if (!action) throw new Error(`The table declares no action "${id}"`);
  return action;
}
