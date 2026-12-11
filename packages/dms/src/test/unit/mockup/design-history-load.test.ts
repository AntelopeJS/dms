import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect } from "chai";
import { z } from "zod";

const MOCKUP_INDEX = path.join(
  __dirname,
  "..",
  "..",
  "..",
  "mockup",
  "index.js",
);

const TS_MORPH_SEGMENT = `${path.sep}node_modules${path.sep}ts-morph${path.sep}`;

/** Keeps the design version of the project the second argument names, in a process of its own, and prints its number and the ts-morph files that process loaded. */
const KEEP_SCRIPT = `
const [index, root, segment] = process.argv.slice(1);
require(index).keepDesign(root, "default").then((use) => {
  const loaded = Object.keys(require.cache).filter((file) => file.includes(segment));
  process.stdout.write(JSON.stringify({ seq: use.seq, loaded }));
});
`;

const kept = z.object({ seq: z.number(), loaded: z.array(z.string()) });

describe("[unit] the modules a mockup save loads to keep its design version", function () {
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), "dms-design-keep-"));
    mkdirSync(path.join(root, "design"));
    writeFileSync(
      path.join(root, "design", "theme.json"),
      '{ "brand": { "name": "Probe" } }\n',
    );
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it("keeps the version without loading ts-morph (fails when the history lists a system's files through the builder engine)", () => {
    const answer = kept.parse(
      JSON.parse(
        execFileSync(
          process.execPath,
          ["-e", KEEP_SCRIPT, MOCKUP_INDEX, root, TS_MORPH_SEGMENT],
          { encoding: "utf8" },
        ),
      ),
    );

    expect(answer).to.deep.equal({ seq: 1, loaded: [] });
  });
});
