// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createApp, defineComponent, nextTick, reactive, type App } from "vue";
import {
  useMockupRoutePage,
  type MockupRoutePage,
} from "../layers/dms-ui/app/entries/composables/block-preview/useMockupRoutePage";

const VIEWER = "/studio/demo?page=orders";

/** The entry Inertia writes for a page it moves to: the page it draws again, remounting it, when back or forward returns there. */
const inertiaEntry = (url: string) => ({
  page: { component: "MockupViewer", url },
  scrollRegions: [],
});

/** Stands in for Inertia's client visit: a push naming no path keeps the path it is on, and a new entry holds its page. */
const push = vi.fn(async (to: { query: Record<string, string> }) => {
  const url = `${window.location.pathname}?${new URLSearchParams(to.query).toString()}`;
  window.history.pushState(inertiaEntry(url), "", url);
});

let app: App | undefined;
let viewer: MockupRoutePage;

function mountViewer(): void {
  app = createApp(
    defineComponent({
      setup() {
        viewer = useMockupRoutePage();
        return () => null;
      },
    }),
  );
  app.mount(document.createElement("div"));
}

/** Fires the event Inertia fires once a visit is done, as its missing-entry visit after back or forward. */
function finishVisit(): void {
  document.dispatchEvent(
    new CustomEvent("inertia:finish", { detail: { visit: {} } }),
  );
}

beforeEach(() => {
  push.mockClear();
  window.history.replaceState(inertiaEntry(VIEWER), "", VIEWER);
  vi.stubGlobal("useDmsRoute", () =>
    reactive({ path: "/studio/demo", query: { page: "orders" } }),
  );
  vi.stubGlobal("useDmsRouter", () => ({ push }));
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  vi.unstubAllGlobals();
});

it("takes Inertia's page out of the entry it opens on, and out of each page it opens, so back and forward keep the viewer mounted (fails when an entry keeps the page, which Inertia draws again by remounting the viewer and leaving Preview, or when a page change leaves /studio/<name> for another path or carries the name in the query)", async () => {
  mountViewer();
  expect(window.history.state).not.toHaveProperty("page");

  viewer.open("customers", "c-1");
  await nextTick();
  await Promise.resolve();

  expect(push).toHaveBeenCalledWith({
    query: { page: "customers", record: "c-1" },
  });
  expect(window.location.pathname).toBe("/studio/demo");
  expect(window.location.search).toBe("?page=customers&record=c-1");
  expect(window.history.state).not.toHaveProperty("page");
});

it("takes the page back out after the visit Inertia makes to an entry back or forward returned to (fails when the second return to an entry remounts the viewer)", () => {
  mountViewer();
  for (const _return of ["first", "second"]) {
    window.history.replaceState(inertiaEntry(VIEWER), "", VIEWER);

    finishVisit();

    expect(window.history.state).not.toHaveProperty("page");
  }
});

it("leaves the entries of other pages to Inertia, and stops once the viewer is gone (fails when the viewer strips the page of the page it left for)", () => {
  mountViewer();
  window.history.pushState(inertiaEntry("/studio"), "", "/studio");
  finishVisit();
  expect(window.history.state).toHaveProperty("page");

  window.history.pushState(inertiaEntry(VIEWER), "", VIEWER);
  app?.unmount();
  app = undefined;
  finishVisit();
  expect(window.history.state).toHaveProperty("page");
});
