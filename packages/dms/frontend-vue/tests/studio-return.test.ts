import { shallowRef, type ShallowRef } from "vue";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Middleware = (
  to: { path: string },
  from: { path: string; fullPath: string },
) => void;

const state = new Map<string, ShallowRef<string>>();
let middleware: Middleware;

beforeEach(async () => {
  vi.resetModules();
  state.clear();
  vi.stubGlobal("defineDmsMiddleware", (handler: Middleware) => {
    middleware = handler;
    return handler;
  });
  vi.stubGlobal(
    "useDmsState",
    (key: string, init: () => string): ShallowRef<string> => {
      const found = state.get(key) ?? shallowRef(init());
      state.set(key, found);
      return found;
    },
  );
  await import("../layers/dms-layout/app/middleware/studio-return.global");
});

const from = (fullPath: string) => ({
  path: fullPath.replace(/[?#].*$/, ""),
  fullPath,
});
const recorded = async () =>
  (
    await import("../layers/dms-ui/app/entries/composables/layout/studioReturn")
  ).useStudioReturn().value;

describe("the Studio's return page", () => {
  it("records the page, query included, a navigation into the Studio leaves (fails on a recording of the Studio's own path, or without the query)", async () => {
    middleware({ path: "/studio" }, from("/orders?tab=open"));
    expect(await recorded()).toBe("/orders?tab=open");
  });

  it("records on a way into any page of the Studio (fails on a match of the list's path alone)", async () => {
    middleware({ path: "/studio/demo" }, from("/orders"));
    expect(await recorded()).toBe("/orders");
  });

  it("keeps the page recorded while the user moves inside the Studio (fails on a recording of every navigation, which makes Back to app lead into the Studio)", async () => {
    middleware({ path: "/studio" }, from("/orders"));
    middleware({ path: "/studio/new" }, from("/studio"));
    middleware({ path: "/studio/demo" }, from("/studio/new"));
    expect(await recorded()).toBe("/orders");
  });

  it("ignores a navigation outside the Studio (fails on a recording of the app's own navigations)", async () => {
    middleware({ path: "/settings" }, from("/orders"));
    expect(await recorded()).toBe("/");
  });

  it("records the newest entry, so each visit returns to its own page (fails on a first-entry-wins recording)", async () => {
    middleware({ path: "/studio" }, from("/orders"));
    middleware({ path: "/dashboard" }, from("/studio"));
    middleware({ path: "/studio" }, from("/dashboard"));
    expect(await recorded()).toBe("/dashboard");
  });

  it("does not take /studios or /studiox for the Studio (fails on a prefix match without the slash)", async () => {
    middleware({ path: "/studiox" }, from("/orders"));
    expect(await recorded()).toBe("/");
  });
});
