// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick, type Ref } from "vue";
import { useLeaveGuard } from "../layers/dms-core/app/composables/leave-guard/useLeaveGuard";
import { useSiteLayout } from "../layers/dms-core/app/composables/page/useSiteLayout";
import { resolveComparisonRange } from "../layers/dms-core/app/composables/period/compareResolvers";
import { resolvePresetRange } from "../layers/dms-core/app/composables/period/presetResolvers";
import {
  isComposedText,
  resolveComposedText,
  type ComposedTextTranslate,
} from "../layers/dms-core/app/utils/composedText";
import { runDeduped } from "../layers/dms-core/app/utils/dedupedRefresh";
import { focusFirstFormError } from "../layers/dms-core/app/composables/useFormValidation";
import { useFieldErrors } from "../layers/dms-core/app/composables/useFieldErrors";
import { sharedDmsState, type StateValue } from "./state-stub";

describe("useLeaveGuard", () => {
  afterEach(() => {
    const { clearGuards } = useLeaveGuard();
    clearGuards("drawer-a");
    clearGuards("drawer-b");
  });

  it("runs guards in registration order and stops on false or throw", async () => {
    const { addGuard, executeGuards } = useLeaveGuard();
    const order: string[] = [];

    addGuard("drawer-a", async () => {
      order.push("first");
      return true;
    });
    addGuard("drawer-a", () => {
      order.push("second");
      return false;
    });
    addGuard("drawer-a", () => {
      order.push("third");
      return true;
    });

    expect(await executeGuards("drawer-a")).toBe(false);
    expect(order).toEqual(["first", "second"]);

    const { clearGuards } = useLeaveGuard();
    clearGuards("drawer-a");
    order.length = 0;

    addGuard("drawer-a", () => {
      order.push("boom");
      throw new Error("guard failed");
    });
    addGuard("drawer-a", () => {
      order.push("after-boom");
      return true;
    });

    expect(await executeGuards("drawer-a")).toBe(false);
    expect(order).toEqual(["boom"]);
  });

  it("unregisters safely, supports double removal, and isolates containers", async () => {
    const { addGuard, executeGuards, clearGuards } = useLeaveGuard();
    const calls: string[] = [];

    const stopFirst = addGuard("drawer-a", () => {
      calls.push("a1");
      return true;
    });
    addGuard("drawer-a", () => {
      calls.push("a2");
      return true;
    });
    addGuard("drawer-b", () => {
      calls.push("b1");
      return false;
    });

    stopFirst();
    stopFirst();

    expect(await executeGuards("drawer-a")).toBe(true);
    expect(calls).toEqual(["a2"]);
    expect(await executeGuards("drawer-b")).toBe(false);

    clearGuards("drawer-b");
    expect(await executeGuards("drawer-b")).toBe(true);
    expect(await executeGuards("unknown-container")).toBe(true);
  });

  it("keeps running the current snapshot when a guard removes itself or adds another", async () => {
    const { addGuard, executeGuards } = useLeaveGuard();
    const calls: string[] = [];

    let stopSelf: () => void = () => {};
    stopSelf = addGuard("drawer-a", () => {
      calls.push("self");
      stopSelf();
      addGuard("drawer-a", () => {
        calls.push("added-during-run");
        return true;
      });
      return true;
    });
    addGuard("drawer-a", () => {
      calls.push("next");
      return true;
    });

    expect(await executeGuards("drawer-a")).toBe(true);
    expect(calls).toEqual(["self", "next"]);

    calls.length = 0;
    expect(await executeGuards("drawer-a")).toBe(true);
    expect(calls).toEqual(["next", "added-during-run"]);
  });
});

