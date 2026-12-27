import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { buffer } from "node:stream/consumers";
import { setTimeout as delay } from "node:timers/promises";
import {
  Hook,
  type HookHandler,
  RegisterTenantDataExportContributor,
  type TenantExportArchive,
  UnregisterHook,
} from "@antelopejs/interface-dms/hooks";
import { assert, expect } from "chai";
import { buildTenantExportArchive } from "../../../utils";
import { readBytes, readText } from "../../helpers/files";
import { readZip } from "../../helpers/zip";

const TENANT_ID = "tenant-1";
const CHUNK_BYTES = 64 * 1024;
const LARGE_CHUNK_COUNT = 512;
const SETTLE_MS = 100;

type ExportHandler = HookHandler<Hook.TENANT_DATA_EXPORT>;

const registered: ExportHandler[] = [];

function register(moduleId: string, handler: ExportHandler): void {
  RegisterTenantDataExportContributor(moduleId, handler);
  registered.push(handler);
}

function unregisterAll(): void {
  for (const handler of registered) {
    UnregisterHook(Hook.TENANT_DATA_EXPORT, handler);
  }
  registered.length = 0;
}

function scratchPath(extension: string): string {
  return path.join(
    os.tmpdir(),
    `dms-export-test-${process.hrtime.bigint()}.${extension}`,
  );
}

async function build(signal?: AbortSignal) {
  const localPath = scratchPath("zip");
  const summary = await buildTenantExportArchive({
    tenantId: TENANT_ID,
    localPath,
    signal: signal ?? new AbortController().signal,
  });

  const raw = readText(localPath, "latin1");
  fs.rmSync(localPath, { force: true });
  return { summary, raw };
}

/** Resolves once `read` returned the same non-zero count twice in a row. */
async function settledCount(read: () => number): Promise<number> {
  let previous = 0;
  for (;;) {
    await delay(SETTLE_MS);
    const current = read();
    if (current > 0 && current === previous) return current;
    previous = current;
  }
}

describe("[unit] utils/tenant-export-archive", () => {
  afterEach(unregisterAll);

  it("writes a JSON contribution under the contributor module id", async () => {
    register("alpha", async () => ({ moduleId: "alpha", data: { a: 1 } }));

    const { summary, raw } = await build();

    expect(summary.partial).to.equal(false);
    expect(raw).to.contain("modules/alpha.json");
    expect(raw).to.contain("manifest.json");
  });

  it("keeps a contributor that ignores the archive working untouched", async () => {
    const legacyHandler = async (tenantId: string) => ({
      moduleId: "legacy",
      data: { tenantId },
    });
    register("legacy", legacyHandler);

    const { summary, raw } = await build();

    expect(summary.failures).to.deep.equal([]);
    expect(raw).to.contain("modules/legacy.json");
  });

  it("namespaces archive entries and rejects path traversal", async () => {
    register("alpha", async (_tenantId, archive) => {
      await archive.addJson("config.json", { enabled: true });
      await archive.addStream(
        "../../escape/dump.bin",
        Readable.from([Buffer.from("dump")]),
      );
    });

    const { raw } = await build();

    expect(raw).to.contain("modules/alpha/config.json");
    expect(raw).to.contain("modules/alpha/escape/dump.bin");
    expect(raw).to.not.contain("../");
  });

  it("adds a file already on disk", async () => {
    const sourcePath = path.join(
      os.tmpdir(),
      `dms-export-source-${process.hrtime.bigint()}.txt`,
    );
    fs.writeFileSync(sourcePath, "on-disk artifact");
    register("alpha", async (_tenantId, archive) => {
      await archive.addFile("artifact.txt", sourcePath);
    });

    const { raw } = await build();
    fs.rmSync(sourcePath, { force: true });

    expect(raw).to.contain("modules/alpha/artifact.txt");
  });

  it("degrades to a partial archive when a contributor fails", async () => {
    register("broken", async () => {
      throw new Error("contributor exploded");
    });
    register("alpha", async () => ({ moduleId: "alpha", data: { a: 1 } }));

    const { summary, raw } = await build();

    expect(summary.partial).to.equal(true);
    expect(summary.failures).to.deep.equal([
      { source: "broken", error: "contributor exploded" },
    ]);
    expect(raw).to.contain("modules/alpha.json");
  });

  it("runs contributors serially", async () => {
    const calls: string[] = [];
    const trace = (moduleId: string): ExportHandler => {
      return async () => {
        calls.push(`${moduleId}:start`);
        await new Promise((resolve) => setImmediate(resolve));
        calls.push(`${moduleId}:end`);
      };
    };
    register("first", trace("first"));
    register("second", trace("second"));

    await build();

    expect(calls).to.deep.equal([
      "first:start",
      "first:end",
      "second:start",
      "second:end",
    ]);
  });

  it("keeps colliding module ids apart", async () => {
    register("alpha", async (_tenantId, archive) => {
      await archive.addJson("data.json", { source: 1 });
    });
    register("alpha", async (_tenantId, archive) => {
      await archive.addJson("data.json", { source: 2 });
    });

    const { raw } = await build();

    expect(raw).to.contain("modules/alpha/data.json");
    expect(raw).to.contain("modules/alpha-2/data.json");
  });

  it("refuses writes once the contributor has returned", async () => {
    let escaped: TenantExportArchive | undefined;
    register("alpha", async (_tenantId, archive) => {
      escaped = archive;
    });

    await build();
    const late = await escaped
      ?.addJson("late.json", {})
      .catch((error: unknown) => error);

    expect(late).to.be.instanceOf(Error);
  });

  it("fails the whole export when the signal aborts", async () => {
    const controller = new AbortController();
    register("alpha", async () => {
      controller.abort(new Error("cancelled by user"));
      throw new Error("contributor noticed the abort");
    });

    const failure = await build(controller.signal).catch(
      (error: unknown) => error,
    );

    assert.instanceOf(failure, Error);
    expect(failure.message).to.equal("cancelled by user");
  });
});

