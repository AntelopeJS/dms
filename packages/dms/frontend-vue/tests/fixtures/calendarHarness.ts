import "../helpers/vue-globals";
import {
  createApp,
  defineComponent,
  h,
  markRaw,
  nextTick,
  provide,
  reactive,
  ref,
  type App,
  type Component,
} from "vue";
import { afterEach, beforeEach, vi } from "vitest";
import { registerDmsComponent } from "#dms/frontend-module";
import {
  installBlockNetwork,
  provideBlockRuntime,
} from "../helpers/block-network-runtime";
import {
  DMS_STAND_INS,
  UButton,
  UFormField,
  UInput,
  UPopover,
  USelectMenu,
  slotStubsOf,
} from "./calendarStandIns";
import type { CalendarRoute } from "./calendarRoute";
import { DMS_CONTAINER_KEY } from "../../layers/dms-ui/app/entries/composables/containers/context";
import { provideBlockFillsHeight } from "../../layers/dms-ui/app/composables/layout/useBlockFillsHeight";
import type { CalendarPropsSerialized } from "../../layers/dms-ui/app/types/calendar.generated";
import type { ConfirmOptions } from "../../layers/dms-ui/app/composables/confirm/types";
import type {
  ContainerOptions,
  ContainerPatch,
} from "../../layers/dms-ui/app/composables/containers/types";

const { default: CalendarBlock } =
  await import("../../layers/dms-ui/app/components/blocks/CalendarBlock.vue");
const { default: SaveBar } =
  await import("../../layers/dms-ui/app/components/save-bar/SaveBar.vue");
const { formatDuration, readTimeSpan } =
  await import("../../layers/dms-core/app/utils/formatter");
const { defineShortcuts } =
  await import("@nuxt/ui/runtime/composables/defineShortcuts.js");
const { interpolateUrl } =
  await import("../../layers/dms-core/app/utils/url-interpolation");

for (const [name, component] of Object.entries<Component>(DMS_STAND_INS))
  registerDmsComponent(name, component);

export const COMPONENT_ID = "team";

/** A drawer or a modal the block opened, and what it did to it since. */
export interface OpenedContainer {
  kind: "drawer" | "modal";
  props: ContainerProps;
  /** What the block patched the open container with. */
  patches: ContainerPatch[];
}

/** The props of a drawer or a modal the block opened. */
type ContainerProps = ConfirmOptions &
  Partial<ContainerOptions> & { size?: string };

/** What the overlay recorded, and what it answers. */
export interface Overlay {
  confirms: ConfirmOptions[];
  modals: number;
  drawers: number;
  /** Each drawer and modal opened, in order. */
  opened: OpenedContainer[];
  /** The title of each drawer and modal opened. */
  titles: string[];
  /** What the next question answers. */
  confirmAnswer: boolean;
  /** What a modal answers: the scope a recurring change applies to. */
  scopeAnswer: "occurrence" | "series" | undefined;
}

/** A toast the block raised. */
export interface Toast {
  title?: string;
  description?: string;
  color?: string;
  actions?: Array<{ label: string; onClick: () => void }>;
}

/** What a test reads and drives of the mounted block. */
export interface MountedCalendar {
  el: HTMLElement;
  route: CalendarRoute;
  overlay: Overlay;
  toasts: Toast[];
  /** The page's URL query now: what the block reads, the router rewrites and a link adds to. */
  query: () => Record<string, string>;
  /** A link of the page to itself: the router adds these keys to the query. */
  followLink: (keys: Record<string, string>) => Promise<void>;
  /** The queries the block asked the router to replace the page's with. */
  replaced: Array<Record<string, string>>;
  /** Takes the block off the page, as leaving it does. */
  unmount: () => void;
  /** Lets the reads and writes the block has under way finish. */
  settle: () => Promise<void>;
}

/** Where the block is mounted. */
export interface CalendarPlace {
  /** The block's container is this wide, in pixels. */
  width?: number;
  /** Its page gives it the height left. */
  fillsHeight?: boolean;
  /** Inside a drawer or a modal body. */
  container?: boolean;
  /** The page's URL query (`team.view`, `team.date`...) the block reads its state from. */
  query?: Record<string, string>;
  /** Draws the content of every event's tooltip, as an open tooltip does. */
  tooltips?: boolean;
}

const mounted: Array<{ app: App; el: HTMLElement }> = [];
const width = { current: 1200 };
const overlay: Overlay = {
  confirms: [],
  modals: 0,
  drawers: 0,
  opened: [],
  titles: [],
  confirmAnswer: true,
  scopeAnswer: undefined,
};
const toasts: Toast[] = [];

