import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect } from "chai";
import {
  type JsonObject,
  mockupNameSchema,
  MockupStore,
  type ModuleContext,
} from "../../../mockup";
import { moduleContext } from "../../helpers/mockup-modules";

const DEMO = mockupNameSchema.parse("demo");

function specTitled(title: string): JsonObject {
  return {
    version: 1,
    title,
    modules: ["mailing"],
    pages: [{ id: "home", title: "Home", tree: [] }],
  };
}

/** A promise a test settles by hand. */
function gate() {
  let open: () => void = () => undefined;
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { opened, open };
}

describe("[unit] mockup store reads that overlap", () => {
  let root: string;
  let store: MockupStore;
  const specPath = () => join(root, DEMO, "spec.json");
  let gates: Array<ReturnType<typeof gate>>;
  let entered: Array<ReturnType<typeof gate>>;
  let reads: number;

  async function writeTitle(title: string): Promise<void> {
    await writeFile(specPath(), JSON.stringify(specTitled(title)));
  }

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "dms-mockups-"));
    await mkdir(join(root, DEMO));
    reads = 0;
    gates = [gate(), gate()];
    entered = [gate(), gate()];
    const context: ModuleContext = moduleContext();
    store = new MockupStore(root, undefined, Date.now, async () => {
      const at = reads;
      reads += 1;
      entered[at]?.open();
      await gates[at]?.opened;
      return context;
    });
  });

  afterEach(async () => {
    store.close();
    await rm(root, { recursive: true, force: true });
  });

  it("keeps the newer read when the older one, slow to compile, ends last, and answers the older call with it (fails when the older read puts its spec back over the newer one)", async () => {
    await writeTitle("Older");
    const older = store.state(DEMO);
    await entered[0]?.opened;
    await writeTitle("Newer");
    const newer = store.state(DEMO);
    await entered[1]?.opened;
    gates[1]?.open();
    const newerState = await newer;
    gates[0]?.open();
    const olderState = await older;
    const kept = await store.state(DEMO);

    expect(newerState?.title).to.equal("Newer");
    expect(olderState?.title).to.equal("Newer");
    expect(kept?.title).to.equal("Newer");
    expect(kept?.revision).to.equal(newerState?.revision);
  });

  it("gives the reads that overlap a revision each, in the order they started, and keeps the last one when they end in that order (fails when two reads share a revision)", async () => {
    await writeTitle("Older");
    const older = store.state(DEMO);
    await entered[0]?.opened;
    await writeTitle("Newer");
    const newer = store.state(DEMO);
    await entered[1]?.opened;
    gates[0]?.open();
    const olderState = await older;
    gates[1]?.open();
    const newerState = await newer;
    const kept = await store.state(DEMO);

    expect(olderState?.title).to.equal("Older");
    expect(newerState?.title).to.equal("Newer");
    expect(newerState?.revision).to.be.above(olderState?.revision ?? 0);
    expect(kept?.title).to.equal("Newer");
  });

  it("sends the first viewer a save made while the spec it opened on still compiled (fails when the watch starts after that read and never looks back)", async () => {
    await writeTitle("Older");
    let sent: (title: string | undefined) => void = () => undefined;
    const patched = new Promise<string | undefined>((resolve) => {
      sent = resolve;
    });
    const subscribing = store.subscribe(DEMO, (event) => {
      if (event.event === "patch") sent(event.data.set?.title);
    });
    await entered[0]?.opened;
    await writeTitle("Newer");
    gates[0]?.open();
    gates[1]?.open();
    await subscribing;

    expect(await patched).to.equal("Newer");
  });
});
