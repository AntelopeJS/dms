// @vitest-environment jsdom
import { createApp, defineComponent, h, nextTick } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useMockupSession } from "../layers/dms-ui/app/entries/composables/block-preview/useMockupSession";
import type {
  MockupPageState,
  MockupState,
} from "../layers/dms-ui/app/entries/utils/mockup";
import type { MockupAnnotation } from "../layers/dms-ui/app/entries/utils/mockupAnnotations";
import {
  applyStatePatch,
  parseStatePatch,
  type MockupStatePatch,
} from "../layers/dms-ui/app/entries/utils/mockupStatePatch";
import { fetchClient } from "./fixtures/fetchClient";
import { FakeEventSource } from "./helpers/mockup-runtime";

function page(id: string, title = id): MockupPageState {
  return {
    id,
    title,
    place: { kind: "app" },
    options: {},
    tree: [],
    paths: {},
  };
}

function stateOf(
  pages: MockupPageState[],
  rest: Partial<MockupState> = {},
): MockupState {
  return { name: "desk", revision: 1, pages, issues: [], ...rest };
}

/** What the fake backend answers a read with: the state, or the notes of the mockup. */
type Answer = MockupState | { annotations: MockupAnnotation[] };

/** The parts of a patch a test writes, whatever they hold. */
interface PatchParts {
  set?: unknown;
  unset?: unknown;
  pages?: unknown;
}

const HOME = page("home");
const ORDERS = page("orders");
const REPORT = page("report");

describe("applying the patch of a state", () => {
  it("replaces the page that changed and keeps every other page as the object it was (fails when a patch rebuilds the pages it leaves alone)", () => {
    const state = stateOf([HOME, ORDERS, REPORT]);
    const retitled = page("orders", "Orders, retitled");

    const next = applyStatePatch(state, {
      from: 1,
      revision: 2,
      pages: { changed: [retitled], removed: [] },
    });

    expect(next?.revision).toBe(2);
    expect(next?.pages[0]).toBe(HOME);
    expect(next?.pages[1]).toBe(retitled);
    expect(next?.pages[2]).toBe(REPORT);
    expect(state.pages[1]).toBe(ORDERS);
  });

  it("keeps the state's own page list when the patch brings no pages (fails when a patch with only a revision empties the pages)", () => {
    const state = stateOf([HOME, ORDERS]);

    const next = applyStatePatch(state, { from: 1, revision: 5 });

    expect(next?.pages).toBe(state.pages);
    expect(next?.revision).toBe(5);
  });

  it("puts a page that came where the order says, and drops the pages that went (fails when a removed page stays, or a new one lands last whatever the order)", () => {
    const state = stateOf([HOME, ORDERS, REPORT]);
    const added = page("invoices");

    const next = applyStatePatch(state, {
      from: 1,
      revision: 2,
      pages: {
        changed: [added],
        removed: ["orders"],
        order: ["invoices", "home", "report"],
      },
    });

    expect(next?.pages).toEqual([added, HOME, REPORT]);
    expect(next?.pages[1]).toBe(HOME);
    expect(next?.pages[2]).toBe(REPORT);
  });

  it("reorders the pages it was given without resending them, each page the object it was (fails when a reorder rebuilds the pages)", () => {
    const state = stateOf([HOME, ORDERS, REPORT]);

    const next = applyStatePatch(state, {
      from: 1,
      revision: 2,
      pages: { changed: [], removed: [], order: ["report", "home", "orders"] },
    });

    expect(next?.pages).toEqual([REPORT, HOME, ORDERS]);
    expect(
      next?.pages.map(
        (moved) => moved === REPORT || moved === HOME || moved === ORDERS,
      ),
    ).toEqual([true, true, true]);
  });

  it("sets the fields the patch sets and drops the ones it unsets, and leaves the others (fails when an unset field stays, or a set one is lost)", () => {
    const state = stateOf([HOME], {
      title: "Desk",
      connection: "crm",
      categories: [{ id: "a", title: "A" }],
    });

    const next = applyStatePatch(state, {
      from: 1,
      revision: 2,
      set: { title: "Desk, renamed" },
      unset: ["connection"],
    });

    expect(next).toEqual({
      name: "desk",
      revision: 2,
      pages: [HOME],
      issues: [],
      title: "Desk, renamed",
      categories: [{ id: "a", title: "A" }],
    });
    expect(next).not.toHaveProperty("connection");
  });

  it("applies to nothing a patch whose order names a page the state lacks and the patch does not bring (fails when it draws a hole in the pages)", () => {
    const state = stateOf([HOME]);

    expect(
      applyStatePatch(state, {
        from: 1,
        revision: 2,
        pages: { changed: [], removed: [], order: ["home", "ghost"] },
      }),
    ).toBeUndefined();
  });

  it("applies to nothing a patch that was diffed against another revision than the state holds, whatever else it holds (fails when a patch is applied to a state it does not lead on from, which leaves the pages silently wrong)", () => {
    const state = stateOf([HOME, ORDERS], { revision: 4 });
    const patch: MockupStatePatch = {
      from: 3,
      revision: 5,
      pages: { changed: [page("orders", "Orders, retitled")], removed: [] },
    };

    expect(applyStatePatch(state, patch)).toBeUndefined();
    expect(applyStatePatch(state, { ...patch, from: 4 })?.revision).toBe(5);
    expect(applyStatePatch(state, { ...patch, from: 5 })).toBeUndefined();
  });
});

