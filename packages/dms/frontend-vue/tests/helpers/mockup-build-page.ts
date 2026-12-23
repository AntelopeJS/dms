import { afterEach, beforeEach, vi } from "vitest";
import { z } from "zod";
import {
  MOCKUP_ASSISTANT_PROMPT_EVENT,
  MOCKUP_ASSISTANT_RUN_EVENT,
} from "../../layers/dms-ui/app/utils/mockupAssistant";
import type { MockupState } from "../../layers/dms-ui/app/entries/utils/mockup";
import type { MockupBuiltRelation } from "../../layers/dms-ui/app/entries/utils/mockupBuilt";
import type { MockupBlockType } from "../../layers/dms-ui/app/entries/utils/mockupCatalog";
import { clearMockupCaptures } from "../../layers/dms-ui/app/entries/utils/mockupCaptures";
import { defined } from "./defined";
import {
  annotation,
  mockupPage,
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MockupRuntime,
  type MountedViewer,
} from "./mockup-runtime";
import { flushLoaded } from "./mockup-viewer-parts";

const block = (type: string, name: string): MockupBlockType => ({
  type,
  componentName: type,
  meta: { name, group: "data" },
  config: {},
  defaults: {},
});
const CATALOG = [
  block("KpiCard", "KPI card"),
  block("TableView", "Table"),
  block("Card", "Card"),
];

const table = (id: string, title: string) => ({
  type: "TableView",
  id,
  options: { title },
});

/** One page in each status against its built page, two of them identical. */
const SPEC = {
  version: 1,
  pages: [
    {
      id: "customers",
      title: "Customers",
      tree: [
        { type: "KpiCard", id: "active", options: { title: "Active" } },
        table("list", "All customers"),
      ],
    },
    {
      id: "quote",
      title: "Quote",
      tree: [
        table("discounts", "Discounts"),
        { type: "Card", id: "body", children: [table("lines", "Lines")] },
      ],
    },
    { id: "stock", title: "Stock", tree: [] },
    { id: "leads", title: "Leads", tree: [] },
    { id: "lead", title: "Lead", tree: [table("calls", "Calls")] },
    { id: "invoices", title: "Invoices", tree: [table("paid", "Paid")] },
    { id: "home", title: "Home", tree: [] },
  ],
};

/** The pointer of each block of the quote, by the path its preview gives it. */
const QUOTE_PATHS = {
  "block-0": "/pages/1/tree/0",
  "block-1": "/pages/1/tree/1",
  "block-1.lines": "/pages/1/tree/1/children/0",
};

function copyOf(
  ref: string,
  differs: Partial<MockupBuiltRelation> = {},
): MockupBuiltRelation {
  return {
    kind: "copy",
    ref,
    recorded: "v1",
    current: "v1",
    builtChanged: false,
    editedLocally: false,
    localBlocks: [],
    ...differs,
  };
}

const RELATIONS = new Map([
  [
    "quote",
    copyOf("/quotes/latest", {
      editedLocally: true,
      localBlocks: [
        { change: "added", pointer: "/pages/1/tree/0", id: "discounts" },
        {
          change: "changed",
          pointer: "/pages/1/tree/1/children/0",
          id: "lines",
          key: "body/lines",
        },
      ],
      removedBlocks: [
        { id: "notes", key: "notes", type: "KpiCard", title: "Notes" },
      ],
      changedDetails: ["icon"],
    }),
  ],
  [
    "stock",
    copyOf("/stock", {
      unreadable: { reason: "not_found", message: "the builder has none" },
    }),
  ],
  ["leads", copyOf("/leads", { builtChanged: true, current: "v2" })],
  [
    "lead",
    copyOf("/leads/:id", {
      builtChanged: true,
      editedLocally: true,
      localBlocks: [
        { change: "added", pointer: "/pages/4/tree/0", id: "calls" },
      ],
    }),
  ],
  ["invoices", copyOf("/invoices")],
  ["home", copyOf("/")],
]);

const served = (id: string, title: string, components: object[]) => ({
  kind: "page",
  page: {
    id: `app.${id}`,
    title,
    api: `/dms/pages/${id}`,
    components,
    frame: {},
    headerActions: [],
  },
});

