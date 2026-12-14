// @vitest-environment jsdom
import {
  computed,
  createApp,
  defineComponent,
  h,
  nextTick,
  onMounted,
  ref,
  type App,
  type Component,
  type FunctionalComponent,
  type Ref,
} from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AppWidgetsDock from "../layers/dms-layout/app/components/AppWidgetsDock.vue";
import { useAppWidgets } from "../layers/dms-layout/app/composables/useAppWidgets";
import { registerHeaderAction } from "../layers/dms-layout/app/composables/useHeaderActions";
import PreviewTopBar from "../layers/dms-layout/app/entries/components/layout/PreviewTopBar";
import type {
  PreviewNavigation,
  PreviewOutboundMessage,
} from "../layers/dms-ui/app/entries/utils/blockPreview";
import { stubDmsState } from "./helpers/dms-state-stub";

const state = new Map<string, Ref<unknown>>();
const parentWindow = {
  postMessage: vi.fn<(message: PreviewOutboundMessage) => void>(),
};
let app: App | undefined;
let host: HTMLElement;

const UIcon: FunctionalComponent<{ name?: string }> = (props) =>
  h("i", { "data-icon": props.name });
UIcon.props = ["name"];

const UButton: FunctionalComponent<{ icon?: string }> = (
  props,
  { attrs, slots },
) =>
  h(
    "button",
    { ...attrs, type: "button", "data-icon": props.icon },
    slots.default?.(),
  );
UButton.props = ["icon"];

/** Nuxt UI's tooltip as its trigger and the text it would show. */
const UTooltip: FunctionalComponent<{ text?: string }> = (props, { slots }) =>
  h("span", { "data-tooltip": props.text }, slots.default?.());
UTooltip.props = ["text"];

/** Nuxt UI's popover: a click on its trigger opens it (or reports it, when `open` is controlled), and its content is drawn only while open. */
const UPopover = defineComponent({
  props: { open: { type: Boolean, default: undefined } },
  emits: ["update:open"],
  setup(props, { slots, emit }) {
    const own = ref(false);
    const isOpen = computed(() => props.open ?? own.value);
    function toggle(): void {
      own.value = !isOpen.value;
      emit("update:open", own.value);
    }
    return () =>
      h("div", { "data-popover-root": "" }, [
        h("span", { onClick: toggle }, slots.default?.()),
        isOpen.value
          ? h("div", { "data-popover": "" }, slots.content?.())
          : null,
      ]);
  },
});

const UDashboardNavbar = defineComponent({
  setup:
    (_, { slots }) =>
    () =>
      h("header", [slots.leading?.(), slots.title?.(), slots.right?.()]),
});

const UBreadcrumb: FunctionalComponent = () => h("nav");

const WidgetBody = defineComponent({
  setup: () => () => h("p", { "data-widget-body": "" }, "Registered card"),
});

function install(target: App): void {
  target.component("UIcon", UIcon);
  target.component("UButton", UButton);
  target.component("UTooltip", UTooltip);
  target.component("UPopover", UPopover);
  target.component("UDashboardNavbar", UDashboardNavbar);
  target.component("UBreadcrumb", UBreadcrumb);
  target.component("WidgetBody", WidgetBody);
}

beforeEach(() => {
  state.clear();
  state.set("dms-sidebar-open", ref(false));
  state.set("dms-sidebar-collapsed", ref(false));
  for (const [name, value] of Object.entries({
    computed,
    onMounted,
    useI18n: () => ({
      t: (key: string, params?: { label?: string }) =>
        params?.label === undefined ? key : `${key}(${params.label})`,
    }),
    useTranslation: () => ({
      processI18n: (value: string) => value.replace(/^\$/, "t:"),
    }),
    useDmsAppConfig: () => ({ ui: { icons: {} } }),
  })) {
    vi.stubGlobal(name, value);
  }
  stubDmsState(state);
  Object.defineProperty(window, "parent", {
    value: parentWindow,
    configurable: true,
  });
  parentWindow.postMessage.mockClear();
  host = document.createElement("div");
  document.body.append(host);
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  host.remove();
  Object.defineProperty(window, "parent", {
    value: window,
    configurable: true,
  });
  vi.unstubAllGlobals();
});

