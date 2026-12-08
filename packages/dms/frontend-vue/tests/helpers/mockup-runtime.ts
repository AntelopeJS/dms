import { useHead } from "@unhead/vue";
import { createHead } from "@unhead/vue/client";
import {
  computed,
  createApp,
  h,
  inject,
  nextTick,
  onBeforeUnmount,
  onMounted,
  provide,
  reactive,
  ref,
  shallowRef,
  useTemplateRef,
  watch,
  type App,
  type Component,
  type FunctionalComponent,
  type Ref,
  type ShallowRef,
} from "vue";
import { vi, type Mock } from "vitest";
import type { JsonValue } from "../../layers/dms-core/app/types/json";
import { isJsonObject } from "../../layers/dms-ui/app/entries/utils/json";
import type { RealtimeFeed } from "../../layers/dms-core/app/entries/utils/realtimeFeeds";
import type { Toast } from "@nuxt/ui/composables/useToast";
import type {
  ApiErrorPresenter,
  PresentApiErrorOptions,
} from "../../layers/dms-core/app/composables/useApiErrorPresenter";
import {
  parsePreviewMessage,
  PREVIEW_CHANNEL,
  type PreviewInboundMessage,
  type PreviewOutboundMessage,
  type PreviewRenderMessage,
} from "../../layers/dms-ui/app/entries/utils/blockPreview";
import type {
  MockupPageState,
  MockupState,
} from "../../layers/dms-ui/app/entries/utils/mockup";
import { ASSISTANT_ACTIONS_KEY } from "../../layers/dms-ui/app/entries/composables/block-preview/useAssistantActions";
import type { ConfirmOptions } from "../../layers/dms-ui/app/composables/confirm/types";
import type { MockupAnnotation } from "../../layers/dms-ui/app/entries/utils/mockupAnnotations";
import type { MockupBlockType } from "../../layers/dms-ui/app/entries/utils/mockupCatalog";
import type { MockupSpecDocument } from "../../layers/dms-ui/app/entries/utils/mockupSpec";
import { type FakeDesign, fakeDesign } from "./mockup-design-backend";
import { FakeLocks, type LockRequest } from "./mockup-locks-backend";
import {
  FakePageCaptures,
  type FakePageCapturesOptions,
} from "./mockup-page-captures-backend";
import {
  annotation,
  answerAnnotations,
  type FakeRequest,
} from "./mockup-notes-backend";
import { MOCKUP_UI_STUBS } from "./mockup-ui-stubs";
import DmsCardPanel from "../../layers/dms-ui/app/components/card/CardPanel.vue";
import DmsSegmentedControl from "../../layers/dms-ui/app/components/segmented/SegmentedControl.vue";
import DmsStatusPill from "../../layers/dms-ui/app/components/status-pill/StatusPill.vue";

/** The layer's public components the editor renders by their registered names, registered as the dashboard does. */
const PUBLIC_COMPONENTS = { DmsCardPanel, DmsSegmentedControl, DmsStatusPill };

export { annotation };

/**
 * The feed a mockup viewer follows on the tab's realtime engine, driven by
 * the test as the backend would: `open` and `error` are the session it rides
 * opening and going, any other type an event of the mockup.
 */
export class FakeMockupFeed {
  static instances: FakeMockupFeed[] = [];
  /** How many times the viewer asked for the events again, which sends the state whole. */
  reattached = 0;
  isClosed = false;

  constructor(private readonly feed: RealtimeFeed) {
    FakeMockupFeed.instances.push(this);
  }

  get url(): string {
    return this.feed.url;
  }

  /** The viewer the feed names, as the backend reads it from the body. */
  get viewer(): JsonValue | undefined {
    return this.feed.body?.viewer;
  }

  emit(type: string, data: Parameters<typeof JSON.stringify>[0]): void {
    if (type === "open" || type === "error") {
      this.feed.onConnection?.(type === "open");
      return;
    }
    const payload: unknown = JSON.parse(JSON.stringify(data));
    if (isJsonObject(payload)) this.feed.onEvent(type, payload);
  }
}

/** The tab's realtime engine as far as a mockup viewer follows it. */
export const fakeMockupFeeds = {
  follow: (feed: RealtimeFeed) => {
    const fake = new FakeMockupFeed(feed);
    return {
      reattach: () => {
        fake.reattached += 1;
      },
      stop: () => {
        fake.isClosed = true;
      },
    };
  },
};

