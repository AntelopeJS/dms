// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { App } from "vue";
import {
  mountTableView,
  settleTable,
  tableViewRuntime,
} from "./helpers/table-view-runtime";

const TOTAL = 12;
const PAGE_SIZE = 2;
const FRAMES = 20;

const orders = Array.from({ length: TOTAL }, (_, index) => ({
  _id: `r${index + 1}`,
  name: `Order ${index + 1}`,
  secret: "s",
}));

let app: App | undefined;
let rowsFitting = 0;
let requests = 0;
let isRefusing = false;
const observers = new Set<ScreenObserver>();

const listedRows = () => document.querySelectorAll("tr[data-row-id]").length;

/** Reports a target when it is first observed, then only when its visibility changes, as browsers do. */
class ScreenObserver {
  private readonly seen = new Map<Element, boolean | undefined>();

  constructor(private readonly callback: (entries: object[]) => void) {
    observers.add(this);
  }

  observe(target: Element) {
    this.seen.set(target, undefined);
  }

  unobserve(target: Element) {
    this.seen.delete(target);
  }

  disconnect() {
    this.seen.clear();
  }

  frame() {
    const isIntersecting = listedRows() <= rowsFitting;
    const changed = [...this.seen]
      .filter(([, previous]) => previous !== isIntersecting)
      .map(([target]) => ({ isIntersecting, target, time: 1 }));
    for (const { target } of changed) this.seen.set(target, isIntersecting);
    if (changed.length > 0) this.callback(changed);
  }
}

beforeEach(async () => {
  observers.clear();
  localStorage.clear();
  requests = 0;
  isRefusing = false;
  await tableViewRuntime(
    async (_url: string, options?: { query?: { limit?: number } }) => {
      const limit = options?.query?.limit ?? PAGE_SIZE;
      requests += 1;
      if (isRefusing) throw new Error("offline");
      return {
        results: orders.slice(0, limit),
        total: TOTAL,
        offset: 0,
        limit,
      };
    },
  );
  vi.stubGlobal("IntersectionObserver", ScreenObserver);
});

afterEach(() => {
  app?.unmount();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

async function mountOnScreenOf(rows: number) {
  rowsFitting = rows;
  const mounted = await mountTableView({
    pagination: "infinite",
    pageSize: PAGE_SIZE,
  });
  app = mounted.app;
  document.body.append(mounted.container);
  await settleTable();
}

async function drawFrames() {
  for (let frame = 0; frame < FRAMES; frame += 1) {
    for (const observer of observers) observer.frame();
    await settleTable();
  }
}

it("fills a screen taller than two pages (fails when only a change of visibility loads a page)", async () => {
  await mountOnScreenOf(6);
  await drawFrames();
  expect(listedRows()).toBe(8);
});

it("stops once the footer left the screen (fails when every page loads the next)", async () => {
  await mountOnScreenOf(2);
  await drawFrames();
  expect(listedRows()).toBe(4);
});

it("does not retry a refused page by itself (fails when the end of a load asks again)", async () => {
  await mountOnScreenOf(6);
  isRefusing = true;
  const before = requests;
  await drawFrames();
  expect(requests - before).toBe(1);
});