async function settle(): Promise<void> {
  await nextTick();
  await new Promise((resolve) => setTimeout(resolve));
  await nextTick();
}

async function mount(
  component: Component,
  props: { navigation: PreviewNavigation; title?: string },
): Promise<void> {
  app = createApp(component, props);
  install(app);
  app.mount(host);
  await settle();
}

function navigationOf(extra: Partial<PreviewNavigation>): PreviewNavigation {
  return { sections: [], ...extra };
}

const topBarButton = (id: string) =>
  host.querySelector<HTMLButtonElement>(
    `[data-dms-preview-top-bar-action="${id}"]`,
  );

/** The icons of every button the top bar draws, in document order. */
const barIcons = () =>
  [...host.querySelectorAll("button")].map((button) =>
    button.getAttribute("data-icon"),
  );

const sketchDocs = (root: ParentNode) =>
  [...root.querySelectorAll("iframe[data-dms-preview-sketch-frame]")].map(
    (frame) => frame.getAttribute("srcdoc") ?? "",
  );

const INBOX = {
  id: "inbox",
  icon: "i-ph-tray",
  label: "Inbox",
  page: "inbox-page",
  badge: 3,
};
const HELP = {
  id: "help",
  icon: "i-ph-question",
  label: "Help",
  popover: { html: "<p>Help sketch</p>", height: 120 },
};

