import {
  type MaybeElement,
  unrefElement,
  useEventListener,
  useResizeObserver,
} from "@vueuse/core";
import {
  getCurrentInstance,
  type ComputedRef,
  type InjectionKey,
  type Ref,
  type ShallowRef,
} from "vue";
import type { JsonValue } from "#dms-core/app/types/json";
import { isObject, isString } from "#dms-core/app/utils/type-check";
import {
  resolveSidePanelWidthBounds,
  type SidePanel,
  type SidePanelWidthBounds,
  useAppSidePanels,
} from "../../../composables/useAppSidePanels";
import { SIDE_RAIL_WIDTH_VARIABLE, useSideRailWidth } from "./useSideRailWidth";

/**
 * Set to the open panel's width in px on the panel itself and on the root of
 * every frame that docks it, where {@link SIDE_PANEL_ROOM_CLASS} keeps that
 * much room free below the header from `lg`. Both cap it at 60vw.
 *
 * @internal
 */
export const SIDE_PANEL_WIDTH_VARIABLE = "--dms-side-panel-width";
/**
 * Set on `<html>` to the bottom edge of the frame's header, in px. From `lg`
 * the panel, and a module's rail, start there, so the header keeps the full
 * width of the window and never moves.
 *
 * @internal
 */
export const SIDE_PANEL_TOP_VARIABLE = "--dms-side-panel-top";
/**
 * The classes of each surface of a frame below its header: a margin on the
 * right as wide as a module's rail at any size, plus the open panel's width
 * from `lg`. A margin and not a padding, so a surface that scrolls keeps its
 * scrollbar next to the panel instead of under it.
 *
 * @internal
 */
export const SIDE_PANEL_ROOM_CLASS =
  "me-(--dms-side-rail-width,0px) lg:me-[calc(min(var(--dms-side-panel-width,0px),60vw)+var(--dms-side-rail-width,0px))]";
/** @internal */
export const SIDE_PANEL_COOKIE = "dms-side-panel";
const SIDE_PANEL_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;
const SIDE_PANEL_DRAG_WIDTH_STATE_KEY = "dms:side-panel-drag-width";
const SIDE_PANEL_SERVED_STATE_KEY = "dms:side-panel-served";

/**
 * What the DMS remembers of the side panels on this device: which one is open
 * and the width each was last given. A cookie, so the server renders the open
 * panel at its width and a reload does not move the page.
 *
 * @internal
 */
export interface SidePanelPreferences {
  openId: string | null;
  widths: Record<string, number>;
}

/** @internal */
export interface ActiveSidePanel {
  panel: ComputedRef<SidePanel | null>;
  bounds: ComputedRef<SidePanelWidthBounds | null>;
  width: ComputedRef<number>;
}

function emptyPreferences(): SidePanelPreferences {
  return { openId: null, widths: {} };
}

function readWidths(value: JsonValue | undefined): Record<string, number> {
  if (!isObject(value) || value === null) return {};
  return Object.fromEntries(
    Object.entries(value).filter((entry): entry is [string, number] =>
      Number.isFinite(entry[1]),
    ),
  );
}

/**
 * Reads the cookie value back defensively: it comes from the browser, and an
 * older or hand-edited value must not break the dashboard.
 *
 * @internal
 */
export function readSidePanelPreferences(
  value: JsonValue | SidePanelPreferences | undefined,
): SidePanelPreferences {
  if (!isObject(value) || value === null) return emptyPreferences();
  const openId = isString(value.openId) ? value.openId : null;
  return { openId, widths: readWidths(value.widths) };
}

/** @internal */
export function useSidePanelPreferences(): Ref<SidePanelPreferences> {
  return useDmsCookie<SidePanelPreferences>(SIDE_PANEL_COOKIE, {
    default: emptyPreferences,
    maxAge: SIDE_PANEL_COOKIE_MAX_AGE,
  });
}

/**
 * Opens the panel `openId`, or closes every panel with `null`. One panel is
 * open at a time, so opening one closes the other.
 *
 * @internal
 */