/** The state every test of a file starts from, and the unmounting after it. */
export function useCalendarHarness(): void {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-26T08:00:00Z"));
    overlay.confirms.length = 0;
    overlay.modals = 0;
    overlay.drawers = 0;
    overlay.opened.length = 0;
    overlay.titles.length = 0;
    overlay.confirmAnswer = true;
    overlay.scopeAnswer = undefined;
    toasts.length = 0;
    width.current = 1200;
  });
  afterEach(() => {
    for (const { app, el } of mounted.splice(0)) {
      app.unmount();
      el.remove();
    }
    vi.unstubAllGlobals();
    vi.useRealTimers();
    window.history.replaceState({}, "", "/");
  });
}

const BLOCK_HEIGHT = 600;

class FixedWidthObserver {
  constructor(private readonly callback: ResizeObserverCallback) {}
  observe(target: Element): void {
    queueMicrotask(() =>
      this.callback(
        [
          {
            target,
            contentRect: new DOMRect(0, 0, width.current, BLOCK_HEIGHT),
            borderBoxSize: [],
            contentBoxSize: [
              { inlineSize: width.current, blockSize: BLOCK_HEIGHT },
            ],
            devicePixelContentBoxSize: [],
          },
        ],
        this,
      ),
    );
  }
  unobserve(): void {}
  disconnect(): void {}
}

const words = (key: string, params: Record<string, string | number> = {}) =>
  Object.keys(params).length === 0 ? key : `${key} ${JSON.stringify(params)}`;

/** The question of a recurring change's scope is the one container that answers at once, and the only one whose body is given a `kind`. Every other one stays open until it is closed. */
function recordingOverlay() {
  return {
    create: (
      component: { __name?: string },
      setup: { props: ContainerProps },
    ) => {
      const patches: ContainerPatch[] = [];
      const closed = Promise.withResolvers<undefined>();
      return {
        open: async () => {
          const name = component.__name ?? "";
          if (name.includes("Confirm")) {
            overlay.confirms.push(setup.props);
            return overlay.confirmAnswer;
          }
          overlay.titles.push(setup.props.title ?? "");
          const kind = name.includes("Drawer") ? "drawer" : "modal";
          overlay.opened.push({ kind, props: setup.props, patches });
          if (kind === "drawer") overlay.drawers += 1;
          else overlay.modals += 1;
          if (setup.props.componentOptions?.kind !== undefined)
            return overlay.scopeAnswer;
          return closed.promise;
        },
        close: () => closed.resolve(undefined),
        patch: (patch: ContainerPatch) => {
          patches.push(patch);
        },
      };
    },
  };
}

/** Gives an app the DMS runtime and the components the calendar draws with. */
async function installCalendarApp(app: App, tooltips = false): Promise<void> {
  await provideBlockRuntime(app);
  for (const [name, stub] of slotStubsOf(tooltips)) app.component(name, stub);
  app.component("DmsSaveBar", SaveBar);
  app.component("UButton", UButton);
  app.component("UInput", UInput);
  app.component("UFormField", UFormField);
  app.component("UPopover", UPopover);
  app.component("USelectMenu", USelectMenu);
  app.component("USelect", USelectMenu);
}

/**
 * Draws the body of a drawer or a modal the block opened, as the container
 * would: the overlay of the tests only records it.
 */
export async function renderOpenedBody(
  opened: OpenedContainer,
): Promise<HTMLElement> {
  const { component, componentOptions } = opened.props;
  if (!component) throw new Error("The container has no body.");
  const el = document.createElement("div");
  document.body.append(el);
  const app = createApp({ render: () => h(component, componentOptions) });
  await installCalendarApp(app);
  app.mount(el);
  mounted.push({ app, el });
  await settle();
  return el;
}

