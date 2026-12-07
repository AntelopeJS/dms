import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect } from "chai";
import { readDefinitions } from "../../../utils/named-compositions";

const DEFINITION = JSON.stringify({
  description: "A loyalty banner",
  tree: { component: "DmsSectionHeader", props: { title: "Loyalty" } },
});

describe("[unit] a named composition linked from design/components/", () => {
  let projectRoot: string;

  beforeEach(async () => {
    projectRoot = await mkdtemp(join(tmpdir(), "dms-definition-links-"));
    await mkdir(join(projectRoot, "design", "components"), { recursive: true });
    await mkdir(join(projectRoot, "design", "shared"));
    await mkdir(join(projectRoot, "outside"));
    await writeFile(join(projectRoot, "outside", "banner.json"), DEFINITION);
    await writeFile(
      join(projectRoot, "design", "shared", "banner.json"),
      DEFINITION,
    );
  });

  afterEach(async () => {
    await rm(projectRoot, { recursive: true, force: true });
  });

  it("refuses a link that leads out of design/ and reads one that stays inside it (fails when the reader follows any link)", async () => {
    const components = join(projectRoot, "design", "components");
    await symlink(
      join(projectRoot, "outside", "banner.json"),
      join(components, "linked-out.json"),
    );
    await symlink(
      join(projectRoot, "design", "shared", "banner.json"),
      join(components, "linked-in.json"),
    );

    const reads = await readDefinitions(projectRoot);

    expect(reads.get("linked-out")).to.deep.equal({
      ok: false,
      reason: "leads out of the design directory through a link",
    });
    expect(reads.get("linked-in")).to.include({ ok: true });
  });
});