describe("[unit] utils/tenant-export-archive entries", () => {
  afterEach(unregisterAll);

  it("reads back every entry in order with its content and mode", async () => {
    const chunks = [randomBytes(CHUNK_BYTES), Buffer.from("tail")];
    const sourcePath = scratchPath("txt");
    fs.writeFileSync(sourcePath, "on-disk artifact");
    fs.chmodSync(sourcePath, 0o600);
    const { mode: sourceMode } = fs.statSync(sourcePath);
    register("alpha", async (_tenantId, archive) => {
      await archive.addJson("buffer.json", { a: "é" });
      await archive.addStream("empty.bin", Readable.from([]));
      await archive.addStream("stream.bin", Readable.from(chunks));
      await archive.addFile("file.txt", sourcePath);
      return { moduleId: "alpha", data: { done: true } };
    });

    const { raw } = await build();
    fs.rmSync(sourcePath, { force: true });
    const entries = readZip(Buffer.from(raw, "latin1"));

    expect(entries.map((entry) => entry.name)).to.deep.equal([
      "modules/alpha/buffer.json",
      "modules/alpha/empty.bin",
      "modules/alpha/stream.bin",
      "modules/alpha/file.txt",
      "modules/alpha.json",
      "manifest.json",
    ]);
    const [json, empty, stream, file, contribution, manifest] = entries;
    expect(json.content.toString()).to.equal('{\n  "a": "é"\n}');
    expect(empty.content.length).to.equal(0);
    expect(stream.content.equals(Buffer.concat(chunks))).to.equal(true);
    expect(file.content.toString()).to.equal("on-disk artifact");
    expect(JSON.parse(contribution.content.toString())).to.deep.equal({
      done: true,
    });
    expect(JSON.parse(manifest.content.toString())).to.deep.include({
      tenantId: TENANT_ID,
      partial: false,
    });
    expect([json.mode, stream.mode, file.mode]).to.deep.equal([
      0o100644,
      0o100644,
      sourceMode,
    ]);
  });

  it("writes the entries a contributor adds without awaiting each one", async () => {
    register("alpha", async (_tenantId, archive) => {
      await Promise.all([
        archive.addStream("first.txt", Readable.from([Buffer.from("1")])),
        archive.addJson("second.json", 2),
        archive.addStream("third.txt", Readable.from([Buffer.from("3")])),
      ]);
    });

    const { summary, raw } = await build();
    const entries = readZip(Buffer.from(raw, "latin1"));

    expect(summary.partial).to.equal(false);
    expect(
      entries.slice(0, 3).map(({ name, content }) => [name, String(content)]),
    ).to.deep.equal([
      ["modules/alpha/first.txt", "1"],
      ["modules/alpha/second.json", "2"],
      ["modules/alpha/third.txt", "3"],
    ]);
  });
});

