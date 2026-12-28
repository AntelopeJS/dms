// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  computed,
  createApp,
  defineComponent,
  h,
  nextTick,
  onMounted,
  onUnmounted,
  ref,
  watch,
  type App,
  type Ref,
} from "vue";
import NotificationPopover from "../layers/dms-layout/app/entries/components/notification/NotificationPopover";
import { useNavBadges } from "../layers/dms-ui/app/entries/composables/navigation/useNavBadges";
import { stubDmsState } from "./helpers/dms-state-stub";
import { defined } from "./helpers/defined";

const HTTP_FORBIDDEN = 403;
const UNREAD_COUNT = 4;
const NOTIFICATIONS_PAGE = "settings.user.notifications";

interface NotificationsStub {
  unreadCount: Ref<number>;
  unreadTone: Ref<string | undefined>;
  areCountsLoaded: Ref<boolean>;
  notifications: Ref<unknown[]>;
  fetchBellCounts: ReturnType<typeof vi.fn>;
  fetchNotifications: ReturnType<typeof vi.fn>;
  markAsRead: ReturnType<typeof vi.fn>;
}

const UNREAD_NOTIFICATION = {
  _id: "n1",
  userId: "u1",
  icon: "i-ph-bell",
  title: "Hello",
  description: "World",
  params: null,
  linkTo: null,
  isRead: false,
  categoryId: "system",
  subjectId: "general",
  createdAt: "2026-10-02T10:00:00.000Z",
  updatedAt: "2026-10-02T10:00:00.000Z",
};

let app: App;
let host: HTMLDivElement;
type ErrorHandler = NonNullable<App["config"]["errorHandler"]>;

let errorHandler: ReturnType<typeof vi.fn<ErrorHandler>>;
let notifications: NotificationsStub;
let state: Map<string, Ref<unknown>>;

function forbidden(): Promise<never> {
  return Promise.reject(
    Object.assign(new Error("tenant.suspended"), {
      response: { status: HTTP_FORBIDDEN },
    }),
  );
}

const Popover = defineComponent({
  props: { open: { type: Boolean, default: false } },
  emits: ["update:open"],
  setup:
    (props, { emit, slots }) =>
    () =>
      h("div", [
        h(
          "div",
          { "data-trigger": "", onClick: () => emit("update:open", true) },
          slots.default?.(),
        ),
        h("button", {
          "data-close": "",
          onClick: () => emit("update:open", false),
        }),
        props.open ? slots.content?.() : null,
      ]),
});

const Card = defineComponent({
  setup:
    (_, { slots }) =>
    () =>
      h("div", { "data-card": "" }, [slots.default?.(), slots.description?.()]),
});

const Passthrough = defineComponent({
  setup:
    (_, { slots }) =>
    () =>
      h("div", slots.default?.()),
});

function installRuntime(): void {
  Object.entries({
    ref,
    computed,
    watch,
    nextTick,
    onMounted,
    onUnmounted,
  }).forEach(([key, value]) => vi.stubGlobal(key, value));
  stubDmsState(state);
  vi.stubGlobal("useI18n", () => ({ t: (key: string) => key, locale: "en" }));
  vi.stubGlobal("useDmsUserSession", () => ({ loggedIn: ref(true) }));
  vi.stubGlobal("useTranslation", () => ({
    processI18n: (value: string) => value,
  }));
  vi.stubGlobal("useNotifications", () => ({
    ...notifications,
    hasMore: ref(false),
  }));
  vi.stubGlobal("useInfiniteScroll", () => ({
    isLoadingMore: ref(false),
    setupObserver: vi.fn(),
    disconnectObserver: vi.fn(),
  }));
  vi.stubGlobal("NotificationEvents", { NOTIFICATION_RECEIVED: "received" });
  vi.stubGlobal("FormEvents", { SUBMIT_SUCCESS: "submit-success" });
  vi.stubGlobal("navigateDms", vi.fn());
}

async function mountPopover(): Promise<void> {
  app = createApp(NotificationPopover);
  app.config.errorHandler = errorHandler;
  app.config.globalProperties.$t = (key: string) => key;
  app.component("UPopover", Popover);
  app.component("UButton", Passthrough);
  app.component("USeparator", Passthrough);
  app.component("UIcon", Passthrough);
  app.component("UCard", Card);
  app.mount(host);
  await vi.waitFor(() =>
    expect(notifications.fetchBellCounts).toHaveBeenCalled(),
  );
  await nextTick();
}

