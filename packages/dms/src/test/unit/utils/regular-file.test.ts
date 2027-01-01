import { execFileSync } from "node:child_process";
import { closeSync, constants, openSync } from "node:fs";
import fsPromises, { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect } from "chai";
import { readRegularFile } from "../../../utils";
import { itOnPosix } from "../../helpers/posix";

const HANG_MS = 2000;

/** Ends a read blocked on the pipe at `path`, if one is: a writer that opens and closes it sends the end of the file. */
function releaseReader(path: string): void {
  try {
    closeSync(openSync(path, constants.O_WRONLY | constants.O_NONBLOCK));
  } catch {
    return;
  }
}

describe("[unit] a project file swapped for a pipe after it was checked", () => {
  let root: string;

  before(async () => {
    root = await mkdtemp(join(tmpdir(), "dms-swapped-"));
  });
  after(() => rm(root, { recursive: true, force: true }));

  async function readSwapped(): Promise<
    Awaited<ReturnType<typeof readRegularFile>>
  > {
    const path = join(root, "swapped.json");
    await writeFile(path, "{}");
    const { open } = fsPromises;
    let isSwapped = false;
    const swap = (target: string) => {
      if (isSwapped || !target.endsWith("swapped.json")) return;
      isSwapped = true;
      execFileSync("rm", [path]);
      execFileSync("mkfifo", [path]);
    };
    Object.defineProperty(fsPromises, "open", {
      configurable: true,
      writable: true,
      value: (target: string, flags: number) => {
        swap(target);
        return open(target, flags);
      },
    });
    try {
      return await Promise.race([
        readRegularFile(path, [root], 1024),
        new Promise<never>((_, reject) =>
          setTimeout(
            () => reject(new Error("the read hung on the pipe")),
            HANG_MS,
          ),
        ),
      ]);
    } finally {
      Object.defineProperty(fsPromises, "open", { value: open });
      releaseReader(path);
      await rm(path, { force: true });
    }
  }

  itOnPosix(
    "refuses a pipe put in place after the checks, just before the file is opened, without waiting on it (fails when the file is read by its checked path instead of the open handle)",
    async () => {
      expect(await readSwapped()).to.deep.equal({
        kind: "refused",
        reason: "is not a regular file",
      });
    },
  );
});
