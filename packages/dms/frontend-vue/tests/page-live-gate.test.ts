// @vitest-environment jsdom
/**
 * The Direct / Pause valve of a page declared with `live`: in Direct a block
 * refetches on its events at most once per `maxRate` (the last event of a
 * burst included), paused it requests nothing and counts what it missed, and
 * resuming refetches once each block that missed something. The choice is
 * kept per page in the browser, and a page without `live` is untouched.
 *
 * @packageDocumentation
 */
import { createApp, defineComponent, h } from "vue";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { liveShellRuntime } from "./helpers/live-shell-runtime";
import {
  refreshLivePageBlocks,
  refreshPageBlocks,
} from "../layers/dms-ui/app/utils/blockRefresh";
import {
  createPageLiveController,
  type PageLiveController,
} from "../layers/dms-ui/app/entries/composables/live/pageLiveController";
import { setCurrentPageLive } from "../layers/dms-ui/app/entries/composables/live/currentPageLive";
import { usePageLive } from "../layers/dms-ui/app/composables/live/usePageLive";

const realtime = liveShellRuntime();

const { useRefreshTriggers } =
  await import("../layers/dms-ui/app/entries/composables/blocks/useRefreshTriggers");

const PAGE = "monitoring.logs";
const TOPIC = "api:requests";
const MAX_RATE_SECONDS = 5;
const MAX_RATE_MS = MAX_RATE_SECONDS * 1000;
const mounted: Array<{ unmount: () => void }> = [];
const controllers: PageLiveController[] = [];

function publish(topic = TOPIC, payload?: { ids: string[] }) {
  return realtime.publish(topic, payload);
}

function mountGatedBlock(topic: string | null = TOPIC) {
  const onRefresh = vi.fn();
  let gate!: ReturnType<typeof useRefreshTriggers>;
  const app = createApp(
    defineComponent({
      setup() {
        gate = useRefreshTriggers(topic ?? undefined, onRefresh);
        return () => h("div");
      },
    }),
  );
  app.mount(document.createElement("div"));
  mounted.push(app);
  return { gate, onRefresh };
}

function mountBlock(topic?: string | null) {
  return mountGatedBlock(topic).onRefresh;
}

function installLive(maxRate?: number): PageLiveController {
  const controller = createPageLiveController(PAGE, { maxRate });
  controllers.push(controller);
  setCurrentPageLive(controller);
  return controller;
}

beforeEach(async () => {
  vi.stubGlobal("isDmsHydrating", () => false);
  vi.useFakeTimers();
  await realtime.start();
  window.localStorage.clear();
});

afterEach(async () => {
  mounted.splice(0).forEach((app) => app.unmount());
  controllers.splice(0).forEach((controller) => controller.dispose());
  setCurrentPageLive(null);
  await realtime.stop();
  vi.useRealTimers();
});

it("leaves a page without live as it was: every event refetches", async () => {
  const onRefresh = mountBlock();
  await publish();
  await publish();
  const refreshed = refreshPageBlocks();
  refreshLivePageBlocks();
  expect(onRefresh).toHaveBeenCalledTimes(4);
  expect(usePageLive().isEnabled.value).toBe(false);
  expect(usePageLive().isLive.value).toBe(true);
  await refreshed;
});

it("refetches on each event in Direct when no maxRate is set", async () => {
  installLive();
  const onRefresh = mountBlock();
  await publish();
  await publish();
  expect(onRefresh).toHaveBeenCalledTimes(2);
});

it("in Direct, refetches at most once per maxRate, the last event trailing", async () => {
  installLive(MAX_RATE_SECONDS);
  const onRefresh = mountBlock();

  await publish();
  expect(onRefresh).toHaveBeenCalledTimes(1);

  vi.advanceTimersByTime(1000);
  await publish();
  vi.advanceTimersByTime(1000);
  await publish();
  expect(onRefresh).toHaveBeenCalledTimes(1);

  vi.advanceTimersByTime(MAX_RATE_MS - 2000);
  expect(onRefresh).toHaveBeenCalledTimes(2);

  vi.advanceTimersByTime(MAX_RATE_MS * 2);
  expect(onRefresh).toHaveBeenCalledTimes(2);
});

it("caps each block on its own", async () => {
  installLive(MAX_RATE_SECONDS);
  const first = mountBlock();
  const second = mountBlock("api:routes");
  await publish();
  await publish("api:routes");
  expect(first).toHaveBeenCalledTimes(1);
  expect(second).toHaveBeenCalledTimes(1);
});

