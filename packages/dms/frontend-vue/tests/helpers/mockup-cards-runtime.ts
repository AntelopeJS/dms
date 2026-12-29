import "./table-runtime";
import {
  createApp,
  createSSRApp,
  defineComponent,
  h,
  nextTick,
  reactive,
  type App,
  type Component,
  type FunctionalComponent,
  type Ref,
} from "vue";
import { renderToString } from "vue/server-renderer";
import { createI18n } from "vue-i18n";
import { afterEach, beforeEach, vi } from "vitest";
import core from "../../layers/dms-core/app/entries/i18n/locales/core-en-GB.json";
import ui from "../../layers/dms-ui/app/entries/i18n/locales/ui-en-GB.json";
import {
  ASSISTANT_ACTIONS_KEY,
  ASSISTANT_SIGN_IN_KEY,
} from "../../layers/dms-ui/app/entries/composables/block-preview/useAssistantActions";
import type { FetchOptions } from "./fake-builder";
import { stubDmsState } from "./dms-state-stub";
import { stubObservers } from "./fake-observers";
import { MOCKUP_UI_STUBS } from "./mockup-ui-stubs";

const { default: MockupCards } =
  await import("../../layers/dms-ui/app/entries/mockups/MockupCards");
const { default: MockupNew } =
  await import("../../layers/dms-ui/app/entries/mockups/MockupNew");

/** The language the cards' dashboard is in. */
export const LOCALE = "en";

export const en = { ...core, ...ui, dms: { ...core.dms, ...ui.dms } };

export const i18n = createI18n({
  legacy: false,
  locale: LOCALE,
  fallbackLocale: LOCALE,
  messages: { en, fr: {} },
});

export const NOW = new Date("2026-11-13T12:30:00.000Z");
export const UPDATED = "2026-11-13T10:00:00.000Z";
export const CAPTURED = "2026-11-13T11:00:00.000Z";

/** An image the server judges current, drawn in the dashboard's language: a card that has one in each scheme is redrawn in neither. */
export function currentImage(capturedAt = CAPTURED) {
  return { capturedAt, isCurrent: true, locale: LOCALE };
}
const currentImages = { light: currentImage(), dark: currentImage() };

export const built = {
  name: "bike-rental",
  title: "Bike rental",
  pages: 2,
  openComments: 0,
  source: "claude-code",
  updatedAt: UPDATED,
  captures: currentImages,
  status: "built",
  builtAt: UPDATED,
  builtPages: [
    { path: "/bikes", title: "Bikes" },
    { path: "/bikes/new", title: "/bikes/new" },
  ],
  relatedPages: [],
};

export const partial = {
  ...built,
  name: "bike-partial",
  title: "Bike partial",
  pages: 5,
};

export const draft = {
  name: "stations-map",
  pages: 1,
  openComments: 2,
  source: "chat",
  updatedAt: UPDATED,
  captures: currentImages,
  status: "draft",
  relatedPages: [],
};

export const bare = {
  name: "staff-planning",
  title: "Staff planning",
  pages: 2,
  openComments: 0,
  updatedAt: UPDATED,
  captures: currentImages,
  status: "draft",
  relatedPages: [],
};

const DmsLink = defineComponent({
  props: { to: String },
  setup:
    (props, { slots, attrs }) =>
    () =>
      h("a", { ...attrs, href: props.to }, slots.default?.()),
});

const DmsCardPanel = defineComponent({
  props: { as: { type: String, default: "div" } },
  setup:
    (props, { slots, attrs }) =>
    () =>
      h(props.as, attrs, slots.default?.()),
});

const DmsStatusPill = defineComponent({
  props: { tone: String, label: String },
  setup:
    (props, { attrs }) =>
    () =>
      h("span", { ...attrs, "data-color": props.tone }, props.label),
});

const UBadge = defineComponent({
  props: { color: String },
  setup:
    (props, { slots, attrs }) =>
    () =>
      h("span", { ...attrs, "data-color": props.color }, slots.default?.()),
});

/** Draws what `UDropdownMenu` would, flat: every item of every group a button. */
const UDropdownMenu: FunctionalComponent<{ items?: MenuItem[][] }> = (
  props,
  { slots },
) =>
  h("div", [
    slots.default?.(),
    h(
      "ul",
      (props.items ?? []).flat().map((item) =>
        h("li", [
          h(
            "button",
            {
              type: "button",
              "data-menu-item": item.label,
              onClick: item.onSelect,
            },
            item.label,
          ),
        ]),
      ),
    ),
  ]);

