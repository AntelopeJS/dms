// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  MOCKUP_ASSISTANT_PROMPT_EVENT,
  MOCKUP_ASSISTANT_RUN_EVENT,
} from "../layers/dms-ui/app/utils/mockupAssistant";
import type { MockupState } from "../layers/dms-ui/app/entries/utils/mockup";
import type { MockupBuiltRelation } from "../layers/dms-ui/app/entries/utils/mockupBuilt";
import type { MockupBlockType } from "../layers/dms-ui/app/entries/utils/mockupCatalog";
import { defined } from "./helpers/defined";
import {
  annotation,
  mockupPage,
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";
import { flushLoaded } from "./helpers/mockup-viewer-parts";

const block = (type: string, name: string): MockupBlockType => ({
  type,
  componentName: type,
  meta: { name, group: "data" },
  config: {},
  defaults: {},
});
const CATALOG = [block("KpiCard", "KPI card"), block("TableView", "Table")];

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
      tree: [table("discounts", "Discounts"), table("lines", "Lines")],
    },
    { id: "stock", title: "Stock", tree: [] },
    { id: "leads", title: "Leads", tree: [] },
    { id: "lead", title: "Lead", tree: [table("calls", "Calls")] },
    { id: "invoices", title: "Invoices", tree: [table("paid", "Paid")] },
    { id: "home", title: "Home", tree: [] },
  ],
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
    copyOf("/quotes/:id", {
      editedLocally: true,
      localBlocks: [
        { change: "added", pointer: "/pages/1/tree/0", id: "discounts" },
        { change: "changed", pointer: "/pages/1/tree/1", id: "lines" },
      ],
      removedBlocks: [{ id: "notes", type: "KpiCard", title: "Notes" }],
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

const id = { name: "id", type: "string" as const };
const entity = (name: string, pages: string[], to?: string) => ({
  name,
  fields: to ? [id, { name: to, type: "ref" as const, to }] : [id],
  rows: [],
  pages,
});

const STATE: MockupState = mockupState({
  pages: SPEC.pages.map(({ id: page, title }) =>
    mockupPage({ id: page, title, tree: [], built: RELATIONS.get(page) }),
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

const STARTED = "2026-12-22T10:00:00.000Z";
const TITLES = new Map(SPEC.pages.map(({ id: page, title }) => [page, title]));

/**
 * A build as the server keeps it: each page and how far it is, as
 * `quote waiting` or `quote failed: No route`, the last news at `newsAt`.
 */
function runOf(pages: string[], newsAt = STARTED) {
  return {
    startedAt: STARTED,
    startedBy: "Antony",
    newsAt,
    pages: pages.map((said) => {
      const [, page = "", state, , error] =
        /^(\S+) (\w+)(: (.+))?$/.exec(said) ?? [];
      return {
        id: page,
        title: TITLES.get(page),
        state,
        at: STARTED,
        ...(error && { error }),
      };
    }),
  };
}

let viewer: MountedViewer;
let runtime: MockupRuntime;
/** The requests the assistant heard. */
let asked: unknown[];
let isClaimed: boolean;
/** The build requests sent: the route after `/build`, and its pages. */
let sent: { method?: string; path: string; pages?: string[] }[];

const find = (selector: string) =>
  viewer.host.querySelector<HTMLElement>(selector);
const all = (selector: string) => [
  ...viewer.host.querySelectorAll<HTMLElement>(selector),
];
const texts = (selector: string) =>
  all(selector).map((element) =>
    element.textContent?.replace(/\s+/g, " ").trim(),
  );
/** The texts each element of `selector` holds, one per child. */
const parts = (selector: string) =>
  all(selector).map((element) =>
    [...element.children].flatMap((child) => child.textContent?.trim() || []),
  );
const click = async (selector: string) => {
  defined(find(selector)).click();
  await flushLoaded();
};
/** Each page a box lists, and its box: `on`, `off` or `disabled`. */
const ticks = () =>
  [
    ...viewer.host.querySelectorAll<HTMLInputElement>(
      "[data-dms-mockup-build-tick]",
    ),
  ].map((box) => {
    const checked = box.checked ? "on" : "off";
    return `${box.dataset.dmsMockupBuildTick} ${box.disabled ? "disabled" : checked}`;
  });
const group = (name: string) =>
  all(
    `[data-dms-mockup-build-group="${name}"] [data-dms-mockup-build-page-row]`,
  ).map((row) => row.dataset.dmsMockupBuildPageRow);
const changes = (page: string) =>
  all(
    `[data-dms-mockup-build-page-row="${page}"] [data-dms-mockup-build-change]`,
  ).map(
    (change) =>
      `${change.dataset.dmsMockupBuildChange}: ${change.querySelector("dd")?.textContent?.trim()}`,
  );
const states = () =>
  all("[data-dms-mockup-build-run-row]").map(
    ({ dataset }) =>
      `${dataset.dmsMockupBuildRunRow} ${dataset.dmsMockupBuildRunState}`,
  );
const prompt = () =>
  find("[data-dms-mockup-build-prompt-text]")?.textContent?.trim();
const report = (pages: string[], newsAt?: string) =>
  viewer.publish("build", { run: runOf(pages, newsAt) });

function onPrompt(event: Event): void {
  if (!(event instanceof CustomEvent)) return;
  asked.push(event.detail);
  if (isClaimed) event.preventDefault();
}

/** The viewer at `query`, on a mockup whose build is `run`, none by default. */
async function mount(
  query: Record<string, string> = { mode: "build" },
  run: string[] = [],
): Promise<void> {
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
    const path = url.split("/api/mockup/demo/build")[1];
    if (path === undefined) return undefined;
    const pages = z.array(z.string()).optional().parse(init?.body?.pages);
    sent.push({ method: init?.method, path, pages });
    return Promise.resolve(
      runOf([
        ...(path === "/retry" ? ["customers built"] : []),
        ...(pages ?? []).map((page) => `${page} waiting`),
      ]),
    );
  });
  viewer = await mountViewer({}, { assistant: { isAvailable: isClaimed } });
  await viewer.publish("state", STATE);
  await viewer.publish("build", { run: run.length > 0 ? runOf(run) : null });
  await flushLoaded();
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
  vi.setSystemTime(new Date(STARTED));
  asked = [];
  sent = [];
  isClaimed = true;
  window.addEventListener(MOCKUP_ASSISTANT_PROMPT_EVENT, onPrompt);
});

afterEach(() => {
  window.removeEventListener(MOCKUP_ASSISTANT_PROMPT_EVENT, onPrompt);
  viewer.unmount();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the build page before a build", () => {
  it("opens from Build it on a URL of its own, and goes back to the diagram, not to the page left (fails when a reload loses the page, or the way back leads out of the mockup)", async () => {
    await mount({ page: "quote" });
    await click("[data-dms-mockup-build]");

    expect(runtime.pushes.at(-1)).toEqual({ mode: "build" });
    expect(find("[data-dms-mockup-build-start]")).not.toBeNull();
    expect(asked).toEqual([]);

    await click('[data-dms-mockup-crumb="diagram"]');
    expect(runtime.route.query).toEqual({});
  });

  it("says what a build creates and updates, block by block, with the models, modules and comments that go with it, and what it leaves alone (fails when a block, a model a page points to or a page is missing, or a model no selected page reads is listed)", async () => {
    await mount();

    expect(group("toCreate")).toEqual(["customers"]);
    expect(changes("customers")).toEqual([
      "added: Active (KPI card), All customers (Table)",
    ]);
    expect(group("toUpdate")).toEqual(["quote", "stock"]);
    expect(changes("quote")).toEqual([
      "added: Discounts (Table)",
      "changed: dms.mockup.build_page.detail_icon, Lines (Table)",
      "removed: Notes (KPI card)",
    ]);
    expect(group("toSync")).toEqual(["leads", "lead"]);
    expect(texts("[data-dms-mockup-build-untouched] p")).toEqual([
      "Invoices, Home",
    ]);
    expect(texts("[data-dms-mockup-build-model] span:first-child")).toEqual([
      "Customer",
      "Quote",
    ]);
    expect(parts("[data-dms-mockup-build-module]")).toEqual([
      ["SaaS", "dms.mockup.build_page.module_install @antelopejs/dms-saas"],
    ]);
    expect(parts("[data-dms-mockup-build-comment]")).toEqual([
      ["Show the VAT", "Quote"],
    ]);
  });

  it("ticks every page but those to sync first, which offer the sync instead (fails when a page that changed in the app can be built)", async () => {
    await mount();

    expect(ticks()).toEqual([
      "customers on",
      "quote on",
      "stock on",
      "leads disabled",
      "lead disabled",
    ]);
    runtime.confirms.answer = false;
    await click('[data-dms-mockup-build-sync="leads"]');
    expect(runtime.confirms.asked).toHaveLength(1);
  });
});

describe("starting a build", () => {
  it("starts the ticked pages alone, then hands the build to the assistant (fails when an unticked page is approved, or the assistant is asked before the server holds the approval)", async () => {
    await mount();
    await viewer.publish("state", { ...STATE, title: "Shop admin" });
    await click('[data-dms-mockup-build-tick="quote"]');
    expect(texts("[data-dms-mockup-build-model]")).toEqual([]);

    await click("[data-dms-mockup-build-start]");

    expect(sent).toEqual([
      { method: "POST", path: "", pages: ["customers", "stock"] },
    ]);
    expect(asked).toEqual([
      { prompt: "demo", title: "Shop admin", source: "build" },
    ]);
    expect(states()).toEqual(["customers waiting", "stock waiting"]);
    expect(prompt()).toBeUndefined();
  });

  it("asks no assistant when the server refuses the build (fails when an agent starts on a build that is not approved)", async () => {
    await mount();
    runtime.authFetch.mockRejectedValueOnce(new Error("409"));

    await click("[data-dms-mockup-build-start]");

    expect(asked).toEqual([]);
    expect(runtime.toasts).toHaveLength(1);
    expect(find("[data-dms-mockup-build-start]")).not.toBeNull();
  });

  it("gives the prompt with the ticked pages when no assistant takes the build, until the user's agent reports (fails when the prompt names every page, or stays once the agent works)", async () => {
    isClaimed = false;
    await mount();
    await click('[data-dms-mockup-build-tick="stock"]');
    await click("[data-dms-mockup-build-start]");

    expect(prompt()).toBe(
      '/dms-mockup-build dms.mockup.prompt_build_started dms.mockup.prompt_mockup demo,"Customers", "Quote"',
    );

    await report(
      ["customers building", "quote waiting"],
      "2026-12-22T10:00:09.000Z",
    );
    expect(prompt()).toBeUndefined();
  });
});

describe("following a build", () => {
  it("moves each page as the agent reports it, with a failure's error, and runs that page again alone (fails when a report is dropped, or a retry restarts the pages built)", async () => {
    await mount({ mode: "build" }, ["customers waiting", "quote waiting"]);
    expect(find("[data-dms-mockup-build-retry]")).toBeNull();

    await report(["customers checking", "quote waiting"]);
    expect(states()).toEqual(["customers checking", "quote waiting"]);

    await report(["customers built", "quote failed: /lines answers 404"]);
    expect(states()).toEqual(["customers built", "quote failed"]);
    expect(texts("[data-dms-mockup-build-error]")).toEqual([
      "/lines answers 404",
    ]);

    await click("[data-dms-mockup-build-retry]");
    expect(sent).toEqual([
      { method: "POST", path: "/retry", pages: ["quote"] },
    ]);
    expect(asked).toEqual([
      {
        prompt: "demo",
        source: "build",
        target: { pageRef: "/quotes/:id" },
      },
    ]);
  });

  it("says when the last news came, and that the agent may have stopped after five minutes without any, but never of a build that is over (fails when a stopped agent looks at work)", async () => {
    await mount({ mode: "build" }, ["quote building"]);
    const news = () => texts("[data-dms-mockup-build-news]")[0];
    const isSilent = () => find("[data-dms-mockup-build-silent]") !== null;

    await vi.advanceTimersByTimeAsync(12_000);
    expect(news()).toContain("12 seconds ago");
    expect(isSilent()).toBe(false);
    await vi.advanceTimersByTimeAsync(4 * 60_000 + 47_000);
    expect(isSilent()).toBe(false);
    await vi.advanceTimersByTimeAsync(2000);
    expect(news()).toContain("5 minutes ago");
    expect(isSilent()).toBe(true);
    expect(find('[data-dms-mockup-build-retry="quote"]')).not.toBeNull();

    await report(["quote built"]);
    expect(isSilent()).toBe(false);
  });

  it("asks before it ends a build still going, not one that is over, and goes back to the choice (fails when a click drops a running build)", async () => {
    await mount({ mode: "build" }, ["quote building"]);
    runtime.confirms.answer = false;
    await click("[data-dms-mockup-build-end]");
    expect(runtime.confirms.asked).toHaveLength(1);
    expect(sent).toEqual([]);

    await report(["quote built"]);
    await click("[data-dms-mockup-build-end]");
    expect(runtime.confirms.asked).toHaveLength(1);
    expect(sent).toEqual([{ method: "DELETE", path: "", pages: undefined }]);
    expect(find("[data-dms-mockup-build-start]")).not.toBeNull();
  });

  it("opens the assistant's conversation while it builds, and reads as building on the diagram too (fails when the run is only seen on its page)", async () => {
    await mount({}, ["quote building"]);
    expect(texts("[data-dms-mockup-build]")).toEqual([
      "dms.mockup.build_running",
    ]);

    window.dispatchEvent(
      new CustomEvent(MOCKUP_ASSISTANT_RUN_EVENT, {
        detail: { mockup: "demo", source: "build", running: true },
      }),
    );
    await click("[data-dms-mockup-build]");
    expect(texts("[data-dms-mockup-build-hand-over]")).toEqual([
      "dms.mockup.build_page.conversation",
    ]);
    await click("[data-dms-mockup-build-hand-over]");
    expect(asked).toHaveLength(1);
  });
});