export { UButton, UDropdownMenu, UIcon, UInput } from "./mockup-ui-stubs";

/** A spec whose one page draws the tree {@link mockupPage} compiles. */
export function mockupSpec(): MockupSpecDocument {
  return {
    version: 1,
    pages: [
      {
        id: "orders",
        title: "Orders",
        tree: [{ type: "KpiCard", options: { title: "Revenue" } }],
      },
    ],
  };
}

export function mockupPage(
  overrides: Partial<MockupPageState> = {},
): MockupPageState {
  return {
    id: "orders",
    title: "Orders",
    place: { kind: "app" },
    options: { theme: "dark", locale: "fr" },
    tree: [{ type: "KpiCard", options: { title: "Revenue" } }],
    paths: { "block-0": "/pages/0/tree/0" },
    ...overrides,
  };
}

export function mockupState(overrides: Partial<MockupState> = {}): MockupState {
  return {
    name: "demo",
    revision: 1,
    firstPageDrawing: "drawing-1",
    pages: [mockupPage()],
    issues: [],
    ...overrides,
  };
}

/** One ref per key, made with `init` on first use and shared by every later caller, as the DMS state and cookies are. */
function sharedRefs(): (
  key: string,
  init: () => JsonValue,
) => ShallowRef<JsonValue> {
  const refs = new Map<string, ShallowRef<JsonValue>>();
  return (key, init) => {
    const found = refs.get(key);
    if (found) return found;
    const made = shallowRef<JsonValue>(init());
    refs.set(key, made);
    return made;
  };
}

interface RuntimeOptions {
  /** The viewer's URL query: by default the first page of {@link mockupSpec} open, not the Overview. */
  query?: Record<string, string>;
  mockups?: Array<{ name: string; title?: string; pages: number }>;
  spec?: MockupSpecDocument;
  blocks?: MockupBlockType[];
  /** The notes the fake backend starts with. */
  notes?: MockupAnnotation[];
  design?: FakeDesign;
  /** What the fake backend holds of the mockup's page captures when the viewer is built. */
  captures?: FakePageCapturesOptions;
}

/** One `PUT` of the stored image of a mockup's first page. */
export interface CaptureUpload {
  page: string | undefined;
  drawing: string | undefined;
  image: unknown;
}

/** What the viewer raised: a toast it added, or a failure it presented. */
type RaisedToast = Toast | (PresentApiErrorOptions & Pick<Toast, "color">);

export interface MockupRuntime {
  authFetch: Mock<(url: string, init?: FakeRequest) => Promise<object>>;
  design: FakeDesign;
  /** The notes the fake backend holds. */
  notes: MockupAnnotation[];
  /** `spec.json` as the fake backend holds it, its digest, and the viewer of an editor that wrote this very file. */
  file: {
    spec: MockupSpecDocument;
    version: number;
    writtenBy?: { name: string };
  };
  /** The lock requests the viewer sent: taking (`PUT` with a `path`), renewing (`PUT` without) and freeing (`DELETE`) the lock on a block. */
  locks: LockRequest[];
  /** The id of the block the fake backend holds for each viewer; deleting an entry makes the lock run out. */
  holding: FakeLocks["holding"];
  /** The ids of the blocks other viewers hold: taking one answers 409. */
  rivals: FakeLocks["rivals"];
  /** Holds the answer of every lock request sent from now on; the returned function lets them answer. */
  holdLocks: () => () => void;
  /** The images the viewer sent as the stored image of a mockup's first page, oldest first. */
  captureUploads: CaptureUpload[];
  /** The fake backend's captures of the mockup's pages, and what the viewer sent it. */
  pageCaptures: FakePageCaptures;
  /** The toasts the viewer raised. */
  toasts: RaisedToast[];
  /** The viewer's route, which the router's pushes move, as Inertia moves the page's URL. */
  route: { path: string; query: Record<string, string> };
  /** The queries the viewer pushed, oldest first: each one an entry of the browser's history. */
  pushes: Record<string, string>[];
  /** The language the dashboard shows the viewer in, which the preview follows for a page that names none. */
  locale: Ref<string>;
  /** Has the fake backend answer the requests `answer` gives an answer to, before it answers any other. */
  intercept: (answer: RequestInterceptor) => void;
  /** The confirmation dialogs the viewer opened, oldest first, and the answer each one gets. */
  confirms: { asked: ConfirmOptions[]; answer: boolean };
  /** The pages the fake backend answers out of sync with their built page; the viewer reads them again when the tab shows. */
  outOfSync: string[];
}