/** Draws a modal's body and footer while it is open. */
const UModal = defineComponent({
  props: { open: Boolean, title: String },
  setup:
    (props, { slots }) =>
    () =>
      props.open
        ? h("div", { "data-modal": props.title }, [
            slots.body?.(),
            slots.footer?.(),
          ])
        : null,
});

const UButton = defineComponent({
  props: { disabled: Boolean, color: String },
  setup:
    (props, { slots, attrs }) =>
    () =>
      h(
        "button",
        {
          type: "button",
          ...attrs,
          "data-color": props.color,
          disabled: props.disabled,
        },
        slots.default?.(),
      ),
});

const UInput = defineComponent({
  props: { modelValue: String },
  emits: ["update:modelValue"],
  setup:
    (props, { emit, attrs }) =>
    () =>
      h("input", {
        ...attrs,
        value: props.modelValue,
        onInput: (event: Event) => {
          if (event.target instanceof HTMLInputElement) {
            emit("update:modelValue", event.target.value);
          }
        },
      }),
});

const UFormField = defineComponent({
  props: { error: [String, Boolean] },
  setup:
    (props, { slots }) =>
    () =>
      h("div", [slots.default?.(), props.error ? h("p", props.error) : null]),
});

/** Draws a checkbox as a native one that reports what it was set to. */
const UCheckbox = defineComponent({
  inheritAttrs: false,
  props: { modelValue: Boolean, label: String },
  emits: ["update:modelValue"],
  setup:
    (props, { emit, attrs }) =>
    () =>
      h("label", [
        h("input", {
          ...attrs,
          type: "checkbox",
          checked: props.modelValue,
          onChange: (event: Event) => {
            if (event.target instanceof HTMLInputElement) {
              emit("update:modelValue", event.target.checked);
            }
          },
        }),
        props.label,
      ]),
});

/** Draws a radio group as one button per item. */
const URadioGroup = defineComponent({
  inheritAttrs: false,
  props: {
    items: { type: Array<{ label: string; value: string }>, default: () => [] },
  },
  emits: ["update:modelValue"],
  setup:
    (props, { emit, attrs }) =>
    () =>
      h(
        "div",
        attrs,
        props.items.map((item) =>
          h(
            "button",
            {
              type: "button",
              "data-radio": item.value,
              onClick: () => emit("update:modelValue", item.value),
            },
            item.label,
          ),
        ),
      ),
});

interface MenuItem {
  label: string;
  onSelect: () => void;
}

let app: App | undefined;
let host: HTMLElement | undefined;

export const authFetch =
  vi.fn<(url: string, options?: FetchOptions) => Promise<object>>();
export const navigateTo = vi.fn();
export const replaceRoute =
  vi.fn<
    (target: { path?: string; query: Record<string, string> }) => Promise<void>
  >();
export const startConversation =
  vi.fn<(prompt: string, options?: { send?: boolean }) => void>();
export const refresh = vi.fn();
export const addToast = vi.fn();
export const presentError = vi.fn();
/** The app state `useDmsState` keeps: what a page offers the viewer stays here. */
export const dmsState = new Map<string, Ref<unknown>>();

/** What the confirm modal does once the user confirms: awaits `onConfirm`. */
async function acceptingConfirm(options: {
  title?: string;
  onConfirm?: () => Promise<void>;
}): Promise<boolean> {
  await options.onConfirm?.();
  return true;
}
export const confirm = vi.fn(acceptingConfirm);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  stubObservers();
  refresh.mockReset();
  addToast.mockReset();
  presentError.mockReset();
  confirm.mockReset();
  dmsState.clear();
  stubDmsState(dmsState);
  vi.stubGlobal("useConfirm", () => ({ confirm }));
  vi.stubGlobal("useToast", () => ({ add: addToast }));
  authFetch.mockReset();
  authFetch.mockResolvedValue({ pages: [] });
  vi.stubGlobal("useI18n", () => i18n.global);
  vi.stubGlobal("useAuthFetch", () => ({ $authFetch: authFetch }));
  vi.stubGlobal("useApiErrorPresenter", () => ({ presentError }));
  navigateTo.mockReset();
  replaceRoute.mockReset();
  startConversation.mockReset();
  vi.stubGlobal("useDmsRouter", () => ({
    push: navigateTo,
    replace: replaceRoute,
  }));
  vi.stubGlobal("useDmsRuntimeConfig", () => ({
    public: { dms: { baseURL: "http://backend" } },
  }));
});

