import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect } from "chai";
import { namedPageTarget, undrawnPage } from "../../../mcp/page-verify";

describe("[unit] page_verify mockup target", () => {
  let mockupsDir: string;

  before(async () => {
    mockupsDir = join(
      await mkdtemp(join(tmpdir(), "dms-page-verify-target-")),
      "mockups",
    );
    await mkdir(join(mockupsDir, "desk"), { recursive: true });
    await writeFile(
      join(mockupsDir, "desk", "spec.json"),
      JSON.stringify({
        version: 1,
        pages: [
          { id: "users", title: "Users", tree: [] },
          { id: "orders", title: "Orders", tree: [] },
        ],
      }),
    );
  });

  after(async () => {
    await rm(join(mockupsDir, ".."), { recursive: true, force: true });
  });

  it("names the mockup's first page when the caller names none, as the viewer opens its Overview without one (fails when the viewer is left to pick)", async () => {
    expect(await namedPageTarget(mockupsDir, { name: "desk" })).to.deep.equal({
      name: "desk",
      page: "users",
    });
  });

  it("keeps the page the caller names, and a mockup with no readable spec as asked (fails when an asked page is replaced)", async () => {
    expect(
      await namedPageTarget(mockupsDir, { name: "desk", page: "orders" }),
    ).to.deep.equal({ name: "desk", page: "orders" });
    expect(
      await namedPageTarget(mockupsDir, { name: "nowhere" }),
    ).to.deep.equal({ name: "nowhere" });
  });

  it("says a page id the mockup lacks is not drawn, and names those that are (fails when the viewer's first page is compared under that id)", async () => {
    const reason = await undrawnPage(mockupsDir, {
      name: "desk",
      page: "ordres",
    });
    expect(reason).to.include('no page "ordres"').and.include("users, orders");
    expect(
      await undrawnPage(mockupsDir, { name: "desk", page: "orders" }),
    ).to.equal(undefined);
    expect(
      await undrawnPage(mockupsDir, { name: "nowhere", page: "orders" }),
    ).to.equal(undefined);
  });
});