describe("[unit] utils/tenant-export-archive streams", () => {
  afterEach(unregisterAll);

  it("rejects the pending entry and the export when aborted mid-entry", async () => {
    const controller = new AbortController();
    const reason = new Error("cancelled by user");
    let entryFailure: unknown;
    const endless = new Readable({ read: () => undefined });
    endless.push("first bytes");
    register("alpha", async (_tenantId, archive) => {
      const pending = archive.addStream("dump.bin", endless);
      await delay(SETTLE_MS);
      controller.abort(reason);
      entryFailure = await pending.catch((error: unknown) => error);
    });

    const failure = await build(controller.signal).catch(
      (error: unknown) => error,
    );
    endless.destroy();

    expect(entryFailure).to.equal(reason);
    expect(failure).to.equal(reason);
  });

  it("fails the export on a broken source, even one the contributor swallows", async () => {
    const reason = new Error("source broke");
    let entryFailure: unknown;
    register("alpha", async (_tenantId, archive) => {
      const broken = Readable.from(
        (async function* () {
          yield Buffer.from("first bytes");
          throw reason;
        })(),
      );
      entryFailure = await archive
        .addStream("dump.bin", broken)
        .catch((error: unknown) => error);
    });

    const failure = await build().catch((error: unknown) => error);

    expect(entryFailure).to.equal(reason);
    expect(failure).to.equal(reason);
  });

  it("fails the export on a source destroyed before its end", async () => {
    register("alpha", async (_tenantId, archive) => {
      const source = new Readable({ read: () => undefined });
      source.push("first bytes");
      setImmediate(() => source.destroy());
      await archive.addStream("dump.bin", source);
    });

    const failure = await build().catch((error: unknown) => error);

    expect(failure).to.include({ code: "ERR_STREAM_PREMATURE_CLOSE" });
  });

  it("holds the producer back while the archive's consumer is slow", async function () {
    if (process.platform === "win32") this.skip();
    const fifo = scratchPath("fifo");
    execFileSync("mkfifo", [fifo]);
    const consumer = fs.createReadStream(fifo);
    const chunk = randomBytes(CHUNK_BYTES);
    let produced = 0;
    register("alpha", async (_tenantId, archive) => {
      const source = Readable.from(
        (function* () {
          while (produced < LARGE_CHUNK_COUNT) {
            produced++;
            yield chunk;
          }
        })(),
      );
      await archive.addStream("dump.bin", source);
    });

    const exported = buildTenantExportArchive({
      tenantId: TENANT_ID,
      localPath: fifo,
      signal: new AbortController().signal,
    });
    await once(consumer, "open");
    const heldAt = await settledCount(() => produced);
    const [dump] = readZip(await buffer(consumer));
    await exported;
    fs.rmSync(fifo, { force: true });

    expect(heldAt).to.be.lessThan(LARGE_CHUNK_COUNT / 2);
    expect(produced).to.equal(LARGE_CHUNK_COUNT);
    expect(dump.content.length).to.equal(LARGE_CHUNK_COUNT * CHUNK_BYTES);
  });
});

describe("[unit] utils/tenant-export-archive, from a source of its own", () => {
  afterEach(unregisterAll);

  it("names a stream that breaks while the one before it is written (fails when its error has no listener and stops the server)", async () => {
    const waiting = new Readable({ read: () => undefined });
    register("alpha", async (_tenantId, archive) => {
      const slow = Readable.from(
        (async function* () {
          waiting.destroy(new Error("the source broke"));
          await delay(SETTLE_MS);
          yield Buffer.from("slow");
        })(),
      );
      await Promise.all([
        archive.addStream("slow.txt", slow),
        archive.addStream("waiting.txt", waiting),
      ]);
    });

    const { summary } = await build();

    expect(summary.failures).to.deep.equal([
      { source: "alpha", error: "the source broke" },
    ]);
  });

  it("holds the data a symbolic link names (fails when the archive holds the link)", async function () {
    if (process.platform === "win32") this.skip();
    const target = scratchPath("txt");
    const link = scratchPath("link");
    fs.writeFileSync(target, "the data behind the link");
    fs.symlinkSync(target, link);
    register("alpha", (_tenantId, archive) =>
      archive.addFile("dump.txt", link),
    );
    try {
      const localPath = scratchPath("zip");
      await buildTenantExportArchive({
        tenantId: TENANT_ID,
        localPath,
        signal: new AbortController().signal,
      });
      const entry = readZip(readBytes(localPath)).find(({ name }) =>
        name.endsWith("dump.txt"),
      );
      fs.rmSync(localPath, { force: true });
      expect(entry?.content.toString()).to.equal("the data behind the link");
    } finally {
      fs.rmSync(link, { force: true });
      fs.rmSync(target, { force: true });
    }
  });
});