/** Mounts the block with `options`, reading and writing through `route`. Its `source` and `time` fall back on the harness's route, zone and week start. */
export async function mountCalendar(
  route: CalendarRoute,
  options: CalendarPropsSerialized = {},
  place: CalendarPlace = {},
): Promise<MountedCalendar> {
  width.current = place.width ?? 1200;
  await installBlockNetwork(route.fetch);
  const page = reactive<{ query: Record<string, string> }>({
    query: { ...place.query },
  });
  const replaced: Array<Record<string, string>> = [];
  vi.stubGlobal("useDmsRoute", () => ({
    path: "/calendar",
    fullPath: "/calendar",
    get query() {
      return page.query;
    },
    params: {},
  }));
  vi.stubGlobal("useDmsRouter", () => ({
    replace: async (target: { query: Record<string, string> }) => {
      replaced.push({ ...target.query });
      page.query = { ...target.query };
    },
  }));
  vi.stubGlobal("useI18n", () => ({
    locale: ref("en-GB"),
    t: words,
    te: () => true,
  }));
  vi.stubGlobal("useToast", () => ({
    add: (toast: Toast) => {
      toasts.push(toast);
      return { id: toasts.length };
    },
    remove: () => undefined,
  }));
  vi.stubGlobal("ResizeObserver", FixedWidthObserver);
  vi.stubGlobal("CSS", { escape: (v: string) => v.replace(/[^\w-]/g, "\\$&") });
  vi.stubGlobal("formatDuration", formatDuration);
  vi.stubGlobal("readTimeSpan", readTimeSpan);
  vi.stubGlobal("markRaw", markRaw);
  vi.stubGlobal("useOverlay", recordingOverlay);
  vi.stubGlobal("defineShortcuts", defineShortcuts);
  vi.stubGlobal("interpolateUrl", interpolateUrl);

  const el = document.createElement("div");
  document.body.append(el);
  const root = defineComponent({
    setup() {
      provideBlockFillsHeight(ref(place.fillsHeight === true));
      if (place.container)
        provide(DMS_CONTAINER_KEY, { id: "container", close: async () => {} });
      return () =>
        h(CalendarBlock, {
          componentId: COMPONENT_ID,
          pageId: "calendar-page",
          ...options,
          source: {
            fetchUrl: "/api/calendar",
            saveUrl: "/api/calendar/save",
            ...options.source,
          },
          time: {
            zone: "Europe/Brussels",
            weekStartsOn: 1,
            ...options.time,
          },
        });
    },
  });
  const app = createApp(root);
  await installCalendarApp(app, place.tooltips === true);
  app.mount(el);
  mounted.push({ app, el });
  await settle();
  const unmount = () => {
    app.unmount();
    el.remove();
    mounted.splice(
      mounted.findIndex((entry) => entry.app === app),
      1,
    );
  };
  const followLink = async (keys: Record<string, string>) => {
    page.query = { ...page.query, ...keys };
    await settle();
  };
  return {
    el,
    route,
    overlay,
    toasts,
    query: () => ({ ...page.query }),
    followLink,
    replaced,
    unmount,
    settle,
  };
}

