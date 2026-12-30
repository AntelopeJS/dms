import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { expect } from "chai";
import { readPublishedFile, readTarFile } from "../../../store";
import { recordNpm, type RecordingNpm } from "../../helpers/recording-npm";

const TAR_BLOCK = 512;

const octalSize = (content: string): string =>
  content.length.toString(8).padStart(11, "0");

/** A one-file ustar archive, as `npm pack` writes it, or with another text as the file's size. */
function tarball(
  name: string,
  content: string,
  size = octalSize(content),
): Buffer {
  const header = Buffer.alloc(TAR_BLOCK);
  header.write(name, 0);
  header.write(`${size}\0`, 124);
  header.write("0", 156);
  const body = Buffer.alloc(Math.ceil(content.length / TAR_BLOCK) * TAR_BLOCK);
  body.write(content);
  return gzipSync(Buffer.concat([header, body, Buffer.alloc(2 * TAR_BLOCK)]));
}

describe("[unit] store/tarball — published files", () => {
  let root: string;
  let project: string;
  let npm: RecordingNpm;

  before(async () => {
    root = await mkdtemp(path.join(tmpdir(), "dms-store-tarball-"));
    project = path.join(root, "project");
    await mkdir(project);
    npm = await recordNpm();
    await npm.publish(
      { name: "@acme/x", version: "1.0.0" },
      { "dms.json": '{"ok":true}' },
    );
  });
  after(async () => {
    await npm.restore();
    await rm(root, { recursive: true, force: true });
  });

  it("reads a file of the packed release, naming no folder outside the project to npm", async () => {
    expect(
      await readPublishedFile("@acme/x", "1.0.0", project, "dms.json"),
    ).to.equal('{"ok":true}');
    expect(
      await readPublishedFile("@acme/x", "1.0.0", project, "missing.json"),
    ).to.equal(undefined);
    const args = ((await npm.runs())[0] ?? "").split(" ");
    const destination = args[args.indexOf("--pack-destination") + 1];
    expect(path.isAbsolute(destination ?? "")).to.equal(false);
    expect(destination).to.not.include(root);
  });
});

describe("[unit] store/tarball — a malformed archive", () => {
  for (const size of ["-1000", "12x", "999"]) {
    it(`ends with an error on a file whose size is "${size}" (fails a reader that steps by it: a negative size never moves past the header)`, () => {
      const archive = gunzipSync(tarball("package/other.json", "{}", size));

      expect(() => readTarFile(archive, "dms.json")).to.throw(
        "The archive is malformed",
      );
    });
  }

  it("reads a size written with a trailing space, or left blank for an empty entry, as npm's own archives hold them", () => {
    const spaced = gunzipSync(tarball("package/dms.json", "{}", "0000002 "));
    const blank = gunzipSync(tarball("package/empty", "", ""));

    expect(readTarFile(spaced, "dms.json")?.toString()).to.equal("{}");
    expect(readTarFile(blank, "dms.json")).to.equal(undefined);
  });
});