/** The answer to a request the fake backend does not answer by itself, or undefined to leave it to the backend. */
type RequestInterceptor = (
  url: string,
  init?: FakeRequest,
) => Promise<object> | undefined;

/** The language {@link stubMockupRuntime} shows the dashboard in. */
export const VIEWER_LOCALE = "en-GB";

function uploadOf(init: FakeRequest): CaptureUpload {
  return {
    page: init.query?.page,
    drawing: init.query?.drawing,
    image: init.body,
  };
}

const SPEC_URL = "/api/mockup/demo/spec";
const LOCKS_URL = "/api/mockup/demo/locks";
const CATALOG_URL = "/api/mockup/schema/blocks";
const OUT_OF_SYNC_SUFFIX = "/out-of-sync";
const CAPTURE_URL = "/api/mockup/demo/capture";
const PAGE_CAPTURES_URL = "/api/mockup/demo/captures";

/** What the dashboard auto-imports from Vue and its head, and the realtime connection the fake feed answers, which the viewer's composables use without importing. */
const VUE_GLOBALS = {
  computed,
  inject,
  onBeforeUnmount,
  onMounted,
  provide,
  ref,
  shallowRef,
  useHead,
  useTemplateRef,
  useUserRealtime: () => fakeMockupFeeds,
  watch,
};

/** The fake backend's answer to a read of `spec.json`, or to a write of it, which a stale digest refuses as another editor's. */
function answerSpec(file: MockupRuntime["file"], init?: FakeRequest) {
  if (init?.method === "PUT" && init.body?.spec) {
    if (
      init.body.digest !== undefined &&
      init.body.digest !== `d${file.version}`
    ) {
      throw Object.assign(new Error("conflict"), { status: 409 });
    }
    file.spec = structuredClone(init.body.spec);
    file.version += 1;
    file.writtenBy = undefined;
    return { ok: true, digest: `d${file.version}` };
  }
  return {
    spec: structuredClone(file.spec),
    digest: `d${file.version}`,
    writtenBy: file.writtenBy,
  };
}

/** The answer of `GET /api/mockup`: each of `options.mockups` as a draft. */
function mockupList(options: RuntimeOptions) {
  const results = (options.mockups ?? []).map((mockup) => ({
    ...mockup,
    openComments: 0,
    updatedAt: "2026-11-13T10:00:00.000Z",
    status: "draft",
  }));
  return { results, total: results.length };
}

/** Stubs the confirmation dialog: each one opened is recorded and given the answer set. */
function stubConfirm(): MockupRuntime["confirms"] {
  const confirms: MockupRuntime["confirms"] = { asked: [], answer: true };
  vi.stubGlobal("useConfirm", () => ({
    confirm: async (dialog: ConfirmOptions) => {
      confirms.asked.push(dialog);
      return confirms.answer;
    },
  }));
  return confirms;
}