it("in Pause, requests nothing and counts the events per block", async () => {
  const live = installLive();
  const logs = mountBlock();
  const chart = mountBlock();
  const routes = mountBlock("api:routes");
  live.pause();

  await publish();
  await publish();
  refreshLivePageBlocks();
  vi.advanceTimersByTime(60_000);

  expect(logs).not.toHaveBeenCalled();
  expect(chart).not.toHaveBeenCalled();
  expect(routes).not.toHaveBeenCalled();

  expect(live.missedCount.value).toBe(3);
  expect(usePageLive().isPaused.value).toBe(true);
});

it("counts a row once when a message repeats its id", async () => {
  const live = installLive(MAX_RATE_SECONDS);
  mountBlock();
  live.pause();
  await publish(TOPIC, { ids: ["a", "a", "b"] });
  expect(live.missedCount.value).toBe(2);
  await publish(TOPIC, { ids: ["b", "c"] });
  expect(live.missedCount.value).toBe(3);
});

it("refreshes on a user's refreshPageBlocks even while paused", async () => {
  const live = installLive(MAX_RATE_SECONDS);
  const onRefresh = mountBlock();
  live.pause();
  await publish();
  expect(live.missedCount.value).toBe(1);

  const refreshed = refreshPageBlocks();
  expect(onRefresh).toHaveBeenCalledTimes(1);
  expect(live.isPaused.value).toBe(true);

  live.resume();
  expect(onRefresh).toHaveBeenCalledTimes(1);
  await refreshed;
});

it("caps a live refresh like a realtime event in Direct", () => {
  installLive(MAX_RATE_SECONDS);
  const onRefresh = mountBlock(null);
  refreshLivePageBlocks();
  refreshLivePageBlocks();
  expect(onRefresh).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(MAX_RATE_MS);
  expect(onRefresh).toHaveBeenCalledTimes(2);
});

it("on resume, refetches once each block that missed an event", async () => {
  const live = installLive(MAX_RATE_SECONDS);
  const logs = mountBlock();
  const routes = mountBlock("api:routes");
  await publish("api:routes");
  routes.mockClear();
  live.pause();

  await publish();
  await publish();
  await publish();
  live.resume();

  expect(logs).toHaveBeenCalledTimes(1);
  expect(routes).not.toHaveBeenCalled();
  expect(live.missedCount.value).toBe(0);
  vi.advanceTimersByTime(MAX_RATE_MS);
  expect(logs).toHaveBeenCalledTimes(1);
});

it("keeps a trailing refetch the pause interrupted for the resume", async () => {
  const live = installLive(MAX_RATE_SECONDS);
  const onRefresh = mountBlock();
  await publish();
  await publish();
  live.pause();
  vi.advanceTimersByTime(MAX_RATE_MS);
  expect(onRefresh).toHaveBeenCalledTimes(1);
  expect(live.missedCount.value).toBe(1);

  live.resume();
  expect(onRefresh).toHaveBeenCalledTimes(2);
});

it("reads what a block owes once, an interval after the page opened, the events meanwhile included (fails when the owed read runs beside the page's load, or an event adds a second one)", async () => {
  installLive(MAX_RATE_SECONDS);
  const { gate, onRefresh } = mountGatedBlock();
  vi.advanceTimersByTime(1000);

  gate.owe();
  await publish();
  vi.advanceTimersByTime(MAX_RATE_MS - 1001);
  expect(onRefresh).not.toHaveBeenCalled();

  vi.advanceTimersByTime(1);
  expect(onRefresh).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(MAX_RATE_MS * 2);
  expect(onRefresh).toHaveBeenCalledTimes(1);
});

it("counts what a block owes later on from its last read, and reads at once when that is an interval old (fails when the wait always starts from the page's opening, or from the moment it is owed)", async () => {
  installLive(MAX_RATE_SECONDS);
  const { gate, onRefresh } = mountGatedBlock();
  vi.advanceTimersByTime(MAX_RATE_MS * 10);
  await publish();
  expect(onRefresh).toHaveBeenCalledTimes(1);

  vi.advanceTimersByTime(2000);
  gate.owe();
  vi.advanceTimersByTime(MAX_RATE_MS - 2001);
  expect(onRefresh).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(1);
  expect(onRefresh).toHaveBeenCalledTimes(2);

  vi.advanceTimersByTime(MAX_RATE_MS);
  gate.owe();
  expect(onRefresh).toHaveBeenCalledTimes(3);
});