export function setOpenSidePanel(
  preferences: Ref<SidePanelPreferences>,
  openId: string | null,
): void {
  const current = readSidePanelPreferences(preferences.value);
  if (current.openId === openId) return;
  preferences.value = { ...current, openId };
}

/** @internal */
export function isSidePanelOpen(
  preferences: Ref<SidePanelPreferences>,
  id: string,
): boolean {
  return readSidePanelPreferences(preferences.value).openId === id;
}

/** @internal */
export function toggleSidePanel(
  preferences: Ref<SidePanelPreferences>,
  id: string,
): void {
  setOpenSidePanel(preferences, isSidePanelOpen(preferences, id) ? null : id);
}

/** @internal */
export function storeSidePanelWidth(
  preferences: Ref<SidePanelPreferences>,
  id: string,
  width: number,
): void {
  const current = readSidePanelPreferences(preferences.value);
  preferences.value = {
    ...current,
    widths: { ...current.widths, [id]: width },
  };
}

/**
 * The width of the panel being dragged, shared with the dashboard frame so the
 * page follows the handle. The cookie is written once the drag ends.
 *
 * @internal
 */
export function useSidePanelDragWidth(): Ref<number | null> {
  return useDmsState<number | null>(
    SIDE_PANEL_DRAG_WIDTH_STATE_KEY,
    () => null,
  );
}

/** @internal */
export function sidePanelWidthStyle(width: number) {
  return { [SIDE_PANEL_WIDTH_VARIABLE]: `${width}px` };
}

/** @internal */
export function clampSidePanelWidth(
  width: number,
  bounds: SidePanelWidthBounds,
): number {
  return Math.round(
    Math.min(bounds.maxWidth, Math.max(bounds.minWidth, width)),
  );
}

/**
 * The width a panel was last given, or its default, within its bounds.
 *
 * @internal
 */
export function storedSidePanelWidth(
  preferences: SidePanelPreferences,
  id: string,
  bounds: SidePanelWidthBounds,
): number {
  return clampSidePanelWidth(
    (Object.hasOwn(preferences.widths, id)
      ? preferences.widths[id]
      : undefined) ?? bounds.defaultWidth,
    bounds,
  );
}

/**
 * The side panel the dashboard shows, and its width: the open panel, if it is
 * registered and a user is signed in. Read by the panel host and by every
 * dashboard frame, which reserves that width next to the page.
 *
 * A component the browser hydrates draws the panel the server drew, as the
 * server handed it over, until its own `onMounted`, then the registry as it
 * is. The panel host is an async component and hydrates once its code
 * loaded, by which time a module may have withdrawn its panel from a client
 * plugin: reading the registry then would draw a node the server did not.
 *
 * @internal
 */
export function useActiveSidePanel(): ActiveSidePanel {
  const { panels } = useAppSidePanels();
  const preferences = useSidePanelPreferences();
  const dragWidth = useSidePanelDragWidth();
  const { loggedIn } = useDmsUserSession();
  const registered = computed(() => {
    if (!loggedIn.value) return null;
    const { openId } = readSidePanelPreferences(preferences.value);
    return panels.value.find((entry) => entry.id === openId) ?? null;
  });
  const served = useDmsState<SidePanel | null>(
    SIDE_PANEL_SERVED_STATE_KEY,
    () => registered.value,
    { transfer: true },
  );
  const instance = getCurrentInstance();
  const hydrating = ref(Boolean(instance?.vnode.el));
  if (hydrating.value) {
    onMounted(() => {
      hydrating.value = false;
    });
  }
  const panel = computed(() =>
    hydrating.value ? served.value : registered.value,
  );
  const bounds = computed(() =>
    panel.value ? resolveSidePanelWidthBounds(panel.value) : null,
  );
  const width = computed(() => {
    if (!panel.value || !bounds.value) return 0;
    if (dragWidth.value !== null) return dragWidth.value;
    const current = readSidePanelPreferences(preferences.value);
    return storedSidePanelWidth(current, panel.value.id, bounds.value);
  });
  return { panel, bounds, width };
}