describe("useSiteLayout", () => {
  const state = new Map<string, Ref<StateValue>>();
  const authFetch = vi.fn();

  const layoutPayload = (isOwner: boolean) => ({
    siteLayout: { pages: { "/home": { fullId: "home" } }, categories: {} },
    siteLayoutTree: { children: {}, childrenOrders: [] },
    quickActions: { actions: [] },
    modules: {},
    isOwner,
  });

  beforeEach(() => {
    state.clear();
    authFetch.mockReset();
    const app = {};
    vi.stubGlobal("useDmsApp", () => app);
    vi.stubGlobal("useDmsState", sharedDmsState(state));
    vi.stubGlobal("useAuthFetch", () => ({ $authFetch: authFetch }));
    vi.stubGlobal("useApiErrorPresenter", () => ({
      resolveError: () => ({ message: "failed" }),
    }));
    vi.stubGlobal("showDmsError", vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("exposes the exact public API without leaking internal request helpers", () => {
    const layout = useSiteLayout();
    expect(Object.keys(layout).sort()).toEqual([
      "differsFromServer",
      "findMatchingRoute",
      "findMatchingRouteOrCategory",
      "isLoading",
      "isOwner",
      "loadPageLayout",
      "loadSiteLayout",
      "loadingError",
      "modules",
      "pageLayouts",
      "probeAndCommitRoute",
      "quickActions",
      "refresh",
      "refreshIfStale",
      "resync",
      "siteLayout",
      "siteLayoutTree",
    ]);
  });

  it("loads, refreshes, skips fresh refreshIfStale, and detects server drift", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: 1_000_000 });
    try {
      authFetch.mockResolvedValueOnce(layoutPayload(false));
      const layout = useSiteLayout();
      await layout.loadSiteLayout();
      expect(layout.isOwner.value).toBe(false);
      expect(authFetch).toHaveBeenCalledTimes(1);

      await layout.refreshIfStale();
      expect(authFetch).toHaveBeenCalledTimes(1);

      authFetch.mockResolvedValueOnce(layoutPayload(true));
      expect(await layout.differsFromServer()).toBe(true);
      expect(layout.isOwner.value).toBe(false);

      vi.setSystemTime(1_000_000 + 301_000);
      authFetch.mockResolvedValueOnce(layoutPayload(true));
      await layout.refreshIfStale();
      expect(layout.isOwner.value).toBe(true);
      expect(authFetch).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("period resolvers", () => {
  it("resolves elapsed endOfDay consistently across previous-period and previous-year", () => {
    const now = new Date(2026, 2, 18, 14, 30, 0, 0);
    const thisMonth = resolvePresetRange("this-month", now, {
      from: now,
      to: now,
    });
    expect(thisMonth).not.toBeNull();
    if (!thisMonth) return;

    const prevPeriod = resolveComparisonRange(
      "previous-period",
      thisMonth,
      null,
      { preset: "this-month", now },
    );
    expect(prevPeriod).toEqual({
      from: new Date(2026, 1, 1, 0, 0, 0, 0),
      to: new Date(2026, 1, 18, 23, 59, 59, 999),
    });

    const prevYear = resolveComparisonRange("previous-year", thisMonth, null, {
      preset: "this-month",
      now,
    });
    expect(prevYear).toEqual({
      from: new Date(2025, 2, 1, 0, 0, 0, 0),
      to: new Date(2025, 2, 18, 23, 59, 59, 999),
    });
  });

  it("handles none, custom, null range, and full-period comparisons", () => {
    const range = {
      from: new Date(2026, 4, 1, 0, 0, 0, 0),
      to: new Date(2026, 4, 31, 23, 59, 59, 999),
    };
    const custom = {
      from: new Date(2026, 0, 1, 0, 0, 0, 0),
      to: new Date(2026, 0, 31, 23, 59, 59, 999),
    };

    expect(resolveComparisonRange("none", range, custom)).toBeNull();
    expect(resolveComparisonRange("previous-period", null, custom)).toBeNull();
    expect(resolveComparisonRange("custom", range, custom)).toEqual(custom);
    expect(resolveComparisonRange("previous-period", range, custom)).toEqual({
      from: new Date(2026, 3, 1, 0, 0, 0, 0),
      to: new Date(2026, 3, 30, 23, 59, 59, 999),
    });
    expect(resolveComparisonRange("previous-year", range, custom)).toEqual({
      from: new Date(2025, 4, 1, 0, 0, 0, 0),
      to: new Date(2025, 4, 31, 23, 59, 59, 999),
    });
  });
});

describe("resolveComposedText", () => {
  const translate: ComposedTextTranslate = (key, named) =>
    `${key}:${JSON.stringify(named)}`;

  it("falls back to stringifying unknown runtime param values", () => {
    const payload: unknown = JSON.parse(
      '{"key":"$demo.msg","params":{"a":{"type":"future-kind","value":42},"b":{"type":"future-kind"},"count":{"type":"count","value":3}}}',
    );
    if (!isComposedText(payload)) throw new Error("expected ComposedText");
    expect(resolveComposedText(payload, { translate, locale: "en-GB" })).toBe(
      'demo.msg:{"a":"42","b":"","count":"3"}',
    );
  });
});

describe("runDeduped", () => {
  it("coalesces concurrent calls and clears the slot after resolve or reject", async () => {
    const holder: Record<PropertyKey, Promise<string> | null | undefined> = {};
    const first = Promise.withResolvers<string>();
    const task = vi.fn(() => first.promise);

    const p1 = runDeduped(holder, "refresh", task);
    const p2 = runDeduped(holder, "refresh", task);
    expect(p1).toBe(p2);
    expect(task).toHaveBeenCalledTimes(1);

    first.resolve("ok");
    expect(await p1).toBe("ok");
    expect(holder.refresh).toBeNull();

    const failing = vi.fn(() => Promise.reject(new Error("boom")));
    await expect(runDeduped(holder, "refresh", failing)).rejects.toThrow(
      "boom",
    );
    expect(holder.refresh).toBeNull();

    const second = vi.fn(async () => "fresh");
    expect(await runDeduped(holder, "refresh", second)).toBe("fresh");
    expect(holder.refresh).toBeNull();
  });
});

describe("focusFirstFormError and useFieldErrors focus", () => {
  afterEach(() => {
    document.body.innerHTML = "";
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("focuses the earliest errored control in document order", () => {
    vi.useFakeTimers();
    document.body.innerHTML = '<input id="a"><input id="b">';
    focusFirstFormError([{ id: "b" }, { id: "a" }]);
    vi.runAllTimers();
    expect(document.activeElement?.id).toBe("a");
  });

  it("focuses a field control by id or getter on setError and applyApiError", async () => {
    vi.stubGlobal("useApiErrorPresenter", () => ({
      resolveError: (message: string) => ({ message }),
      presentError: vi.fn(),
    }));
    document.body.innerHTML = '<input id="email-input"><input id="name-input">';
    const nameInput = document.getElementById("name-input");
    const fieldErrors = useFieldErrors({
      fields: {
        email: "email-input",
        name: () => nameInput,
      },
    });

    await fieldErrors.setError("email", "Bad email");
    expect(document.activeElement?.id).toBe("email-input");

    const handled = await fieldErrors.applyApiError({
      statusCode: 400,
      data: { field: "name", message: "Required" },
    });
    expect(handled).toBe(true);
    await nextTick();
    expect(document.activeElement).toBe(nameInput);
  });
});
