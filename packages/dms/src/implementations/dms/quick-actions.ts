import type {
  QuickActionCategoryInfo,
  QuickActionInfo,
  QuickActionTarget,
} from "@antelopejs/interface-dms/quick-actions";

/** The registrations of each id, the first of which is served: the next takes over once its module unloads. */
type Registry<T> = Map<string, T[]>;

const categoryRegistry: Registry<QuickActionCategoryInfo> = new Map();
const actionRegistry: Registry<QuickActionInfo> = new Map();

function addTo<T>(registry: Registry<T>, id: string, info: T): void {
  registry.set(id, [...(registry.get(id) ?? []), info]);
}

function removeFrom<T>(registry: Registry<T>, id: string, info: T): void {
  const registered = registry.get(id) ?? [];
  const left = registered.toSpliced(Math.max(registered.indexOf(info), 0), 1);
  if (left.length > 0) registry.set(id, left);
  else registry.delete(id);
}

/** The quick action a button's target names: by `category:id`, or by its bare id when no other category uses it. */
export function registeredQuickAction(
  key: string,
): QuickActionInfo | undefined {
  return (
    actionRegistry.get(key)?.[0] ??
    [...actionRegistry.values()]
      .map(([info]) => info)
      .find(({ id }) => id === key)
  );
}

export namespace internal {
  export const RegisterQuickActionCategory = {
    register: (info: QuickActionCategoryInfo) => {
      addTo(categoryRegistry, info.id, info);
    },
    unregister: (info: QuickActionCategoryInfo) => {
      removeFrom(categoryRegistry, info.id, info);
    },
  };

  export const RegisterQuickAction = {
    register: (info: QuickActionInfo) => {
      if (!categoryRegistry.has(info.category.id)) {
        throw new Error(
          `QuickAction category "${info.category.id}" is not registered. Register the category before its actions.`,
        );
      }
      addTo(actionRegistry, `${info.category.id}:${info.id}`, info);
    },
    unregister: (info: QuickActionInfo) => {
      removeFrom(actionRegistry, `${info.category.id}:${info.id}`, info);
    },
  };
}

/**
 * A target with its page resolved: the route the browser navigates to, and the
 * component key its openForm and button variants address. The controller class
 * never leaves the server.
 */
export type QuickActionTargetSerialized =
  | { type: "navigate"; to: string; query?: Record<string, string> }
  | { type: "openForm"; to: string; component: string }
  | { type: "button"; to: string; component: string; button: string }
  | { type: "event"; name: string; payload?: unknown };

export type QuickActionSerialized = Omit<QuickActionInfo, "target"> & {
  target: QuickActionTargetSerialized;
};

export type QuickActionsPayload = {
  categories: Record<string, QuickActionCategoryInfo>;
  actions: Record<string, QuickActionSerialized>;
};

/**
 * Resolves a target against the page it belongs to. Returns undefined when the
 * caller may not reach that page — or when it is not registered at all, which
 * is a declaration error, not a permission one.
 */
export type QuickActionTargetResolver = (
  target: QuickActionTarget,
) => Promise<QuickActionTargetSerialized | undefined>;

/**
 * The quick actions the caller can actually run.
 *
 * Inaccessible ones are left out rather than flagged: unlike a page, a quick
 * action is never a destination the browser has to resolve, so nothing needs
 * to know it exists. A category whose actions all dropped goes with them.
 */
export async function getQuickActionsForUser(
  resolveTarget: QuickActionTargetResolver,
): Promise<QuickActionsPayload> {
  const actions: Record<string, QuickActionSerialized> = {};
  const usedCategories = new Set<string>();

  for (const [fullId, [info]] of actionRegistry) {
    const target = await resolveTarget(info.target);
    if (!target) continue;
    actions[fullId] = { ...info, target };
    usedCategories.add(info.category.id);
  }

  const categories: Record<string, QuickActionCategoryInfo> = {};
  for (const [id, [info]] of categoryRegistry) {
    if (usedCategories.has(id)) {
      categories[id] = info;
    }
  }

  return { categories, actions };
}