/**
 * The rail width the closed panels declare: the widest, since every rail sits
 * on the same edge. An open panel's rail gives way to it.
 */
function useDeclaredRailWidth(
  open: ComputedRef<SidePanel | null>,
): ComputedRef<number> {
  const { panels } = useAppSidePanels();
  const { loggedIn } = useDmsUserSession();
  return computed(() => {
    if (!loggedIn.value) return 0;
    const closed = panels.value.filter((entry) => entry.id !== open.value?.id);
    return Math.max(0, ...closed.map((entry) => entry.railWidth ?? 0));
  });
}

/** @internal */
export interface SidePanelRoomOptions {
  /**
   * Where the panel starts from `lg` until the header is measured, as a CSS
   * length: the server renders a panel the cookie opens there.
   */
  fallbackTop: string;
}

/** @internal */
export interface SidePanelRoom {
  /**
   * The style of the frame's root: {@link SIDE_PANEL_WIDTH_VARIABLE} while a
   * panel is open, for the surfaces below the header to inherit.
   */
  vars: ComputedRef<Record<string, string>>;
  /** The template ref of the frame's header: the panel starts under its bottom edge. */
  headerRef: ShallowRef<MaybeElement>;
}

const SIDE_PANEL_HEADER_KEY: InjectionKey<ShallowRef<MaybeElement>> = Symbol(
  "dms-side-panel-header",
);

function useHeaderBottom(
  header: ShallowRef<MaybeElement>,
  fallbackTop: string,
): Readonly<Ref<string>> {
  const bottom = ref(fallbackTop);

  function measure(): void {
    const element = unrefElement(header);
    bottom.value = `${element?.getBoundingClientRect().bottom ?? 0}px`;
  }

  onMounted(measure);
  watch(header, measure, { flush: "post" });
  useResizeObserver(header, measure);
  useEventListener("resize", measure, { passive: true });
  return bottom;
}

/**
 * The room a frame keeps for the side panel, which docks below the frame's
 * header so the header keeps the full width. The frame puts `vars` on its
 * root, binds `headerRef` to its header, and gives
 * {@link SIDE_PANEL_ROOM_CLASS} to each surface below the header.
 *
 * `<html>` carries what the panel and a module's rail read outside the frame:
 * {@link SIDE_PANEL_TOP_VARIABLE}, `fallbackTop` on the server and then the
 * header's bottom edge, `0px` once the frame mounted with no header, and
 * {@link SIDE_RAIL_WIDTH_VARIABLE}, the declared width until a rail is drawn.
 *
 * @internal
 */
export function useSidePanelRoom(options: SidePanelRoomOptions): SidePanelRoom {
  const { panel, width } = useActiveSidePanel();
  const declaredRailWidth = useDeclaredRailWidth(panel);
  const railWidth = useSideRailWidth(() => declaredRailWidth.value);
  const headerRef = shallowRef<MaybeElement>(null);
  provide(SIDE_PANEL_HEADER_KEY, headerRef);
  const top = useHeaderBottom(headerRef, options.fallbackTop);
  useHead({
    htmlAttrs: {
      style: computed(() => ({
        [SIDE_PANEL_TOP_VARIABLE]: top.value,
        [SIDE_RAIL_WIDTH_VARIABLE]: `${railWidth.value}px`,
      })),
    },
  });
  const vars = computed(() =>
    panel.value ? sidePanelWidthStyle(width.value) : {},
  );
  return { vars, headerRef };
}

/**
 * The header ref of the frame around the caller, for a header the frame's
 * page draws rather than the frame itself. Outside a frame it is a ref
 * nothing reads.
 *
 * @internal
 */
export function useSidePanelHeaderRef(): ShallowRef<MaybeElement> {
  return inject(
    SIDE_PANEL_HEADER_KEY,
    () => shallowRef<MaybeElement>(null),
    true,
  );
}
