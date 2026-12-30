// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useSiteLayout } from "../layers/dms-core/app/composables/page/useSiteLayout";
import {
  installMenuSyncRuntime,
  menuOf,
  settleMenuSync as settle,
} from "./helpers/menu-sync-runtime";

let runtime: ReturnType<typeof installMenuSyncRuntime>;

beforeEach(() => {
  runtime = installMenuSyncRuntime();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

it("lists a menu entry created after the page load and before the realtime stream first opens, whose menu-changed event no session received (catches a first opening that trusts the menu the page brought)", async () => {
  runtime.setServer(menuOf("Overview"));
  runtime.loadPage();
  await runtime.start();

  runtime.setServer(menuOf("Overview", "Project Alpha"));
  runtime.sessionId.value = "session-1";
  await settle();

  expect(useSiteLayout().siteLayoutTree.value).toEqual(
    menuOf("Overview", "Project Alpha").siteLayoutTree,
  );
});

it("reloads nothing on a first opening when the menu did not change since the page load, and asks for it once (catches a first opening that reloads the page and the menu on every load)", async () => {
  runtime.setServer(menuOf("Overview"));
  runtime.loadPage();
  await runtime.start();

  runtime.sessionId.value = "session-1";
  await settle();

  expect(runtime.reload).not.toHaveBeenCalled();
  expect(runtime.authFetch).toHaveBeenCalledOnce();
  expect(useSiteLayout().siteLayoutTree.value).toEqual(
    menuOf("Overview").siteLayoutTree,
  );
});

it("resyncs on a reopening even when the menu looks unchanged, since its events may have moved more than the menu (catches a reopening that only compares the menu)", async () => {
  runtime.setServer(menuOf("Overview"));
  runtime.loadPage();
  await runtime.start();
  runtime.sessionId.value = "session-1";
  await settle();

  runtime.sessionId.value = undefined;
  await settle();
  runtime.sessionId.value = "session-2";
  await settle();

  expect(runtime.reload).toHaveBeenCalled();
});
