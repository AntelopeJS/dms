import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { expect } from "chai";
import {
  createAnnotation,
  duplicateMockup,
  listAnnotations,
  mockupNameSchema,
  PageCaptureStore,
  parsePageCapture,
  renameMockup,
  withSpecLock,
} from "../../../mockup";
import { queued } from "../../../utils";
import { dataUrl, WEBP, WEBP_NEXT } from "../../helpers/mockup-capture";

const SPEC = {
  version: 1,
  title: "Desk",
  pages: [
    {
      id: "home",
      title: "Home",
      tree: [{ type: "KpiCard", options: { title: "Revenue" } }],
    },
  ],
};

function deferred<Value = void>() {
  let resolve!: (value: Value | PromiseLike<Value>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<Value>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("[unit] mockup queues: ordering, error recovery and non-nesting", () => {
  it("runs tasks on one key in order, lets another key run concurrently, propagates rejections without stalling the queue, and works across drained cycles (fails when a queue drops ordering, blocks on error, or stalls after draining)", async () => {
    const key = `queue-test-${Date.now()}`;
    const other = `${key}-other`;
    const log: string[] = [];
    const gate = deferred();

    const first = queued(key, async () => {
      log.push("first:start");
      await gate.promise;
      log.push("first:end");
      return "one";
    });
    const failing = queued(key, async () => {
      log.push("fail:start");
      throw new Error("boom");
    });
    const third = queued(key, async () => {
      log.push("third:start");
      return "three";
    });
    const parallel = queued(other, async () => {
      log.push("other");
      return "other";
    });

    expect(await parallel).to.equal("other");
    expect(log).to.deep.equal(["first:start", "other"]);

    gate.resolve();
    const results = await Promise.allSettled([first, failing, third]);
    expect(results[0]).to.deep.equal({ status: "fulfilled", value: "one" });
    expect(results[1].status).to.equal("rejected");
    expect(results[2]).to.deep.equal({ status: "fulfilled", value: "three" });
    expect(log).to.deep.equal([
      "first:start",
      "other",
      "first:end",
      "fail:start",
      "third:start",
    ]);

    const afterDrain = await queued(key, async () => "fresh");
    expect(afterDrain).to.equal("fresh");
  });
});

describe("[unit] mockup queues: filesystem locks and non-nesting", () => {
  let dir: string;
  const desk = mockupNameSchema.parse("desk");

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "dms-mockup-queues-"));
    await mkdir(join(dir, desk), { recursive: true });
    await writeFile(join(dir, desk, "spec.json"), JSON.stringify(SPEC));
  });

  afterEach(() => rm(dir, { recursive: true, force: true }));

  it("serializes withSpecLock calls on the same mockup and recovers after a thrown error (fails when concurrent spec locks overlap or stall on rejection)", async () => {
    const order: string[] = [];
    const gate = deferred();

    const first = withSpecLock(dir, desk, async () => {
      order.push("1:in");
      await gate.promise;
      order.push("1:out");
      throw new Error("lock failed");
    });
    const second = withSpecLock(dir, desk, async () => {
      order.push("2:in");
      return "ok";
    });

    gate.resolve();
    const [r1, r2] = await Promise.allSettled([first, second]);
    expect(r1.status).to.equal("rejected");
    expect(r2).to.deep.equal({ status: "fulfilled", value: "ok" });
    expect(order).to.deep.equal(["1:in", "1:out", "2:in"]);
  });

  it("serializes concurrent annotation creates on the same mockup without losing notes (fails when concurrent annotation writes race)", async () => {
    const created = await Promise.all([
      createAnnotation(
        desk,
        { page: "home", offset: { x: 0.1, y: 0.2 }, text: "First note" },
        dir,
      ),
      createAnnotation(
        desk,
        { page: "home", offset: { x: 0.3, y: 0.4 }, text: "Second note" },
        dir,
      ),
      createAnnotation(
        desk,
        { page: "home", offset: { x: 0.5, y: 0.6 }, text: "Third note" },
        dir,
      ),
    ]);

    expect(created.every((entry) => entry.kind === "created")).to.equal(true);
    const listed = await listAnnotations(desk, dir);
    expect(listed?.map((note) => note.text)).to.deep.equal([
      "First note",
      "Second note",
      "Third note",
    ]);
  });

  it("serializes PageCaptureStore operations per mockup and recovers after a write error (fails when capture operations interleave or stall on error)", async () => {
    const cacheDir = join(dir, "captures");
    let failOnce = true;
    const store = new PageCaptureStore(cacheDir, {
      write: async (path, content) => {
        if (failOnce) {
          failOnce = false;
          throw new Error("disk full");
        }
        await writeFile(path, content);
      },
      remove: (path) => rm(path, { force: true, recursive: true }),
      list: async () => [],
    });
    const firstCapture = parsePageCapture({
      scheme: "light",
      key: "k1",
      image: dataUrl(WEBP),
    });
    const secondCapture = parsePageCapture({
      scheme: "light",
      key: "k2",
      image: dataUrl(WEBP_NEXT),
    });
    if (!firstCapture || !secondCapture) {
      throw new Error("test captures did not parse");
    }

    const [r1, r2] = await Promise.allSettled([
      store.put(desk, "home", firstCapture),
      store.put(desk, "home", secondCapture),
    ]);

    expect(r1.status).to.equal("rejected");
    expect(r2.status).to.equal("fulfilled");
    const view = await store.view(desk, new Set(["home"]));
    expect(JSON.parse(view.json).home.light.key).to.equal("k2");
  });

  it("runs renameMockup, duplicateMockup, and a directory-level queued task on the same mockupsDir without deadlocking (fails when directory and spec locks nest on the same key)", async () => {
    const [duplicated, dirTask, renamed] = await Promise.all([
      duplicateMockup(dir, desk),
      queued(resolve(dir), async () => "ok"),
      renameMockup(dir, desk, { name: mockupNameSchema.parse("front-desk") }),
    ]);

    expect(duplicated.kind).to.equal("done");
    expect(dirTask).to.equal("ok");
    expect(renamed).to.deep.equal({ kind: "done", name: "front-desk" });
    expect(
      JSON.parse(await readFile(join(dir, "front-desk", "spec.json"), "utf8"))
        .title,
    ).to.equal("Desk");
  });
});