/** Stubs what the viewer reads from the dashboard and the browser. */
export function stubMockupRuntime(options: RuntimeOptions = {}): MockupRuntime {
  FakeMockupFeed.instances = [];
  if (typeof sessionStorage !== "undefined") sessionStorage.clear();
  const notes: MockupAnnotation[] = [...(options.notes ?? [])];
  const toasts: RaisedToast[] = [];
  const file: MockupRuntime["file"] = {
    spec: options.spec ?? mockupSpec(),
    version: 1,
  };
  const lockTable = new FakeLocks();
  const captureUploads: CaptureUpload[] = [];
  const design = options.design ?? fakeDesign();
  const pageCaptures = new FakePageCaptures(
    PAGE_CAPTURES_URL,
    options.captures,
  );
  const interceptors: RequestInterceptor[] = [];
  const outOfSync: string[] = [];
  const authFetch = vi.fn(async (url: string, init?: FakeRequest) => {
    for (const intercept of interceptors) {
      const answered = intercept(url, init);
      if (answered) return answered;
    }
    if (url.startsWith("/api/mockup-design")) return design.answer(url, init);
    if (pageCaptures.handles(url)) return pageCaptures.answer(url, init);
    if (url === CAPTURE_URL && init?.method === "PUT") {
      captureUploads.push(uploadOf(init));
      return { capturedAt: "2026-11-13T10:00:00.000Z" };
    }
    if (url === "/api/mockup") return mockupList(options);
    if (url === CATALOG_URL) return { blocks: options.blocks ?? [] };
    if (url.endsWith(OUT_OF_SYNC_SUFFIX)) return { pages: [...outOfSync] };
    if (url === SPEC_URL) return answerSpec(file, init);
    if (url.startsWith(LOCKS_URL)) {
      return lockTable.answer(url, init, {
        spec: file.spec,
        digest: `d${file.version}`,
      });
    }
    return answerAnnotations(notes, url, init);
  });
  for (const [name, value] of Object.entries(VUE_GLOBALS)) {
    vi.stubGlobal(name, value);
  }
  const locale = ref(VIEWER_LOCALE);
  vi.stubGlobal("useI18n", () => ({
    t: (key: string, params?: Record<string, number>) =>
      params ? `${key} ${Object.values(params).join(",")}` : key,
    te: () => false,
    locale,
  }));
  vi.stubGlobal("useTranslation", () => ({
    processI18n: (text: string) => text,
  }));
  const route = reactive({
    path: "/mockup",
    query: options.query ?? { name: "demo", page: "orders" },
  });
  const pushes: Record<string, string>[] = [];
  vi.stubGlobal("useDmsRoute", () => route);
  vi.stubGlobal("useDmsRouter", () => ({
    push: async (to: { query?: Record<string, string> }) => {
      if (!to.query) return;
      pushes.push(to.query);
      route.query = to.query;
    },
    replace: async (to: { query?: Record<string, string> }) => {
      if (to.query) route.query = to.query;
    },
  }));
  vi.stubGlobal("useDmsRuntimeConfig", () => ({
    public: { dms: { baseURL: "http://backend/" } },
  }));
  vi.stubGlobal("useAuthFetch", () => ({ $authFetch: authFetch }));
  vi.stubGlobal("useDmsAppConfig", () => ({ branding: {} }));
  const presentError: ApiErrorPresenter["presentError"] = (_error, init) =>
    toasts.push({ color: "error", ...init });
  vi.stubGlobal("useApiErrorPresenter", () => ({ presentError }));
  vi.stubGlobal("useToast", () => ({
    add: (toast: Toast) => toasts.push(toast),
  }));
  const shared = sharedRefs();
  vi.stubGlobal("useDmsState", (key: string, init: () => JsonValue) =>
    shared(`state:${key}`, init),
  );
  vi.stubGlobal(
    "useDmsCookie",
    (key: string, options?: { default?: () => JsonValue }) =>
      shared(`cookie:${key}`, options?.default ?? (() => null)),
  );
  if (typeof document !== "undefined") {
    document.documentElement.classList.remove("dark");
  }
  vi.stubGlobal("useDmsUserSession", () => ({ loggedIn: ref(true) }));
  vi.stubGlobal("isDmsHydrating", () => false);
  vi.stubGlobal("useDrawer", () => ({
    open: () => {
      throw new Error("No drawer is mounted: call mountDrawers()");
    },
  }));
  return {
    authFetch,
    design,
    notes,
    file,
    locks: lockTable.requests,
    holding: lockTable.holding,
    rivals: lockTable.rivals,
    holdLocks: () => lockTable.hold(),
    captureUploads,
    pageCaptures,
    toasts,
    route,
    pushes,
    locale,
    intercept: (answer) => interceptors.push(answer),
    confirms: stubConfirm(),
    outOfSync,
  };
}

type WithoutChannel<Message> = Message extends unknown
  ? Omit<Message, "channel">
  : never;

export interface MountedViewer {
  host: HTMLElement;
  stream: FakeMockupFeed;
  iframe: HTMLIFrameElement;
  /** The protocol messages the viewer posted to the preview window, oldest first. */
  posted: PreviewInboundMessage[];
  /** Has the preview say something, as its own window. */
  say: (message: WithoutChannel<PreviewOutboundMessage>) => Promise<void>;
  /** Has the backend send a stream event, and lets the viewer settle. */
  publish: (
    type: "state" | "annotations" | "presence",
    data: Parameters<FakeMockupFeed["emit"]>[1],
  ) => Promise<void>;
  unmount: () => void;
}

export async function flush(): Promise<void> {
  await nextTick();
  await Promise.resolve();
  await nextTick();
}

