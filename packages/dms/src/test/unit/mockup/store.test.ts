import { chmod, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { availableParallelism, loadavg, tmpdir } from "node:os";
import { join } from "node:path";
import { expect } from "chai";
import {
  type AnnotationPatch,
  createAnnotation,
  listAnnotations,
  type MockupAnnotation,
  type MockupEvent,
  type MockupName,
  mockupNameSchema,
  MockupStore,
  parseMockupName,
  updateAnnotation,
} from "../../../mockup";

const NAME = mockupNameSchema.parse("desk");
const SAVE_TO_STATE_BUDGET_MS = 1000;
/** How long a directory watch takes to start: fs.watch lost 3 of 30 writes made as it started, none of 60 made 20 ms later. */
const WATCH_START_MS = 100;
/** How long a test waits for a watched write's event before it writes again, which only heavy load may need. */
const REWRITE_MS = 2000;
const MAX_WRITES = 2;
/** The load average past which a watch may take longer than {@link WATCH_START_MS} to start: losses were seen at 20 to 33 on 12 cores. */
const HEAVY_LOAD = availableParallelism() * 1.5;
const CONCURRENT_CREATES = 25;
/** A note's place on the first block of the page `home`. */
const ON_FIRST_BLOCK = {
  page: "home",
  path: "/pages/0/tree/0",
  offset: { x: 0, y: 0 },
};

function spec(title: string): string {
  return JSON.stringify({
    version: 1,
    pages: [
      {
        id: "home",
        title,
        tree: [{ type: "KpiCard", options: { title, staticValue: 1 } }],
      },
    ],
  });
}

/** A subscription waiting for one event: `ready` once subscribed, with what ends it. */
interface PendingEvent {
  ready: Promise<() => void>;
  event: Promise<MockupEvent>;
}

/** Resolves with the first event `store` sends for `name` that `accept` takes. */
function nextEvent(
  store: MockupStore,
  name: MockupName,
  accept: (event: MockupEvent) => boolean,
): PendingEvent {
  let resolve: (event: MockupEvent) => void = () => {};
  const event = new Promise<MockupEvent>((settle) => {
    resolve = settle;
  });
  let initial = true;
  const ready = store
    .subscribe(name, (received) => {
      if (initial) {
        initial = false;
        return;
      }
      if (accept(received)) resolve(received);
    })
    .then(async (unsubscribe) => {
      if (!unsubscribe) throw new Error("the mockup does not exist");
      await new Promise((settle) => setTimeout(settle, WATCH_START_MS));
      return unsubscribe;
    });
  return { ready, event };
}

/**
 * Makes `change` until `event` comes, and answers it with how long the
 * change it followed took: once, or twice under a load past
 * {@link HEAVY_LOAD}, when a watch may start late. `change` is told which
 * attempt it is.
 */
async function changed(
  event: Promise<MockupEvent>,
  change: (attempt: number) => Promise<void>,
): Promise<{ received: MockupEvent; elapsed: number }> {
  for (let attempt = 1; attempt <= MAX_WRITES; attempt += 1) {
    const started = Date.now();
    await change(attempt);
    const received = await Promise.race([
      event,
      new Promise<undefined>((settle) =>
        setTimeout(() => settle(undefined), REWRITE_MS),
      ),
    ]);
    if (!received) continue;
    if (attempt > 1)
      expect(
        loadavg()[0],
        `the first change was not followed, ${attempt} were`,
      ).to.be.above(HEAVY_LOAD);
    return { received, elapsed: Date.now() - started };
  }
  throw new Error(`no event was sent after ${MAX_WRITES} changes`);
}

let root: string;
let store: MockupStore;

/** One mockup, `desk`, in a fresh mockups directory for each test. */
function withMockupsDirectory(): void {
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "dms-mockups-"));
    await mkdir(join(root, NAME));
    await writeFile(join(root, NAME, "spec.json"), spec("First"));
    store = new MockupStore(root);
  });

  afterEach(async () => {
    store.close();
    await rm(root, { recursive: true, force: true });
  });
}

