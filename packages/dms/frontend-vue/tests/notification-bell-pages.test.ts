// @vitest-environment jsdom
/**
 * The bell's list, page by page, through the real bell, composable and
 * infinite scroll, over a feed paged as the backend pages it: newest first,
 * `limit` rows from `offset`.
 *
 * @packageDocumentation
 */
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
  type FunctionalComponent,
  type Ref,
} from "vue";
import NotificationPopover from "../layers/dms-layout/app/entries/components/notification/NotificationPopover";
import { useInfiniteScroll } from "../layers/dms-layout/app/composables/layout/useInfiniteScroll";
import {
  useNotifications,
  type UserNotification,
} from "../layers/dms-layout/app/composables/notification/useNotifications";
import { defined } from "./helpers/defined";
import { stubDmsState } from "./helpers/dms-state-stub";
import { scrollAllIntoView, stubObservers } from "./helpers/fake-observers";

const PAGE_SIZE = 20;

const row = (id: number): UserNotification => ({
  _id: `n${id}`,
  userId: "u1",
  title: `Title ${id}`,
  params: null,
  linkTo: null,
  isRead: false,
  categoryId: "system",
  createdAt: "2026-10-02T10:00:00.000Z",
  updatedAt: "2026-10-02T10:00:00.000Z",
});

let feed: UserNotification[];
let holdNextList: Promise<void> | undefined;
let isOffline: boolean;
let app: App;
let host: HTMLDivElement;

const authFetch = vi.fn(async (url: string, options?: { method?: string }) => {
  const { pathname, searchParams } = new URL(url, "http://dms.test");
  if (options?.method === "DELETE") {
    feed = feed.filter(({ _id }) => _id !== pathname.split("/").at(-1));
    return { counts: { all: feed.length, unread: feed.length } };
  }
  if (pathname.endsWith("/counts"))
    return { all: feed.length, unread: feed.length };
  if (isOffline) throw new Error("offline");
  const offset = Number(searchParams.get("offset"));
  const page = feed.slice(offset, offset + Number(searchParams.get("limit")));
  const held = holdNextList;
  holdNextList = undefined;
  await held;
  return page;
});

const Popover = defineComponent({
  props: { open: { type: Boolean, default: false } },
  emits: ["update:open"],
  setup:
    (props, { emit, slots }) =>
    () =>
      h("div", [
        h("button", {
          "data-toggle": "",
          onClick: () => emit("update:open", !props.open),
        }),
        props.open ? slots.content?.() : null,
      ]),
});
const Slots: FunctionalComponent = (_, { slots }) => slots.default?.();
const Card: FunctionalComponent = (_, { slots }) =>
  h("article", slots.default?.());

async function settle(): Promise<void> {
  for (let turn = 0; turn < 4; turn++)
    await new Promise((done) => setTimeout(done, 0));
}

async function toggleBell(): Promise<void> {
  defined(host.querySelector<HTMLElement>("[data-toggle]")).click();
  await nextTick();
}

async function scrollToEnd(): Promise<void> {
  scrollAllIntoView();
  await settle();
}

const listed = () =>
  [...host.querySelectorAll("article")].map(
    (card) => /Title (\d+)/.exec(card.textContent ?? "")?.[1],
  );
const titlesOf = (rows: UserNotification[]) =>
  rows.map(({ title }) => title.replace("Title ", ""));

beforeEach(async () => {
  feed = Array.from({ length: 45 }, (_, index) => row(45 - index));
  holdNextList = undefined;
  isOffline = false;
  Object.entries({
    ref,
    computed,
    watch,
    nextTick,
    onMounted,
    onUnmounted,
    useNotifications,
    useInfiniteScroll,
    useI18n: () => ({ t: (key: string) => key, locale: ref("en-GB") }),
    useDmsUserSession: () => ({ loggedIn: ref(true) }),
    useTranslation: () => ({ processI18n: (text: string) => text }),
    useAuthFetch: () => ({ $authFetch: authFetch }),
    useComponentEvent: () => ({ sendComponentEvent: vi.fn() }),
    FormEvents: { SUBMIT_SUCCESS: "submit-success" },
  }).forEach(([name, value]) => vi.stubGlobal(name, value));
  stubDmsState(new Map<string, Ref<unknown>>());
  stubObservers();
  host = document.createElement("div");
  app = createApp(NotificationPopover);
  app.config.globalProperties.$t = (key: string) => key;
  app.component("UPopover", Popover);
  app.component("UCard", Card);
  for (const name of [
    "UButton",
    "USeparator",
    "UTooltip",
    "DmsIconWell",
    "USkeleton",
  ])
    app.component(name, Slots);
  app.mount(host);
  await settle();
});

afterEach(() => {
  app.unmount();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("lists each notification once when the bell is closed and opened again while it loads, and never says there are none", async () => {
  let answerFirst = () => {};
  let answerSecond = () => {};
  holdNextList = new Promise((done) => (answerFirst = done));
  await toggleBell();
  await toggleBell();
  holdNextList = new Promise((done) => (answerSecond = done));
  await toggleBell();
  answerFirst();
  await settle();
  expect(host.textContent).not.toContain("no_notifications");
  answerSecond();
  await settle();
  expect(listed()).toEqual(titlesOf(feed.slice(0, PAGE_SIZE)));
});

it("lists each notification once, and skips none, when some arrive or are deleted between two pages", async () => {
  await toggleBell();
  await settle();
  const { handleIncomingNotification, deleteNotification } = useNotifications();

  feed = [row(46), ...feed];
  handleIncomingNotification(row(46));
  await scrollToEnd();
  expect(listed()).toEqual(titlesOf(feed.slice(0, 2 * PAGE_SIZE + 1)));

  await deleteNotification("n40");
  await deleteNotification("n39");
  await scrollToEnd();
  expect(listed()).toEqual(titlesOf(feed));
});

it("loads the next page when the end is reached again after it failed, without failing the page", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  await toggleBell();
  await settle();
  isOffline = true;
  await scrollToEnd();
  isOffline = false;
  await scrollToEnd();
  expect(listed()).toEqual(titlesOf(feed.slice(0, 2 * PAGE_SIZE)));
});