it.each(["pause", "hold"])(
  "keeps a waiting owed read through a %s and makes it once when that ends, counting nothing missed (fails when the interruption drops the read or lets it run)",
  (interruption) => {
    const live = installLive(MAX_RATE_SECONDS);
    const { gate, onRefresh } = mountGatedBlock();
    gate.owe();

    if (interruption === "pause") live.pause();
    else gate.setHeld(true);
    vi.advanceTimersByTime(MAX_RATE_MS * 2);
    expect(onRefresh).not.toHaveBeenCalled();
    expect(gate.missed.value).toBe(0);
    expect(live.missedCount.value).toBe(0);

    if (interruption === "pause") live.resume();
    else gate.setHeld(false);
    expect(onRefresh).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(MAX_RATE_MS * 2);
    expect(onRefresh).toHaveBeenCalledTimes(1);
  },
);

it("reads at once what a block owes on a page without maxRate (fails when a page without a rate waits for one)", () => {
  installLive();
  const { gate, onRefresh } = mountGatedBlock();
  gate.owe();
  expect(onRefresh).toHaveBeenCalledTimes(1);
});

it("dates the page's last update from its refetches", async () => {
  const live = installLive();
  mountBlock();
  const before = live.lastUpdatedAt.value;
  vi.advanceTimersByTime(4000);
  await publish();
  expect(live.lastUpdatedAt.value).toBe(before + 4000);
});

it("keeps the date of its last read when it resumes with the stream down (fails when a resume that read nothing counts as a read)", () => {
  const live = installLive(MAX_RATE_SECONDS);
  live.setStreamConnected(false);
  const before = live.lastUpdatedAt.value;
  live.setHidden(true);
  vi.advanceTimersByTime(60_000);
  live.setHidden(false);
  expect(live.lastUpdatedAt.value).toBe(before);
});

const DAY_MS = 86_400_000;
const SLOW_RATE_MS = 60_000;

/** A page with a rate over a week or more only, its stream down. */
function pollingOverLongPeriods() {
  const poll = vi.fn();
  const live = createPageLiveController(
    PAGE,
    { slowRateAfter: { period: "7d", maxRate: SLOW_RATE_MS / 1000 } },
    { poll },
  );
  controllers.push(live);
  live.setStreamConnected(false);
  const selector = Symbol("period");
  return {
    poll,
    show: (days: number | null) =>
      live.reportPeriodSpan(selector, days === null ? null : days * DAY_MS),
  };
}

it.each([
  ["a shorter period", 1],
  ["the end of its period selector", null],
])(
  "stops polling once %s leaves it without a rate (fails when the next poll waits 0 ms, over and over)",
  async (_change, days) => {
    const { poll, show } = pollingOverLongPeriods();
    show(30);
    await vi.advanceTimersByTimeAsync(SLOW_RATE_MS);
    expect(poll).toHaveBeenCalledTimes(1);
    show(days);
    for (let tick = 0; tick < 5; tick++) {
      await vi.advanceTimersByTimeAsync(SLOW_RATE_MS);
    }
    expect(poll).toHaveBeenCalledTimes(1);
  },
);

it("starts polling once a longer period gives it a rate, and keeps its clock over the next change (fails when only the stream starts the clock, or a new span restarts it)", async () => {
  const { poll, show } = pollingOverLongPeriods();
  show(1);
  await vi.advanceTimersByTimeAsync(SLOW_RATE_MS);
  expect(poll).not.toHaveBeenCalled();
  show(30);
  await vi.advanceTimersByTimeAsync(SLOW_RATE_MS / 2);
  show(null);
  show(60);
  await vi.advanceTimersByTimeAsync(SLOW_RATE_MS / 2);
  expect(poll).toHaveBeenCalledTimes(1);
});

it("remembers the choice per page in the browser", () => {
  installLive().pause();
  expect(createPageLiveController(PAGE, {}).isPaused.value).toBe(true);
  expect(createPageLiveController("monitoring.routes", {}).isPaused.value).toBe(
    false,
  );

  createPageLiveController(PAGE, {}).resume();
  expect(createPageLiveController(PAGE, {}).isPaused.value).toBe(false);
});

it("follows the page through usePageLive", () => {
  installLive();
  const state = usePageLive();
  expect(state.isEnabled.value).toBe(true);
  state.pause();
  expect(state.isPaused.value).toBe(true);
  expect(state.isLive.value).toBe(false);
  state.toggle();
  expect(state.isPaused.value).toBe(false);
});
