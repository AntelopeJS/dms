import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect } from "chai";
import { DefinitionsWatch } from "../../../mockup";

const MISSING_POLL_MS = 500;

describe("[unit] the watch on a project's named compositions", () => {
  it("stays closed when closed while it looks for the design/components/ that just appeared (fails when the look watches the directory after close)", async () => {
    const projectRoot = await mkdtemp(join(tmpdir(), "dms-definitions-watch-"));
    const directory = join(projectRoot, "design", "components");
    const changes: (string | undefined)[] = [];
    const watch = new DefinitionsWatch(projectRoot, (name) =>
      changes.push(name),
    );
    try {
      watch.arm();
      setTimeout(() => watch.close(), MISSING_POLL_MS);
      await mkdir(directory, { recursive: true });
      await new Promise((settle) => setTimeout(settle, MISSING_POLL_MS + 200));
      await writeFile(join(directory, "loyalty-banner.json"), "{}");
      await new Promise((settle) => setTimeout(settle, 200));

      expect(changes).to.deep.equal([]);
    } finally {
      watch.close();
      await rm(projectRoot, { recursive: true, force: true });
    }
  });
});