describe("the registered header actions in the top bar of a mockup", () => {
  it("draws a header action the installed modules registered as an inert icon, and never runs its onSelect (fails when the action's click is bound, or its icon is left out)", async () => {
    const onSelect = vi.fn();
    registerHeaderAction({
      id: "dev:mockups",
      icon: "i-ph-frame-corners-light",
      label: "Mockups",
      onSelect,
    });
    await mount(PreviewTopBar, { title: "Shop", navigation: navigationOf({}) });

    const icon = host.querySelector<HTMLElement>(
      '[data-icon="i-ph-frame-corners-light"]',
    );
    expect(icon).not.toBeNull();
    expect(icon?.closest("[aria-hidden=true]")).not.toBeNull();
    icon?.click();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("draws the builder action before the others, as the header does, and drops the actions of a module the mockup lacks (fails when registration order wins, or an absent module's action is drawn)", async () => {
    registerHeaderAction({
      id: "dev:mockups",
      icon: "i-ph-one",
      label: "Mockups",
      onSelect: vi.fn(),
    });
    registerHeaderAction({
      id: "saas:invite",
      icon: "i-ph-two",
      label: "Invite",
      onSelect: vi.fn(),
    });
    registerHeaderAction({
      id: "dms-page-builder-edit",
      icon: "i-ph-three",
      label: "Edit",
      onSelect: vi.fn(),
      order: 500,
    });
    await mount(PreviewTopBar, {
      title: "Shop",
      navigation: navigationOf({ absentModules: ["saas"] }),
    });

    expect(barIcons().filter((icon) => icon?.startsWith("i-ph-t"))).toEqual([
      "i-ph-three",
    ]);
    expect(barIcons()).not.toContain("i-ph-two");
    expect(barIcons().indexOf("i-ph-three")).toBeLessThan(
      barIcons().indexOf("i-ph-one"),
    );
  });
});

describe("the spec's actions in the top bar of a mockup", () => {
  it("draws the spec's actions after the registered ones and before the lightning and the bell, each with its tooltip, its accessible name and the marks that let its click through (fails when they come first, last, or without a name)", async () => {
    registerHeaderAction({
      id: "dev:mockups",
      icon: "i-ph-real",
      label: "Mockups",
      onSelect: vi.fn(),
    });
    await mount(PreviewTopBar, {
      title: "Shop",
      navigation: navigationOf({ topBarActions: [INBOX, HELP] }),
    });

    expect(barIcons().slice(-5)).toEqual([
      "i-ph-real",
      "i-ph-tray",
      "i-ph-question",
      "i-ph-lightning-light",
      "i-ph-bell-light",
    ]);
    const inbox = topBarButton("inbox");
    expect(inbox?.getAttribute("aria-label")).toBe("Inbox");
    expect(inbox?.closest("[data-tooltip]")?.getAttribute("data-tooltip")).toBe(
      "Inbox",
    );
    expect(inbox?.hasAttribute("data-dms-preview-navigation")).toBe(true);
    expect(inbox?.closest("[aria-hidden=true]")).toBeNull();
    expect(
      topBarButton("help")?.hasAttribute("data-dms-preview-navigation"),
    ).toBe(true);
  });

  it("draws a count as the bell does, `99+` past 99, a dot for a dot, and nothing without a badge (fails when a count is drawn raw, a dot reads as a count, or every action carries a badge)", async () => {
    await mount(PreviewTopBar, {
      title: "Shop",
      navigation: navigationOf({
        topBarActions: [
          INBOX,
          {
            id: "busy",
            icon: "i-ph-fire",
            label: "Busy",
            page: "p",
            badge: 120,
          },
          {
            id: "alert",
            icon: "i-ph-bell",
            label: "Alert",
            page: "p",
            badge: "dot",
          },
          { id: "plain", icon: "i-ph-gear", label: "Plain", page: "p" },
        ],
      }),
    });

    const count = (id: string) =>
      topBarButton(id)
        ?.querySelector("[data-dms-preview-top-bar-count]")
        ?.textContent?.trim();
    expect(count("inbox")).toBe("3");
    expect(count("busy")).toBe("99+");
    expect(count("alert")).toBeUndefined();
    expect(
      topBarButton("alert")?.querySelector("[data-dms-preview-top-bar-dot]"),
    ).not.toBeNull();
    expect(topBarButton("plain")?.querySelector("span")).toBeNull();
  });

  it("opens the page a page action names when it is clicked, and no other (fails when the click posts nothing, or the action's id is posted in place of its page)", async () => {
    await mount(PreviewTopBar, {
      title: "Shop",
      navigation: navigationOf({ topBarActions: [INBOX, HELP] }),
    });

    topBarButton("inbox")?.click();

    expect(
      parentWindow.postMessage.mock.calls.map(([message]) => message),
    ).toEqual([
      expect.objectContaining({ type: "navigate", id: "inbox-page" }),
    ]);
  });

  it("opens a popover action's sketch under the button and leaves the page alone (fails when the sketch is drawn before the click, never drawn, or the click navigates)", async () => {
    await mount(PreviewTopBar, {
      title: "Shop",
      navigation: navigationOf({ topBarActions: [HELP] }),
    });
    expect(host.querySelector("[data-popover]")).toBeNull();

    topBarButton("help")?.click();
    await settle();

    const popover = host.querySelector("[data-popover]");
    expect(popover?.querySelector("[data-dms-preview-sketch]")).not.toBeNull();
    expect(sketchDocs(popover ?? host).join("")).toContain("Help sketch");
    expect(parentWindow.postMessage).not.toHaveBeenCalled();
  });
});

function widget(
  id: string,
  extra: Partial<
    Parameters<ReturnType<typeof useAppWidgets>["register"]>[0]
  > = {},
) {
  return { id, icon: "i-ph-sparkle", label: id, body: "WidgetBody", ...extra };
}

const SYNC = {
  id: "sync",
  icon: "i-ph-arrows-clockwise",
  label: "Sync status",
  html: "<p>Sync card</p>",
  height: 120,
  badge: "dot" as const,
};
const NOTES = {
  id: "notes",
  icon: "i-ph-note",
  label: "Notes",
  html: "<p>Notes card</p>",
  height: 120,
  popover: { html: "<p>Notes popover</p>", height: 200 },
};

const chipLabels = () =>
  [...host.querySelectorAll("button[title]")]
    .map((chip) => chip.getAttribute("title"))
    .filter((title) => title !== "widgets_dock.show");
const chip = (title: string) =>
  host.querySelector<HTMLButtonElement>(`button[title="${title}"]`);
const cardOf = (title: string) =>
  chip(title)?.closest(".group\\/widget")?.querySelector(".dms-widget-card");

describe("the dock of a mockup", () => {
  it("draws the spec's widgets after the registered ones, each chip named by its label (fails when the spec's come first, or a chip has no name)", async () => {
    useAppWidgets().register(widget("registered", { label: "Assistant" }));
    await mount(AppWidgetsDock, {
      navigation: navigationOf({ dockWidgets: [SYNC, NOTES] }),
    });

    expect(chipLabels()).toEqual(["Assistant", "Sync status", "Notes"]);
  });

  it("drops a registered widget of a module the mockup lacks and keeps the rest (fails when an absent module's chip is drawn, or the filter drops a module that is there)", async () => {
    const { register } = useAppWidgets();
    register(widget("saas:usage", { label: "Usage" }));
    register(widget("mailing:queue", { label: "Queue" }));
    await mount(AppWidgetsDock, {
      navigation: navigationOf({
        absentModules: ["saas"],
        dockWidgets: [SYNC],
      }),
    });

    expect(chipLabels()).toEqual(["Queue", "Sync status"]);
  });

  it("unfolds a mockup chip into a card holding its sketch, beside a registered chip's own body (fails when the card is empty, or the registered body is replaced)", async () => {
    useAppWidgets().register(widget("registered", { label: "Assistant" }));
    await mount(AppWidgetsDock, {
      navigation: navigationOf({ dockWidgets: [SYNC] }),
    });

    const card = cardOf("Sync status");
    expect(card?.querySelector("[data-dms-preview-sketch]")).not.toBeNull();
    expect(sketchDocs(card ?? host).join("")).toContain("Sync card");
    expect(card?.querySelector("[data-widget-body]")).toBeNull();
    expect(
      cardOf("Assistant")?.querySelector("[data-widget-body]"),
    ).not.toBeNull();
  });

  it("marks a mockup chip so its click gets through, names its dot, and folds the dock behind a launcher once registered and mockup chips make two (fails when the chips are not counted together, or the dot is lost)", async () => {
    useAppWidgets().register(widget("registered", { label: "Assistant" }));
    await mount(AppWidgetsDock, {
      navigation: navigationOf({ dockWidgets: [SYNC] }),
    });

    const sync = host.querySelector(
      '[aria-label="widgets_dock.attention(Sync status)"]',
    );
    expect(sync?.getAttribute("data-dms-preview-dock-widget")).toBe("sync");
    expect(sync?.hasAttribute("data-dms-preview-navigation")).toBe(true);
    expect(chip("Assistant")?.hasAttribute("data-dms-preview-navigation")).toBe(
      false,
    );
    expect(host.querySelectorAll('[data-widget-dot="chip"]')).toHaveLength(1);
    expect(host.querySelector('[data-widget-dot="launcher"]')).not.toBeNull();
  });

  it("leaves a lone registered widget unfolded, as a dock without a mockup draws it (fails when the mockup's empty list adds a launcher)", async () => {
    useAppWidgets().register(widget("registered", { label: "Assistant" }));
    await mount(AppWidgetsDock, { navigation: navigationOf({}) });

    expect(
      host.querySelector('button[aria-label="widgets_dock.show"]'),
    ).toBeNull();
    expect(chipLabels()).toEqual(["Assistant"]);
  });

  it("opens a popover widget's second sketch on a click, anchored to its chip, and keeps its card folded meanwhile (fails when the click opens nothing, shows the card sketch, or leaves the card unfolded)", async () => {
    await mount(AppWidgetsDock, {
      navigation: navigationOf({ dockWidgets: [NOTES] }),
    });
    expect(host.querySelector("[data-popover]")).toBeNull();

    chip("Notes")?.click();
    await settle();

    const popover = host.querySelector("[data-popover]");
    expect(sketchDocs(popover ?? host).join("")).toContain("Notes popover");
    expect(sketchDocs(popover ?? host).join("")).not.toContain("Notes card");
    expect(
      chip("Notes")?.closest(".group\\/widget")?.querySelector(".invisible")
        ?.className,
    ).toContain("hidden");
  });

  it("makes a chip clickable only when it has a popover (fails when every chip, or none, takes a pointer cursor)", async () => {
    await mount(AppWidgetsDock, {
      navigation: navigationOf({ dockWidgets: [SYNC, NOTES] }),
    });

    expect(chip("Notes")?.className).toContain("cursor-pointer");
    expect(chip("Sync status")?.className).toContain("cursor-default");
    chip("Sync status")?.click();
    await settle();
    expect(host.querySelector("[data-popover]")).toBeNull();
  });
});
