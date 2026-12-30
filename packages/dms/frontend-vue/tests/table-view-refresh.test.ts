// @vitest-environment jsdom
/**
 * A table view reads its rows again when they moved without a write through its
 * own routes: on each event of its `realtimeTopic`, and each time the page asks
 * its blocks to refresh (refreshPageBlocks), which waits for every block on the
 * page to finish reading.
 *
 * @packageDocumentation
 */
import { createApp, defineComponent, h } from "vue";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  startTableRealtime,
  stopTableRealtime,
  publishTableEvent,
} from "./helpers/table-runtime";
import { refreshPageBlocks } from "../layers/dms-ui/app/utils/blockRefresh";

const { useRefreshTriggers } =
  await import("../layers/dms-ui/app/entries/composables/blocks/useRefreshTriggers");

const UPLOADS_TOPIC = "media:uploads";
const mounted: Array<{ unmount: () => void }> = [];

function mountBlock(
  topic: string | string[] | undefined,
  read?: () => Promise<void>,
) {
  const onRefresh = read ? vi.fn(read) : vi.fn();
  const Block = defineComponent({
    setup() {
      useRefreshTriggers(topic, onRefresh);
      return () => h("div");
    },
  });
  const app = createApp(Block);
  app.mount(document.createElement("div"));
  mounted.push(app);
  return { onRefresh, unmount: () => app.unmount() };
}

beforeEach(startTableRealtime);

afterEach(async () => {
  mounted.splice(0).forEach((app) => app.unmount());
  await stopTableRealtime();
  vi.unstubAllGlobals();
});

it("refreshes on each page refresh while mounted", async () => {
  const block = mountBlock(undefined);
  await refreshPageBlocks();
  expect(block.onRefresh).toHaveBeenCalledTimes(1);

  block.unmount();
  mounted.length = 0;
  await refreshPageBlocks();
  expect(block.onRefresh).toHaveBeenCalledTimes(1);
});

it("refreshes on each event of any of its topics, not on a snapshot", async () => {
  const block = mountBlock([UPLOADS_TOPIC, "media:jobs"]);
  await publishTableEvent(UPLOADS_TOPIC);
  await publishTableEvent("media:jobs");
  await publishTableEvent(UPLOADS_TOPIC, true);
  expect(block.onRefresh).toHaveBeenCalledTimes(2);
  block.unmount();
  mounted.length = 0;
  await publishTableEvent(UPLOADS_TOPIC);
  expect(block.onRefresh).toHaveBeenCalledTimes(2);
});

it("reaches the table and a KPI of the same page on a page refresh, and waits for both", async () => {
  let finishTable = () => {};
  let finishKpi = () => {};
  const table = mountBlock(
    undefined,
    () =>
      new Promise<void>((resolve) => {
        finishTable = resolve;
      }),
  );
  const kpi = mountBlock(
    undefined,
    () =>
      new Promise<void>((resolve) => {
        finishKpi = resolve;
      }),
  );
  let settled = false;
  const refreshed = refreshPageBlocks().then(() => {
    settled = true;
  });
  expect(table.onRefresh).toHaveBeenCalledTimes(1);
  expect(kpi.onRefresh).toHaveBeenCalledTimes(1);
  await Promise.resolve();
  expect(settled).toBe(false);
  finishTable();
  await Promise.resolve();
  expect(settled).toBe(false);
  finishKpi();
  await refreshed;
  expect(settled).toBe(true);
});