/** The app's page of each page of the mockup, as the server answers it: it holds the notes and the lines, and no discounts. */
const BUILT_PAGES = new Map<string, object>([
  [
    "quote",
    served("quote", "Latest quote", [
      { id: "notes", componentName: "Notes" },
      {
        id: "body",
        componentName: "Body",
        children: [{ id: "lines", componentName: "Lines" }],
      },
    ]),
  ],
  ["leads", served("leads", "Leads", [])],
  ["stock", { kind: "none", reason: "not_served" }],
  ["lead", { kind: "none", reason: "needs_record" }],
]);

const id = { name: "id", type: "string" as const };
const entity = (name: string, pages: string[], to?: string) => ({
  name,
  fields: to ? [id, { name: to, type: "ref" as const, to }] : [id],
  rows: [],
  pages,
});

export const BUILD_STATE: MockupState = mockupState({
  pages: SPEC.pages.map(({ id: page, title }) =>
    mockupPage({
      id: page,
      title,
      tree: [],
      paths: page === "quote" ? QUOTE_PATHS : {},
      built: RELATIONS.get(page),
    }),
  ),
  entities: [
    entity("Customer", ["invoices"]),
    entity("Quote", ["quote"], "Customer"),
    entity("Invoice", ["invoices"]),
  ],
  modules: [
    {
      kind: "catalog",
      installed: false,
      id: "saas",
      package: "@antelopejs/dms-saas",
      icon: "i-ph-buildings",
      title: "SaaS",
      command: "ajs project modules add @antelopejs/dms-saas",
    },
    {
      kind: "custom",
      installed: false,
      id: "stocktake",
      title: "Stocktake",
      icon: "i-ph-package",
    },
  ],
});

/** When every build of the tests starts, and the time it is then. */
export const STARTED = "2026-12-22T10:00:00.000Z";
const TITLES = new Map(SPEC.pages.map(({ id: page, title }) => [page, title]));

/**
 * A build as the server keeps it: each page and how far it is, as
 * `quote waiting`, `quote failed: No route` or `quote built: /quotes/new`,
 * the last news at `newsAt`.
 */
function runOf(pages: readonly string[], newsAt = STARTED) {
  return {
    startedAt: STARTED,
    startedBy: "Antony",
    newsAt,
    pages: pages.map((said) => {
      const [, page = "", state, , detail] =
        /^(\S+) (\w+)(: (.+))?$/.exec(said) ?? [];
      return {
        id: page,
        title: TITLES.get(page),
        state,
        at: STARTED,
        ...(detail && { [state === "failed" ? "error" : "path"]: detail }),
      };
    }),
  };
}

/** A build request the page sent: the route after `/build`, and its pages. */
interface BuildRequest {
  method?: string;
  path: string;
  pages?: string[];
}

interface MountOptions {
  query?: Record<string, string>;
  /** The build there is, none by default. */
  run?: readonly string[];
  /** Whether the tab has an assistant that takes the requests; it does by default. */
  hasAssistant?: boolean;
}

class FakeResizeObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

/** The words `element` shows, a space between those of two elements. */
function wordsOf(element: Element | undefined): string {
  if (!element) return "";
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const words: string[] = [];
  while (walker.nextNode()) words.push(walker.currentNode.textContent ?? "");
  return words.join(" ").replace(/\s+/g, " ").trim();
}

/** What the list of the build page and the entry picked in it show. */
function buildListReader(
  find: (selector: string) => HTMLElement | null,
  findAll: (selector: string) => HTMLElement[],
) {
  return {
    /** The entry of the list picked, such as `page:quote`. */
    picked: () =>
      find("[data-dms-mockup-build-pick][aria-current]")?.dataset
        .dmsMockupBuildPick,
    /** Each page with a box, and its box: `on`, `off` or `disabled`. */
    ticks: () =>
      findAll("[data-dms-mockup-build-tick]").flatMap((box) => {
        if (!(box instanceof HTMLInputElement)) return [];
        const checked = box.checked ? "on" : "off";
        const { dmsMockupBuildTick } = box.dataset;
        return `${dmsMockupBuildTick} ${box.disabled ? "disabled" : checked}`;
      }),
    /** The pages each group lists, as `toCreate: customers`. */
    groups: () =>
      findAll("[data-dms-mockup-build-group]").map((group) => {
        const pages = [
          ...group.querySelectorAll<HTMLElement>(
            "[data-dms-mockup-build-page-row]",
          ),
        ].map(({ dataset }) => dataset.dmsMockupBuildPageRow);
        return `${group.dataset.dmsMockupBuildGroup}: ${pages.join(", ")}`;
      }),
    /** What the build does to the page picked, a line per change: its kind, then its block. */
    changes: () =>
      findAll("[data-dms-mockup-build-change]").map(
        (line) =>
          `${line.dataset.dmsMockupBuildChange}: ${wordsOf(line.children[1])}`,
      ),
    /** How far each page of the build is, in the list's order. */
    states: () =>
      findAll("[data-dms-mockup-build-run-state]").map(
        ({ dataset }) =>
          `${dataset.dmsMockupBuildPageRow} ${dataset.dmsMockupBuildRunState}`,
      ),
  };
}