describe("[unit] mockup store", () => {
  withMockupsDirectory();

  it("keeps the last good pages when spec.json stops being JSON", async () => {
    const good = await store.state(NAME);
    await writeFile(
      join(root, NAME, "spec.json"),
      '{ "version": 1, "pages": [',
    );
    const broken = await store.state(NAME);

    expect(broken?.pages).to.deep.equal(good?.pages);
    expect(broken?.pages[0].title).to.equal("First");
    expect(broken?.issues).to.have.length(1);
    expect(broken?.issues[0].path).to.equal("");
    expect(broken?.revision).to.equal((good?.revision ?? 0) + 1);
  });

  it("follows a mockup whatever an unreadable sibling directory holds", async () => {
    const locked = join(root, "locked");
    await mkdir(locked);
    await chmod(locked, 0);
    try {
      const { ready, event } = nextEvent(
        store,
        NAME,
        (received) =>
          received.event === "state" &&
          received.data.pages[0]?.title === "Beside",
      );
      const unsubscribe = await ready;
      const { received } = await changed(event, () =>
        writeFile(join(root, NAME, "spec.json"), spec("Beside")),
      );
      unsubscribe();

      expect(received.event).to.equal("state");
    } finally {
      await chmod(locked, 0o700);
    }
  });

  it("keeps following a mockup whose directory is deleted and made again", async () => {
    const { ready, event } = nextEvent(
      store,
      NAME,
      (received) =>
        received.event === "state" && received.data.pages[0]?.title === "Again",
    );
    const unsubscribe = await ready;
    const { received } = await changed(event, async () => {
      await rm(join(root, NAME), { recursive: true, force: true });
      await mkdir(join(root, NAME));
      await writeFile(join(root, NAME, "spec.json"), spec("Again"));
    });
    const current = await store.state(NAME);
    unsubscribe();

    expect(received.event).to.equal("state");
    expect(current?.pages[0].title).to.equal("Again");
  });

  it("marks the state of a mockup whose spec.json is gone as specMissing, and no other, until the spec comes back (fails when the client has to read the issue's text, or the mark outlives the file)", async () => {
    const gone = nextEvent(
      store,
      NAME,
      (received) =>
        received.event === "state" && received.data.issues.length > 0,
    );
    const unsubscribe = await gone.ready;
    const before = await store.state(NAME);
    const { received: missing } = await changed(gone.event, async (attempt) => {
      if (attempt > 1)
        await writeFile(join(root, NAME, "spec.json"), spec("First"));
      await rm(join(root, NAME, "spec.json"));
    });

    const back = nextEvent(
      store,
      NAME,
      (received) =>
        received.event === "state" && received.data.pages[0]?.title === "Back",
    );
    const resubscribe = await back.ready;
    const { received: restored } = await changed(back.event, () =>
      writeFile(join(root, NAME, "spec.json"), spec("Back")),
    );
    unsubscribe();
    resubscribe();

    expect(before).to.not.have.property("specMissing");
    expect(missing.event).to.equal("state");
    expect(missing.data).to.have.property("specMissing", true);
    expect(restored.data).to.not.have.property("specMissing");
  });

  it("sends a subscriber the new state within a second of a save", async () => {
    const { ready, event } = nextEvent(
      store,
      NAME,
      (received) =>
        received.event === "state" &&
        received.data.pages[0]?.title === "Second",
    );
    const unsubscribe = await ready;
    const { received, elapsed } = await changed(event, () =>
      writeFile(join(root, NAME, "spec.json"), spec("Second")),
    );
    unsubscribe();

    expect(received.event).to.equal("state");
    expect(elapsed).to.be.below(SAVE_TO_STATE_BUDGET_MS);
  });
});

/** Applies `patch` to the note `id` of `NAME`, and answers it as updated. */
async function updated(
  id: string,
  patch: AnnotationPatch,
): Promise<MockupAnnotation> {
  const update = await updateAnnotation(NAME, id, patch, root);
  if (update.kind !== "updated") throw new Error(`not updated: ${update.kind}`);
  return update.annotation;
}

