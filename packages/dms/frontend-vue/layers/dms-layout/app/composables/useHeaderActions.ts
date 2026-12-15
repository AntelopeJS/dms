import { isFunction, isString } from "#dms-core/app/utils/type-check";

/**
 * A button in the dashboard header, an icon alone unless `text` is set. Either `onSelect` runs on
 * click, or `sidePanelId` makes the button toggle that side panel: the DMS then
 * derives the click and the engaged state from {@link useSidePanel}, and the
 * action is plain data that a universal plugin may register.
 */
export interface HeaderAction {
  id: string;
  icon: string;
  /**
   * A component drawn in place of `icon`, by the name `registerComponent` gave
   * it (resolved as a side panel's `component` is), for an icon that animates
   * or follows a state. The component is drawn once the app is mounted. `icon`
   * stays required: it is drawn on the server's first paint, while the name
   * does not resolve, while an async component loads, and when it fails to
   * load. The name is plain data, so a server still renders the action.
   */
  iconComponent?: string;
  /**
   * A visible word that turns the icon button into an outlined text button in
   * the primary colour, in capitals, solid while `isActive` holds. `icon`
   * stays required, as the mockup of the header draws it for the other
   * actions. The button reports the engaged state as `aria-current="page"`
   * rather than as a pressed toggle, and `label` stays its accessible name, so
   * it should contain `text`.
   */
  text?: string;
  /** Tooltip and accessible name: a plain literal, or an i18n key when prefixed with "$". */
  label: string;
  /** Run on click. Required unless `sidePanelId` is set, which it overrides. */
  onSelect?: () => void;
  /** The side panel this button opens and closes (see `registerSidePanel`). */
  sidePanelId?: string;
  order?: number;
  isVisible?: () => boolean;
  /**
   * Renders the button as engaged — a toggle that is currently on. Derived
   * from the side panel when `sidePanelId` is set.
   */
  isActive?: () => boolean;
}

/**
 * The action id of a page builder's header button. Core renders it on the
 * builder button rather than as one more icon, and shows no builder button
 * when no module claims it.
 */
export const BUILDER_ACTION_ID = "dms-page-builder-edit";

const HEADER_ACTIONS_STATE_KEY = "dms:header-actions";
const DEFAULT_ORDER = 100;

function actionOrder(action: HeaderAction): number {
  return action.order ?? DEFAULT_ORDER;
}

function isActionRenderable(action: HeaderAction): boolean {
  const isSelectable =
    isFunction(action.onSelect) || isString(action.sidePanelId);
  if (!isSelectable) return false;
  if (!isFunction(action.isVisible)) return true;
  return action.isVisible();
}

function useHeaderActionState() {
  return useDmsState<HeaderAction[]>(HEADER_ACTIONS_STATE_KEY, () => []);
}

/**
 * Registers a {@link HeaderAction}, replacing any action registered under the
 * same `id`. Call it inside the DMS app.
 */
export function registerHeaderAction(action: HeaderAction): void {
  const actions = useHeaderActionState();
  const existingIndex = actions.value.findIndex(
    (entry) => entry.id === action.id,
  );

  if (existingIndex === -1) {
    actions.value = [...actions.value, action];
    return;
  }

  const next = [...actions.value];
  next[existingIndex] = action;
  actions.value = next;
}

/** The visible header actions, sorted by `order`. Read by the header. */
export function useHeaderActions() {
  const actions = useHeaderActionState();
  const visibleActions = computed<HeaderAction[]>(() =>
    actions.value
      .filter(isActionRenderable)
      .sort((a, b) => actionOrder(a) - actionOrder(b)),
  );

  return { actions: visibleActions };
}