afterEach(() => {
  app?.unmount();
  host?.remove();
  app = undefined;
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** What a mount is given besides the mockups. */
export interface CardsOptions {
  /** The assistant the tab has: provided under its public key, as dms-assistant does. Absent, the tab has none. */
  assistant?: { isAvailable: boolean };
  /** The "connect the assistant" block dms-assistant provides under its public key. Absent, the module has none. */
  signIn?: Component;
  /** The address's query, as the router reads it. A replace of the address changes it. */
  query?: Record<string, string>;
}

/** An assistant that runs in the tab and records the conversations it is told to start. */
export const availableAssistant = () => ({
  isAvailable: true,
  startConversation,
});

async function mountApp(
  component: Component,
  props: { context?: object },
  options: CardsOptions,
): Promise<HTMLElement> {
  host = document.createElement("div");
  document.body.append(host);
  const route = reactive({ query: { ...options.query } });
  replaceRoute.mockImplementation(async (target) => {
    route.query = target.query;
  });
  vi.stubGlobal("useDmsRoute", () => route);
  app = withComponents(createApp(component, props), options);
  app.mount(host);
  await nextTick();
  return host;
}

function withComponents(target: App, options: CardsOptions): App {
  const app = target;
  if (options.assistant) app.provide(ASSISTANT_ACTIONS_KEY, options.assistant);
  if (options.signIn) app.provide(ASSISTANT_SIGN_IN_KEY, options.signIn);
  app.component("UTextarea", MOCKUP_UI_STUBS.UTextarea);
  app.component("USelect", MOCKUP_UI_STUBS.USelect);
  app.component("UCheckbox", UCheckbox);
  app.component("URadioGroup", URadioGroup);
  app.component("DmsLink", DmsLink);
  app.component("UBadge", UBadge);
  app.component("DmsCardPanel", DmsCardPanel);
  app.component("DmsStatusPill", DmsStatusPill);
  app.component("UButton", UButton);
  app.component("UDropdownMenu", UDropdownMenu);
  app.component("UModal", UModal);
  app.component("UInput", UInput);
  app.component("UFormField", UFormField);
  app.component("USkeleton", defineComponent({ setup: () => () => h("i") }));
  app.component("UIcon", defineComponent({ setup: () => () => h("i") }));
  return app;
}

/** Renders the cards of `items` as the server does, where there is no `document`. */
export async function renderCardsOnServer(items: unknown[]): Promise<string> {
  vi.stubGlobal("useDmsRoute", () => reactive({ query: {} }));
  const app = withComponents(
    createSSRApp(MockupCards, {
      context: { items, firstPageLoading: false, refresh },
    }),
    {},
  );
  vi.stubGlobal("document", undefined);
  try {
    return await renderToString(app);
  } finally {
    vi.unstubAllGlobals();
  }
}

export function mountCards(
  items: unknown[],
  context: { firstPageLoading?: boolean } = {},
  options: CardsOptions = {},
): Promise<HTMLElement> {
  return mountApp(
    MockupCards,
    { context: { items, firstPageLoading: false, refresh, ...context } },
    options,
  );
}

/** Mounts the New mockup page, as the router would at `/studio/new`. */
export function mountNewPage(options: CardsOptions = {}): Promise<HTMLElement> {
  return mountApp(MockupNew, {}, options);
}

export const card = (root: HTMLElement, name: string) => {
  const found = root.querySelector(`[data-dms-mockup-card="${name}"]`);
  if (!(found instanceof HTMLElement)) throw new Error(`no card for ${name}`);
  return found;
};

export const text = (root: ParentNode, selector: string) =>
  root.querySelector(selector)?.textContent?.replace(/\s+/g, " ").trim();

export const menuItem = (root: ParentNode, label: string): HTMLElement => {
  const found = root.querySelector(`[data-menu-item="${label}"]`);
  if (!(found instanceof HTMLElement)) throw new Error(`no item ${label}`);
  return found;
};

export const click = async (element: Element) => {
  element.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  await nextTick();
};

const NEW_FILE_INPUT = "[data-dms-mockup-new-dropzone] input[type=file]";

export async function type(
  root: HTMLElement,
  selector: string,
  value: string,
): Promise<void> {
  const field = root.querySelector(selector);
  if (!(
    field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement
  )) {
    throw new TypeError(`no field ${selector}`);
  }
  field.value = value;
  field.dispatchEvent(new Event("input"));
  await nextTick();
}

export async function attach(root: HTMLElement, files: File[]): Promise<void> {
  const input = root.querySelector(NEW_FILE_INPUT);
  if (!(input instanceof HTMLInputElement)) throw new Error("no file input");
  Object.defineProperty(input, "files", { value: files, configurable: true });
  input.dispatchEvent(new Event("change"));
  await nextTick();
}

/** Takes the mounted cards off the page, as a test that mounts a second state does. */
export function unmountCards(): void {
  app?.unmount();
  host?.remove();
  app = undefined;
}
