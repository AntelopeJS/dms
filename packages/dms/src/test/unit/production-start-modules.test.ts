import { execFileSync } from "node:child_process";
import path from "node:path";
import { expect } from "chai";
import { z } from "zod";

const ROOT = path.join(__dirname, "..", "..");

/** What only development and the design tools use: the mockup engine, the design context and the design system compiler. */
const DESIGN_FOLDERS = [
  path.join(ROOT, "mockup") + path.sep,
  path.join(ROOT, "utils", "design-context") + path.sep,
  `${path.sep}dms-design${path.sep}`,
];

/** Loads the file the first argument names, in a process of its own, and prints the loaded files the other arguments' folders hold. */
const LOAD_SCRIPT = `
const [entry, ...folders] = process.argv.slice(1);
require(entry);
const loaded = Object.keys(require.cache).filter((file) =>
  folders.some((folder) => file.includes(folder)),
);
process.stdout.write(JSON.stringify(loaded));
`;

const loadedFiles = z.array(z.string());

function designFilesLoadedBy(entry: string): string[] {
  return loadedFiles.parse(
    JSON.parse(
      execFileSync(
        process.execPath,
        ["-e", LOAD_SCRIPT, path.join(ROOT, entry), ...DESIGN_FOLDERS],
        { encoding: "utf8" },
      ),
    ),
  );
}

describe("[unit] the modules a production start loads", () => {
  it("loads no mockup or design code with the module's entry (fails when index.ts imports the mockup engine at the top)", () => {
    expect(designFilesLoadedBy("index.js")).to.deep.equal([]);
  });

  it("loads none with the route that serves member tokens (fails when protocol.ts imports the design context at the top)", () => {
    expect(designFilesLoadedBy("mcp/route.js")).to.deep.equal([]);
  });
});