describe("[unit] mockup store names and annotations", () => {
  withMockupsDirectory();

  it("sends the annotations again, placed where their blocks moved to, when only the spec changed (fails when a spec change sends the state alone)", async () => {
    const block = {
      type: "KpiCard",
      options: { title: "Mark", staticValue: 1 },
    };
    const page = (...tree: unknown[]) =>
      JSON.stringify({ version: 1, pages: [{ id: "home", title: "T", tree }] });
    await writeFile(
      join(root, NAME, "spec.json"),
      page({ ...block, id: "mark" }),
    );
    await writeFile(
      join(root, NAME, "annotations.json"),
      JSON.stringify({
        version: 2,
        annotations: [
          {
            id: "n1",
            anchor: { block: "mark", steps: [] },
            text: "x",
            status: "open",
            createdAt: "2026-01-01T00:00:00.000Z",
          },
        ],
      }),
    );
    const { ready, event } = nextEvent(
      store,
      NAME,
      (received) =>
        received.event === "annotations" &&
        received.data.annotations[0]?.path === "/pages/0/tree/1",
    );
    const unsubscribe = await ready;
    const { received } = await changed(event, () =>
      writeFile(
        join(root, NAME, "spec.json"),
        page(block, { ...block, id: "mark" }),
      ),
    );
    unsubscribe();

    expect(received.event).to.equal("annotations");
  });

  it("lists only directories with a spec, under a valid name", async () => {
    await mkdir(join(root, "no-spec"));
    await mkdir(join(root, "Bad Name"));
    await writeFile(join(root, "Bad Name", "spec.json"), spec("Hidden"));

    const listed = await store.list();

    expect(listed.map(({ name, status }) => [name, status])).to.deep.equal([
      [NAME, "draft"],
    ]);
  });

  it("refuses a name that would leave the mockups directory", () => {
    expect(parseMockupName("..")).to.equal(undefined);
    expect(parseMockupName("../desk")).to.equal(undefined);
    expect(parseMockupName("desk/../..")).to.equal(undefined);
    expect(parseMockupName("%2e%2e")).to.equal(undefined);
    expect(parseMockupName("desk")).to.equal(NAME);
  });

  it("refuses a name the static schema route answers in its place", () => {
    expect(parseMockupName("schema")).to.equal(undefined);
    expect(parseMockupName("schemas")).to.equal("schemas");
  });

  it("round-trips annotations and keeps every one of concurrent creates", async () => {
    const created = await Promise.all(
      Array.from({ length: CONCURRENT_CREATES }, (_, index) =>
        createAnnotation(
          NAME,
          { ...ON_FIRST_BLOCK, text: `note ${index}` },
          root,
        ),
      ),
    );
    const first = created[0];
    if (first.kind !== "created") throw new Error(`not created: ${first.kind}`);
    const resolved = await updated(first.annotation.id, { status: "resolved" });
    const reopened = await updated(first.annotation.id, {
      status: "open",
      text: "again",
    });
    const listed = (await listAnnotations(NAME, root)) ?? [];
    const createdIds = created.map((creation) =>
      creation.kind === "created" ? creation.annotation.id : creation.kind,
    );
    const listedIds = listed.map(({ id }) => id);

    expect(listedIds).to.have.members([...new Set(createdIds)]);
    expect(listed.map((annotation) => annotation.text)).to.have.members([
      "again",
      ...Array.from(
        { length: CONCURRENT_CREATES - 1 },
        (_, index) => `note ${index + 1}`,
      ),
    ]);
    expect(resolved.status).to.equal("resolved");
    expect(resolved.resolvedAt).to.be.a("string");
    expect(reopened).to.not.have.property("resolvedAt");
    expect(listed[listedIds.indexOf(first.annotation.id)]).to.deep.equal(
      reopened,
    );
  });

  it("answers nothing for the annotations of a mockup that does not exist", async () => {
    const missing = mockupNameSchema.parse("missing");

    expect(await listAnnotations(missing, root)).to.equal(undefined);
    expect(
      await createAnnotation(
        missing,
        { page: "home", path: "", text: "x", offset: { x: 0, y: 0 } },
        root,
      ),
    ).to.deep.equal({ kind: "no_mockup" });
  });
});
