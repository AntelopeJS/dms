import fs from "node:fs";
import path from "node:path";
import { expect } from "chai";
import { ConfigureModule } from "../../../implementations/dms-builder";
import { itOnPosix } from "../../helpers/posix";
import {
  createFixture,
  destroyFixture,
  expectOk,
  type Fixture,
} from "./harness";
import { directoryNames } from "./helpers/file-text";
import { projectFile } from "./helpers/project-files";

const CONFIG_FILE = "antelope.config.ts";
const OP_TIMEOUT = 60_000;

let app: Fixture;

/** Runs `body` on a disk that fills up half way through each write of the configuration. */
async function onFullDisk(body: () => Promise<void>): Promise<void> {
  const { writeFileSync } = fs;
  Object.assign(fs, {
    writeFileSync: (
      file: fs.PathOrFileDescriptor,
      data: string | NodeJS.ArrayBufferView,
      options?: fs.WriteFileOptions,
    ) => {
      writeFileSync(file, data, options);
      const written = String(file);
      if (path.basename(written).includes(CONFIG_FILE)) {
        fs.truncateSync(written, Math.floor(fs.statSync(written).size / 2));
        throw new Error("ENOSPC: no space left on device, write");
      }
    },
  });
  try {
    await body();
  } finally {
    Object.assign(fs, { writeFileSync });
  }
}

describe("a configuration write that fails half way leaves the old configuration whole (fails on a writer that empties the file before it writes)", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(() => {
    app = createFixture({ modules: ["erp"] });
  });

  after(destroyFixture);

  it("keeps the configuration as it was, and no other file, when the disk is full", async () => {
    const before = projectFile(app.root, CONFIG_FILE);
    const files = directoryNames(app.root);
    let failure = "";
    await onFullDisk(async () => {
      try {
        await ConfigureModule("erp", { config: { mode: "external" } });
      } catch (error) {
        failure = String(error);
      }
    });
    expect(projectFile(app.root, CONFIG_FILE)).to.equal(before);
    expect(failure).to.include("ENOSPC");
    expect(directoryNames(app.root)).to.deep.equal(files);
  });

  itOnPosix(
    "writes through a link and keeps the file's permissions (fails on a rename over the link)",
    async () => {
      const link = path.join(app.root, CONFIG_FILE);
      const target = path.join(app.root, "shared.config.ts");
      fs.renameSync(link, target);
      fs.chmodSync(target, 0o640);
      fs.symlinkSync(target, link);
      expectOk(
        await ConfigureModule("erp", { config: { mode: "external" } }),
        "ConfigureModule",
      );
      expect(fs.lstatSync(link).isSymbolicLink()).to.equal(true);
      expect(projectFile(app.root, "shared.config.ts")).to.include("external");
      expect(fs.statSync(target).mode & 0o777).to.equal(0o640);
    },
  );
});