/** Lets the viewer settle once a part it loads on demand (a mode, the database explorer) loaded and drew. */
export async function flushLoaded(): Promise<void> {
  await flush();
  await vi.dynamicImportSettled();
  await flush();
}

/** Nuxt UI's dashboard group as a plain element, with the attributes the layout gives it. */
const DashboardGroup: FunctionalComponent = (_, { attrs, slots }) =>
  h("div", { ...attrs, "data-group": "" }, slots.default?.());

/** What a viewer is mounted with besides its stubs. */
export interface ViewerOptions {
  /** Inside `/mockup`'s layout. */
  inLayout?: boolean;
  /** The assistant the tab has, provided under its public key as dms-assistant does; absent, the tab has none. */
  assistant?: { isAvailable: boolean };
}

/** `DmsMockupViewer`'s app, with `standIns` for the components the stubs leave out, inside `/mockup`'s layout with `inLayout`. */
export async function createViewerApp(
  standIns: Readonly<Record<string, Component>> = {},
  options: ViewerOptions = {},
): Promise<App> {
  const { default: MockupViewer } =
    await import("../../layers/dms-ui/app/components/block-preview/MockupViewer.vue");
  const { default: MockupLayout } =
    await import("../../layers/dms-layout/app/custom-layouts/MockupLayout.vue");
  await Promise.all([
    import("../../layers/dms-ui/app/build/components/block-preview/design-system/components/ComponentsMode.vue"),
    import("../../layers/dms-ui/app/build/components/block-preview/design-system/MockupDesignMode.vue"),
    import("../../layers/dms-ui/app/build/components/block-preview/MockupDatabase.vue"),
    import("../../layers/dms-ui/app/build/components/block-preview/design-system/start/DesignStartModal.vue"),
    import("../../layers/dms-ui/app/build/components/block-preview/MockupInspectorRangeOrSwitch.vue"),
  ]);
  const app = createApp(
    options.inLayout
      ? { render: () => h(MockupLayout, null, () => h(MockupViewer)) }
      : MockupViewer,
  );
  app.use(createHead());
  if (options.assistant) app.provide(ASSISTANT_ACTIONS_KEY, options.assistant);
  app.component("UDashboardGroup", DashboardGroup);
  for (const [name, component] of Object.entries({
    ...PUBLIC_COMPONENTS,
    ...MOCKUP_UI_STUBS,
  })) {
    app.component(name, component);
  }
  for (const [name, component] of Object.entries(standIns))
    app.component(name, component);
  return app;
}

/**
 * Mounts `DmsMockupViewer` against the fake feed and a spied preview window,
 * inside `/mockup`'s layout with `inLayout`. The spy follows the preview's
 * current window, because switching the page replaces the frame.
 */
export async function mountViewer(
  standIns: Readonly<Record<string, Component>> = {},
  options: ViewerOptions = {},
): Promise<MountedViewer> {
  const host = document.createElement("div");
  document.body.append(host);
  const app = await createViewerApp(standIns, options);
  app.mount(host);
  await flush();
  const posted: PreviewInboundMessage[] = [];
  const spied = new WeakSet<Window>();
  const frameWindow = (): Window => {
    const current = host.querySelector("iframe")?.contentWindow;
    if (!current) throw new Error("The viewer drew no preview");
    if (!spied.has(current)) {
      spied.add(current);
      vi.spyOn(current, "postMessage").mockImplementation((message) => {
        const parsed = parsePreviewMessage(message);
        if (parsed) posted.push(parsed);
      });
    }
    return current;
  };
  if (host.querySelector("iframe")) frameWindow();
  const stream = FakeMockupFeed.instances[0];
  return {
    host,
    stream,
    get iframe() {
      const drawn = host.querySelector("iframe");
      if (!drawn) throw new Error("The viewer drew no preview");
      return drawn;
    },
    posted,
    publish: async (type, data) => {
      stream.emit(type, data);
      await flush();
    },
    say: async (message) => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { channel: PREVIEW_CHANNEL, ...message },
          source: frameWindow(),
        }),
      );
      await flush();
    },
    unmount: () => {
      app.unmount();
      host.remove();
    },
  };
}

export function rendered(
  posted: PreviewInboundMessage[],
): PreviewRenderMessage[] {
  return posted.filter((message) => message.type === "render");
}