/** The Studio on a mockup with a page in each build status, for each test of the file, and what the build page shows and sends. */
export function buildPage() {
  let viewer: MountedViewer;
  let runtime: MockupRuntime;
  let asked: unknown[] = [];
  let sent: BuildRequest[] = [];
  let isClaimed = true;

  function onPrompt(event: Event): void {
    if (!(event instanceof CustomEvent)) return;
    asked.push(event.detail);
    if (isClaimed) event.preventDefault();
  }

  function answer(url: string, method?: string, body?: unknown) {
    const [, builtPage] = /\/api\/mockup\/demo\/built\/(.+)$/.exec(url) ?? [];
    if (builtPage !== undefined) return BUILT_PAGES.get(builtPage);
    const path = url.split("/api/mockup/demo/build")[1];
    if (path === undefined) return undefined;
    const pages = z
      .object({ pages: z.array(z.string()).optional() })
      .optional()
      .parse(body)?.pages;
    sent.push({ method, path, pages });
    return runOf([
      ...(path === "/retry" ? ["customers built"] : []),
      ...(pages ?? []).map((page) => `${page} waiting`),
    ]);
  }

  const find = (selector: string) =>
    viewer.host.querySelector<HTMLElement>(selector);
  const findAll = (selector: string) => [
    ...viewer.host.querySelectorAll<HTMLElement>(selector),
  ];
  const texts = (selector: string) => findAll(selector).map(wordsOf);
  const click = async (selector: string): Promise<void> => {
    defined(find(selector)).click();
    await flushLoaded();
  };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
    vi.setSystemTime(new Date(STARTED));
    asked = [];
    sent = [];
    window.addEventListener(MOCKUP_ASSISTANT_PROMPT_EVENT, onPrompt);
    Reflect.set(Element.prototype, "scrollIntoView", vi.fn());
  });

  afterEach(() => {
    window.removeEventListener(MOCKUP_ASSISTANT_PROMPT_EVENT, onPrompt);
    viewer.unmount();
    clearMockupCaptures("demo");
    Reflect.deleteProperty(Element.prototype, "scrollIntoView");
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  return {
    mount: async ({
      query = { mode: "build" },
      run = [],
      hasAssistant = true,
    }: MountOptions = {}): Promise<void> => {
      isClaimed = hasAssistant;
      vi.stubGlobal("ResizeObserver", FakeResizeObserver);
      runtime = stubMockupRuntime({
        query,
        spec: SPEC,
        blocks: CATALOG,
        notes: [
          annotation({ id: "n1", page: "quote", text: "Show the VAT" }),
          annotation({ id: "n2", page: "quote", status: "resolved" }),
        ],
      });
      runtime.intercept((url, init) => {
        const answered = answer(url, init?.method, init?.body);
        return answered && Promise.resolve(answered);
      });
      viewer = await mountViewer({}, { assistant: { isAvailable: isClaimed } });
      await viewer.publish("state", BUILD_STATE);
      await viewer.publish("build", {
        run: run.length > 0 ? runOf(run) : null,
      });
      await flushLoaded();
    },
    viewer: () => viewer,
    runtime: () => runtime,
    /** The requests the assistant heard. */
    asked: () => asked,
    sent: () => sent,
    /** Has the agent report how far each page of the build is. */
    report: async (
      pages: readonly string[],
      newsAt?: string,
    ): Promise<void> => {
      await viewer.publish("build", { run: runOf(pages, newsAt) });
      await flushLoaded();
    },
    /** Has the assistant work on the build. */
    startAssistant: (): void => {
      window.dispatchEvent(
        new CustomEvent(MOCKUP_ASSISTANT_RUN_EVENT, {
          detail: { mockup: "demo", source: "build", running: true },
        }),
      );
    },
    find,
    texts,
    click,
    /** Picks an entry of the list, such as `page:quote`. */
    pick: (entry: string) => click(`[data-dms-mockup-build-pick="${entry}"]`),
    ...buildListReader(find, findAll),
  };
}
