// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { effectScope } from "vue";
import { useCopyFeedback } from "../layers/dms-ui/app/entries/composables/clipboard/useCopyFeedback";
import { installApiErrorRuntime } from "./helpers/api-error-runtime";
import { defined } from "./helpers/defined";

const writeText = vi.fn(async () => undefined);
const addToast = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  addToast.mockReset().mockReturnValue({ id: "toast" });
  vi.stubGlobal("useToast", () => ({ add: addToast }));
  installApiErrorRuntime();
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText },
    configurable: true,
  });
  writeText.mockClear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function inScope<T>(setup: () => T): T {
  return defined(effectScope().run(setup));
}

it("copies a text and marks its button copied for a moment", async () => {
  const clipboard = inScope(() => useCopyFeedback<string>());
  expect(await clipboard.copyText("--ui-primary", "--ui-primary")).toBe(true);

  expect(writeText).toHaveBeenCalledWith("--ui-primary");
  expect(clipboard.isCopied("--ui-primary")).toBe(true);
  expect(clipboard.isCopied("--ui-bg")).toBe(false);
  expect(clipboard.iconOf("--ui-primary")).toBe("i-ph-check");
  expect(clipboard.iconOf("--ui-bg")).toBe("i-ph-copy");

  vi.runAllTimers();
  expect(clipboard.isCopied("--ui-primary")).toBe(false);
});

it("keeps an acknowledging copy until it is reset", async () => {
  const clipboard = inScope(() => useCopyFeedback(Number.POSITIVE_INFINITY));
  await clipboard.copyText("codes", true);

  vi.runAllTimers();
  expect(clipboard.isCopied(true)).toBe(true);

  clipboard.reset();
  expect(clipboard.isCopied(true)).toBe(false);
});

it("says the copy failed where the browser has no clipboard, as over plain http, and marks nothing copied (fails when the button does nothing and says nothing)", async () => {
  Object.defineProperty(navigator, "clipboard", {
    value: undefined,
    configurable: true,
  });
  const clipboard = inScope(() => useCopyFeedback());

  expect(await clipboard.copyText("codes", true)).toBe(false);
  expect(clipboard.isCopied(true)).toBe(false);
  expect(addToast).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ title: "dms.button.copy_failed" }),
  );
});