/** Lets the promises and the timers the block started run. */
export async function settle(rounds = 10): Promise<void> {
  for (let round = 0; round < rounds; round++) {
    await nextTick();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

/** The elements of a selector. */
export const all = (el: ParentNode, selector: string) => [
  ...el.querySelectorAll<HTMLElement>(selector),
];

/** The `nth` input of a field of the open form; the test fails where there is none. */
export function fieldInput(
  el: ParentNode,
  field: string,
  nth = 0,
): HTMLInputElement {
  const input = all(one(el, `[data-form-field=${field}]`), "input")[nth];
  if (!(input instanceof HTMLInputElement))
    throw new Error(`The ${field} field has no input ${nth}.`);
  return input;
}

/** What the `nth` input of a field of the open form shows. */
export const fieldValue = (el: ParentNode, field: string, nth = 0): string =>
  fieldInput(el, field, nth).value;

/** The first element of a selector; the test fails where it is missing. */
export function one(el: ParentNode, selector: string): HTMLElement {
  const found = el.querySelector<HTMLElement>(selector);
  if (!found) throw new Error(`Nothing matches ${selector}.`);
  return found;
}

/** The button whose text or accessible name is `label`. */
export function buttonLabelled(el: ParentNode, label: string): HTMLElement {
  const found = all(el, "button").find(
    (button) =>
      button.textContent.trim() === label ||
      button.getAttribute("aria-label") === label,
  );
  if (!found) throw new Error(`No button is labelled ${label}.`);
  return found;
}

/** The chips of an event, by a text they show. */
export const chipsOf = (el: ParentNode, text: string) =>
  all(el, "[data-calendar-occurrence]").filter((chip) =>
    chip.textContent.includes(text),
  );

class TestPointerEvent extends MouseEvent {
  readonly pointerId = 1;
  readonly pointerType = "mouse";
  constructor(type: string, init: MouseEventInit) {
    super(type, { bubbles: true, cancelable: true, buttons: 1, ...init });
  }
}

interface Point {
  x: number;
  y: number;
}

/** A pointer event of the mouse's primary button, at a point (`buttons` 0 for a release). */
export const pointerAt = (type: string, point: Point, buttons = 1) =>
  new TestPointerEvent(type, {
    clientX: point.x,
    clientY: point.y,
    buttons,
  });

/** Presses on `target` at `from`, moves past the drag threshold to `to`, releases there. */
export async function dragThrough(
  target: Element,
  from: Point,
  to: Point,
): Promise<void> {
  target.dispatchEvent(pointerAt("pointerdown", from));
  window.dispatchEvent(pointerAt("pointermove", { x: from.x, y: from.y + 8 }));
  window.dispatchEvent(pointerAt("pointermove", to));
  window.dispatchEvent(pointerAt("pointerup", to, 0));
  await settle();
}

const rectangle = (left: number, top: number, w: number, h: number) =>
  ({
    left,
    top,
    width: w,
    height: h,
    right: left + w,
    bottom: top + h,
    x: left,
    y: top,
    toJSON: () => ({}),
  }) satisfies DOMRect;

/** The geometry of a time grid: `width` pixels wide, `hourHeight` pixels an hour, from the page's corner. */
export function stubGridGeometry(
  el: HTMLElement,
  geometry = { width: 1056, hourHeight: 48 },
): void {
  const box = rectangle(0, 0, geometry.width, geometry.hourHeight * 24);
  const body = one(el, "[data-calendar-grid-body]");
  body.getBoundingClientRect = () => box;
  const scroller = body.parentElement?.parentElement;
  if (scroller) scroller.getBoundingClientRect = () => box;
}

const GUTTER = 56;
const GRID = { width: 1056, hourHeight: 48 };

/** The point of a grid of `columns` columns at `minutes` into its `index`th column (0 is the first). */
export function gridPoint(
  columns: number,
  index: number,
  minutes: number,
): Point {
  const column = (GRID.width - GUTTER) / columns;
  return {
    x: GUTTER + column * (index + 0.5),
    y: (minutes / 60) * GRID.hourHeight,
  };
}

/** The point of a week grid at `minutes` into the `day`th column (0 is Monday). */
export function weekPoint(day: number, minutes: number): Point {
  return gridPoint(7, day, minutes);
}

/** A click on `target` at a point. */
export async function clickAt(target: Element, point: Point): Promise<void> {
  target.dispatchEvent(
    new MouseEvent("click", {
      bubbles: true,
      cancelable: true,
      clientX: point.x,
      clientY: point.y,
    }),
  );
  await settle();
}

/** Types `text` into an input and blurs it, as a reader would. */
export async function typeInto(
  input: HTMLElement,
  text: string,
): Promise<void> {
  if (!(input instanceof HTMLInputElement))
    throw new Error("A text can be typed into an input only.");
  input.value = text;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("blur"));
  await settle();
}

/** Submits the form of the open details. */
export async function submitForm(el: ParentNode): Promise<void> {
  one(el, "[data-calendar-event-form]").dispatchEvent(
    new Event("submit", { bubbles: true, cancelable: true }),
  );
  await settle();
}

/** The toast that offers the button `label`. */
export function toastOffering(label: string): Toast {
  const found = toasts.find((toast) =>
    toast.actions?.some((action) => action.label === label),
  );
  if (!found) throw new Error(`No toast offers ${label}.`);
  return found;
}

/** Presses the button `label` of a toast. */
export async function pressToast(toast: Toast, label: string): Promise<void> {
  const action = toast.actions?.find((candidate) => candidate.label === label);
  if (!action) throw new Error(`The toast has no ${label} button.`);
  action.onClick();
  await settle();
}

/**
 * A key pressed on `target` (the page by default), with the modifiers it is
 * pressed with. Returns whether the key was left alone: `false` when a
 * shortcut took it.
 */
export function onePress(
  key: string,
  target: Element = document.body,
  modifiers: Pick<KeyboardEventInit, "shiftKey"> = {},
): boolean {
  return target.dispatchEvent(
    new KeyboardEvent("keydown", {
      key,
      bubbles: true,
      cancelable: true,
      ...modifiers,
    }),
  );
}

const TIMELINE_NAME_WIDTH = 200;
const TIMELINE_TRACK_WIDTH = 1000;
const TIMELINE_ROW_HEIGHT = 44;
const TIMELINE_GROUP_HEIGHT = 32;

/** The geometry of a timeline: the resource column, then a track 1000 pixels wide, from the page's corner. */
export function stubTimelineGeometry(el: HTMLElement, height = 600): void {
  const box = rectangle(
    0,
    0,
    TIMELINE_NAME_WIDTH + TIMELINE_TRACK_WIDTH,
    height,
  );
  const body = one(el, "[data-calendar-timeline-body]");
  body.getBoundingClientRect = () => box;
  const scroller = body.parentElement?.parentElement;
  if (scroller) scroller.getBoundingClientRect = () => box;
}

/**
 * The point of a timeline row, `share` of the way into the `column`th of
 * `columns` columns. `resourceRows` rows of one lane and `groupRows` group
 * headers lie above it.
 */
export function timelinePoint(
  columns: number,
  column: number,
  share: number,
  rows: { resourceRows: number; groupRows?: number },
): Point {
  return {
    x:
      TIMELINE_NAME_WIDTH + (TIMELINE_TRACK_WIDTH * (column + share)) / columns,
    y:
      rows.resourceRows * TIMELINE_ROW_HEIGHT +
      (rows.groupRows ?? 0) * TIMELINE_GROUP_HEIGHT +
      TIMELINE_ROW_HEIGHT / 2,
  };
}