async function openPopover(): Promise<void> {
  defined(host.querySelector<HTMLElement>("[data-trigger]")).click();
  await vi.waitFor(() =>
    expect(notifications.fetchNotifications).toHaveBeenCalled(),
  );
  await nextTick();
}

async function closePopover(): Promise<void> {
  defined(host.querySelector<HTMLElement>("[data-close]")).click();
  await nextTick();
  await nextTick();
}

function badge(): HTMLElement | null {
  return host.querySelector("[data-bell-badge]");
}

function badgeText(): string {
  return badge()?.textContent?.trim() ?? "";
}

/** The badge the bell keeps on the Notifications entry of the navigation. */
function menuBadge() {
  return useNavBadges().badges.value[NOTIFICATIONS_PAGE];
}

beforeEach(() => {
  errorHandler = vi.fn<ErrorHandler>();
  state = new Map();
  notifications = {
    unreadCount: ref(0),
    unreadTone: ref(undefined),

    areCountsLoaded: ref(false),
    notifications: ref([]),
    fetchBellCounts: vi.fn(),
    fetchNotifications: vi.fn(),
    markAsRead: vi.fn(),
  };
  vi.spyOn(console, "warn").mockImplementation(() => {});
  installRuntime();
  host = document.createElement("div");
});

afterEach(() => {
  app?.unmount();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("badges every unread notification, in the tone of the most important", async () => {
  notifications.fetchBellCounts.mockImplementation(async () => {
    notifications.unreadCount.value = UNREAD_COUNT;
    notifications.unreadTone.value = "error";
  });
  await mountPopover();
  expect(badgeText()).toBe(String(UNREAD_COUNT));
  expect(defined(badge()).className).toContain(
    "bg-(--ui-color-error-500) text-(--ui-on-error)",
  );
});

it("shows the same count and tone as the Notifications entry", async () => {
  notifications.fetchBellCounts.mockImplementation(async () => {
    notifications.unreadCount.value = UNREAD_COUNT;
    notifications.unreadTone.value = "warning";
  });
  await mountPopover();
  expect(menuBadge()).toEqual({ label: String(UNREAD_COUNT), tone: "warning" });
  expect(defined(badge()).className).toContain("bg-(--ui-color-warning-400)");

  notifications.unreadCount.value = UNREAD_COUNT + 1;
  notifications.unreadTone.value = "error";
  await nextTick();
  expect(badgeText()).toBe(String(UNREAD_COUNT + 1));
  expect(defined(badge()).className).toContain("bg-(--ui-color-error-500)");
  expect(menuBadge()).toEqual({
    label: String(UNREAD_COUNT + 1),
    tone: "error",
  });
});

it("draws an untoned count in the accent, and hides the badge at zero", async () => {
  notifications.fetchBellCounts.mockImplementation(async () => {
    notifications.unreadCount.value = 1;
    notifications.unreadTone.value = "primary";
  });
  await mountPopover();
  expect(defined(badge()).className).toContain("bg-(--dms-accent-fill)");

  notifications.unreadCount.value = 0;
  notifications.unreadTone.value = undefined;
  await nextTick();
  expect(badge()).toBeNull();
  expect(menuBadge()).toEqual({ label: "" });
});

it("hides the badge instead of failing the page when the count is refused", async () => {
  notifications.unreadCount.value = UNREAD_COUNT;
  notifications.unreadTone.value = "error";
  notifications.fetchBellCounts.mockImplementation(forbidden);
  await mountPopover();
  await vi.waitFor(() => expect(console.warn).toHaveBeenCalled());
  expect(errorHandler).not.toHaveBeenCalled();
  expect(notifications.unreadCount.value).toBe(0);
  expect(notifications.unreadTone.value).toBeUndefined();
  expect(badgeText()).toBe("");
});

it("keeps the count when opened and closed: opening marks nothing", async () => {
  const sendBeacon = vi.fn();
  vi.stubGlobal("navigator", { sendBeacon });
  notifications.unreadCount.value = UNREAD_COUNT;
  notifications.unreadTone.value = "warning";
  notifications.notifications.value = [UNREAD_NOTIFICATION];
  await mountPopover();

  await openPopover();
  expect(badgeText()).toBe(String(UNREAD_COUNT));
  expect(host.querySelector(".bg-primary")).not.toBeNull();

  await closePopover();
  window.dispatchEvent(new Event("beforeunload"));
  expect(notifications.markAsRead).not.toHaveBeenCalled();
  expect(sendBeacon).not.toHaveBeenCalled();
  expect(notifications.unreadCount.value).toBe(UNREAD_COUNT);
  expect(badgeText()).toBe(String(UNREAD_COUNT));
});

it("marks a notification read when it is clicked", async () => {
  notifications.notifications.value = [UNREAD_NOTIFICATION];
  await mountPopover();
  await openPopover();
  defined(host.querySelector<HTMLElement>("[data-card]")).click();
  await vi.waitFor(() =>
    expect(notifications.markAsRead).toHaveBeenCalledWith("n1"),
  );
});

it.each(["Enter", " "])(
  "opens a notification from the keyboard, with the key %j",
  async (key) => {
    notifications.notifications.value = [UNREAD_NOTIFICATION];
    await mountPopover();
    await openPopover();
    const card = defined(host.querySelector<HTMLElement>("[data-card]"));
    expect(card.tabIndex).toBe(0);
    expect(card.getAttribute("role")).toBe("button");
    card.dispatchEvent(new KeyboardEvent("keydown", { key }));
    await vi.waitFor(() =>
      expect(notifications.markAsRead).toHaveBeenCalledExactlyOnceWith("n1"),
    );
  },
);

it("shows a notification's exact date and time when its time is hovered", async () => {
  notifications.notifications.value = [UNREAD_NOTIFICATION];
  await mountPopover();
  await openPopover();
  const time = host.querySelector("[data-card] time");
  expect(time?.getAttribute("datetime")).toBe(UNREAD_NOTIFICATION.createdAt);
  expect(time?.getAttribute("title")).toMatch(/2026/);
});

it("does not mark an already read notification again", async () => {
  notifications.notifications.value = [
    { ...UNREAD_NOTIFICATION, isRead: true },
  ];
  await mountPopover();
  await openPopover();
  defined(host.querySelector<HTMLElement>("[data-card]")).click();
  await nextTick();
  expect(notifications.markAsRead).not.toHaveBeenCalled();
});

it("keeps the page alive when the notification list is refused on open", async () => {
  notifications.fetchNotifications.mockImplementation(forbidden);
  await mountPopover();
  await openPopover();
  await vi.waitFor(() => expect(console.warn).toHaveBeenCalled());
  expect(errorHandler).not.toHaveBeenCalled();
  expect(host.textContent).toContain("notification.dropdown.no_notifications");
});

it("leaves no listener behind when it closes while its counts load (fails when it listens after the read)", async () => {
  const listening = new Set<unknown>();
  vi.spyOn(window, "addEventListener").mockImplementation((type, listener) => {
    if (type === "submit-success") listening.add(listener);
  });
  vi.spyOn(window, "removeEventListener").mockImplementation(
    (type, listener) => {
      if (type === "submit-success") listening.delete(listener);
    },
  );
  let answer = () => {};
  notifications.fetchBellCounts.mockReturnValue(
    new Promise<void>((resolve) => (answer = resolve)),
  );
  await mountPopover();
  app.unmount();
  answer();
  await new Promise((done) => setTimeout(done, 0));
  expect(listening.size).toBe(0);
});

it("does not read the counts again when the page brought them", async () => {
  notifications.areCountsLoaded.value = true;
  notifications.unreadCount.value = 2;
  app = createApp(NotificationPopover);
  app.config.globalProperties.$t = (key: string) => key;
  for (const name of ["UButton", "USeparator", "UIcon"])
    app.component(name, Passthrough);
  app.component("UPopover", Popover);
  app.component("UCard", Card);
  app.mount(host);
  await nextTick();
  await new Promise((done) => setTimeout(done, 0));
  expect(notifications.fetchBellCounts).not.toHaveBeenCalled();
  expect(host.textContent).toContain("2");
});
