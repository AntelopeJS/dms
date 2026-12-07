import type {
  ActionRecord,
  Inventory,
  RouteCall,
  RouteRecord,
} from "./inventory";
import { matchRoute } from "./match-route";

/** A call a page makes, and the registered route it reaches. */
export interface PageCall {
  page: string;
  route: RouteRecord;
  call: RouteCall;
  /** The action that makes the call, absent for a block option. */
  action?: ActionRecord;
}

interface Resolution {
  blocks: PageCall[];
  actions: PageCall[];
}

const resolutions = new WeakMap<Inventory, Resolution>();

function resolve(inventory: Inventory): Resolution {
  const cached = resolutions.get(inventory);
  if (cached) return cached;
  const { routes } = inventory;
  const blocks: PageCall[] = [];
  const actions: PageCall[] = [];
  for (const page of inventory.pages) {
    for (const call of page.blockCalls) {
      const route = matchRoute(routes, call);
      if (route) blocks.push({ page: page.fullId, route, call });
    }
    for (const action of page.actions) {
      const route = matchRoute(routes, action.call);
      if (route) {
        actions.push({ page: page.fullId, route, call: action.call, action });
      }
    }
  }
  const resolution = { blocks, actions };
  resolutions.set(inventory, resolution);
  return resolution;
}

/** The calls the blocks' `fetchUrl` and `submitUrl` options make to a registered route. */
export function blockCalls(inventory: Inventory): PageCall[] {
  return resolve(inventory).blocks;
}

/** The calls the gated actions make to a registered route. */
export function actionCalls(inventory: Inventory): PageCall[] {
  return resolve(inventory).actions;
}

/**
 * The pages a route concerns: the one whose own route path holds it, and every
 * page whose block option or action calls it.
 */
export function pagesReaching(
  inventory: Inventory,
  route: RouteRecord,
): string[] {
  const callers = [...blockCalls(inventory), ...actionCalls(inventory)]
    .filter((call) => call.route === route)
    .map((call) => call.page);
  const owner = route.ownerPage === undefined ? [] : [route.ownerPage];
  return [...new Set([...owner, ...callers])].sort();
}
