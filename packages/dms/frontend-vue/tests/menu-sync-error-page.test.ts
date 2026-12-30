// @vitest-environment jsdom
import { ref, type Ref } from "vue";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useSiteLayout } from "../layers/dms-core/app/composables/page/useSiteLayout";
import {
  installMenuSyncRuntime,
  menuOf,
  settleMenuSync as settle,
} from "./helpers/menu-sync-runtime";

const NOT_FOUND = 404;

let currentError: Ref<{ statusCode: number } | null>;
let runtime: ReturnType<typeof installMenuSyncRuntime>;

beforeEach(() => {
  currentError = ref<{ statusCode: number } | null>(null);
  runtime = installMenuSyncRuntime({
    errorRef: currentError,
    onReload: () => {
      throw new Error(`Site layout reload failed (${NOT_FOUND})`);
    },
  });
  vi.stubGlobal("useApiErrorPresenter", () => ({
    resolveError: () => undefined,
  }));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

it("reads the menu alone, without reloading the page, while an error card is on screen (catches a resync that reloads the address which answered the 404, and logs its failure)", async () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
  runtime.setServer(menuOf("Overview"));
  runtime.loadPage();
  currentError.value = { statusCode: NOT_FOUND };
  await runtime.start();

  runtime.setServer(menuOf("Overview", "Project Alpha"));
  runtime.sessionId.value = "session-1";
  await settle();

  expect(runtime.reload).not.toHaveBeenCalled();
  expect(error).not.toHaveBeenCalled();
  expect(useSiteLayout().siteLayoutTree.value).toEqual(
    menuOf("Overview", "Project Alpha").siteLayoutTree,
  );
});