describe("reading the patch of a stream event", () => {
  const valid: MockupStatePatch = {
    from: 2,
    revision: 3,
    set: { title: "Desk" },
    unset: ["connection"],
    pages: {
      changed: [ORDERS],
      removed: ["report"],
      order: ["home", "orders"],
    },
  };

  it("reads a patch whose every part is well formed, as the JSON of the stream carries it (fails when a part of a patch, its base revision, fields, dropped fields, pages or order, is lost on the way through JSON)", () => {
    expect(parseStatePatch(JSON.parse(JSON.stringify(valid)))).toEqual(valid);
    expect(parseStatePatch({ from: 3, revision: 4 })).toEqual({
      from: 3,
      revision: 4,
    });
  });

  it("refuses a patch whose revision, field, page or ids are not what a state holds (fails when a malformed patch reaches the viewer's state)", () => {
    const refused = (parts: PatchParts) =>
      parseStatePatch({ from: 0, revision: 1, ...parts });

    expect(parseStatePatch({ set: {} })).toBeUndefined();
    expect(parseStatePatch({ from: 2, revision: "3" })).toBeUndefined();
    expect(parseStatePatch({ revision: 3 })).toBeUndefined();
    expect(parseStatePatch({ from: "2", revision: 3 })).toBeUndefined();
    expect(refused({ set: { pages: [] } })).toBeUndefined();
    expect(refused({ set: { title: 4 } })).toBeUndefined();
    expect(refused({ set: { categories: [{ id: 1 }] } })).toBeUndefined();
    expect(refused({ unset: ["issues"] })).toBeUndefined();
    expect(refused({ unset: ["ghost"] })).toBeUndefined();
    expect(
      refused({ pages: { changed: [{ id: "x" }], removed: [] } }),
    ).toBeUndefined();
    expect(refused({ pages: { changed: [], removed: [3] } })).toBeUndefined();
    expect(
      refused({ pages: { changed: [], removed: [], order: [1] } }),
    ).toBeUndefined();
    expect(refused({ pages: [] })).toBeUndefined();
  });
});

describe("a mockup session following the stream", () => {
  let app: ReturnType<typeof createApp> | undefined;
  let session: ReturnType<typeof useMockupSession>;
  const answers = vi.fn<(url: string) => Promise<Answer>>();

  beforeEach(() => {
    FakeEventSource.instances = [];
    answers.mockReset();
    answers.mockResolvedValue({ annotations: [] });
    vi.stubGlobal("EventSource", FakeEventSource);
    app = createApp(
      defineComponent({
        setup() {
          session = useMockupSession({
            name: "desk",
            baseURL: "",
            authFetch: fetchClient((url: string) => answers(url)),
          });
          return () => h("div");
        },
      }),
    );
    app.mount(document.createElement("div"));
  });

  afterEach(() => {
    app?.unmount();
    vi.unstubAllGlobals();
  });

  const stream = () => FakeEventSource.instances[0];

  it("applies a patch to the state it was sent, the pages the patch leaves alone staying the objects they were (fails when a patch replaces the state wholesale)", async () => {
    stream().emit("state", stateOf([HOME, ORDERS]));
    await nextTick();
    const [home, orders] = session.state.value?.pages ?? [];

    stream().emit("patch", {
      from: 1,
      revision: 2,
      pages: { changed: [page("orders", "Orders, retitled")], removed: [] },
    });
    await nextTick();

    expect(session.state.value?.revision).toBe(2);
    expect(session.state.value?.pages[0]).toBe(home);
    expect(session.state.value?.pages[1]).not.toBe(orders);
    expect(session.state.value?.pages[1].title).toBe("Orders, retitled");
  });

  it("opens the stream again when a patch fails to apply, and takes the state the new stream sends, with no read of its own (fails when it reads the state through a request that races the stream, or drops the patch)", async () => {
    stream().emit("state", stateOf([HOME]));
    await nextTick();
    answers.mockClear();

    stream().emit("patch", {
      from: 1,
      revision: 2,
      pages: { changed: [], removed: [], order: ["home", "ghost"] },
    });
    await nextTick();

    expect(FakeEventSource.instances).toHaveLength(2);
    expect(stream().readyState).toBe(FakeEventSource.CLOSED);
    expect(answers).not.toHaveBeenCalled();
    const [, reopened] = FakeEventSource.instances;
    reopened.emit("state", stateOf([HOME, REPORT], { revision: 9 }));
    await nextTick();
    expect(session.state.value?.pages.map(({ id }) => id)).toEqual([
      "home",
      "report",
    ]);
    reopened.emit("patch", {
      from: 9,
      revision: 10,
      pages: { changed: [page("report", "Report, retitled")], removed: [] },
    });
    await nextTick();
    expect(session.state.value?.revision).toBe(10);
    expect(session.state.value?.pages[1].title).toBe("Report, retitled");
  });

  it("opens the stream again for a patch diffed against another revision than the state holds, and applies none of it (fails when a patch is applied to a state it was not diffed against)", async () => {
    stream().emit("state", stateOf([HOME, ORDERS], { revision: 4 }));
    await nextTick();
    const before = session.state.value;

    stream().emit("patch", {
      from: 3,
      revision: 5,
      pages: { changed: [page("orders", "Orders, stale")], removed: [] },
    });
    await nextTick();

    expect(session.state.value).toBe(before);
    expect(FakeEventSource.instances).toHaveLength(2);
    expect(answers).not.toHaveBeenCalledWith("/api/mockup/desk");
  });

  it("ignores a patch that is not one, and keeps its stream (fails when a malformed patch reopens the stream or changes the state)", async () => {
    stream().emit("state", stateOf([HOME]));
    await nextTick();
    const before = session.state.value;

    stream().emit("patch", { from: 1, revision: "next" });
    stream().emit("patch", { revision: 2 });
    await nextTick();

    expect(session.state.value).toBe(before);
    expect(FakeEventSource.instances).toHaveLength(1);
  });
});
