import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect } from "chai";
import { z } from "zod";
import {
  designHistoryDirectory,
  forgetHistory,
  keepDesign,
  listDesignVersions,
  parseMockupName,
  readVersionsIn,
  recordDiskText,
  recordVersion,
  writeSpec,
} from "../../../mockup";
import { DEFAULT_DESIGN_SYSTEM } from "../../../implementations/dms-builder/engine/design-systems";
import { MOCKUP_API, serveMockupRoutes } from "../../helpers/mockup-routes";
import { themeText } from "../../helpers/design-versions";
import { writeLegacyHistory } from "../../helpers/mockup-history";

const HISTORY = `${MOCKUP_API}/desk/history`;

const spec = (title: string, design?: string) => ({
  version: 1,
  ...(design && { design }),
  pages: [{ id: "home", title, tree: [] }],
});

const DESK = parseMockupName("desk");

async function sealedWrite(
  root: string,
  title: string,
  design?: string,
): Promise<void> {
  if (!DESK) throw new Error("desk is a mockup name");
  const result = await writeSpec(
    join(root, "mockups"),
    DESK,
    spec(title, design),
    { by: "you", sealed: true },
  );
  expect(result.ok).to.equal(true);
}

async function recordRefusedPages(root: string): Promise<void> {
  if (!DESK) throw new Error("desk is a mockup name");
  await recordVersion(
    join(root, "mockups"),
    DESK,
    {
      version: 1,
      pages: [{ id: "home", title: "Old", tree: [{ type: "GoneBlock" }] }],
    },
    {
      by: "you",
      sealed: true,
      design: () => keepDesign(root, DEFAULT_DESIGN_SYSTEM),
    },
  );
}

const designState = z.object({
  system: z.string(),
  seq: z.number(),
  current: z.boolean(),
  platform: z.boolean(),
});

const list = z.object({
  versions: z.array(
    z.object({ seq: z.number(), design: designState.optional() }),
  ),
});

const version = z.object({ seq: z.number(), design: designState.optional() });

const written = z.union([
  z.object({ ok: z.literal(true) }),
  z.object({
    ok: z.literal(false),
    errors: z.array(z.object({ path: z.string(), message: z.string() })),
  }),
]);

function useDesk() {
  const served = serveMockupRoutes(JSON.stringify(spec("Home")));
  const owner = () => served().owner;
  const root = () => served().dir;

  beforeEach(async () => {
    await Promise.all(
      [
        ".antelope",
        "design",
        "design-systems",
        join("mockups", "desk", "history"),
      ].map((folder) =>
        rm(join(root(), folder), { recursive: true, force: true }),
      ),
    );
    if (DESK) forgetHistory(join(root(), "mockups"), DESK);
    await writeFile(
      join(root(), "mockups", "desk", "spec.json"),
      JSON.stringify(spec("Home")),
    );
  });

  async function setDesign(brand: string, system?: string): Promise<void> {
    const folder = system
      ? join(root(), "design-systems", system)
      : join(root(), "design");
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, "theme.json"), themeText(brand));
  }

  const put = (title: string, design?: string) =>
    sealedWrite(root(), title, design);
  const listed = async () =>
    list.parse((await owner().get(HISTORY)).data).versions;

  return { owner, root, setDesign, put, listed };
}

describe("[unit] the design version a mockup version records", function () {
  const { owner, root, setDesign, put, listed } = useDesk();

  it("records the newest version of the platform system with a write, and the list and the version answer say so", async () => {
    await setDesign("One");
    await put("Orders");

    const [newest] = await listed();
    const answer = version.parse((await owner().get(`${HISTORY}/2`)).data);
    const kept = await listDesignVersions(root(), DEFAULT_DESIGN_SYSTEM);

    expect(kept.map(({ seq }) => seq)).to.deep.equal([1]);
    const expected = {
      system: "default",
      seq: 1,
      current: true,
      platform: true,
    };
    expect(newest.design).to.deep.equal(expected);
    expect(answer.design).to.deep.equal(expected);
  });

  it("tells a version made with an older design version from one made with the newest (fails when current is always true)", async () => {
    await setDesign("One");
    await put("Orders");
    await setDesign("Two");
    await put("Customers");

    const [newest, older] = await listed();

    expect(newest.design).to.include({ seq: 2, current: true });
    expect(older.design).to.include({ seq: 1, current: false });
  });

  it("records the system a spec names when the project lists it", async () => {
    await setDesign("Kiosk", "kiosk");
    await put("Kiosk page", "kiosk");

    const [kiosk] = await listed();

    expect(kiosk.design).to.deep.equal({
      system: "kiosk",
      seq: 1,
      current: true,
      platform: false,
    });
  });

  it("keeps no design version for a save that records no mockup version (fails when every observed save keeps one)", async () => {
    if (!DESK) throw new Error("desk is a mockup name");
    await setDesign("One");
    await put("Orders");
    await setDesign("Two");

    const recorded = await recordDiskText(
      join(root(), "mockups"),
      DESK,
      await readFile(join(root(), "mockups", "desk", "spec.json"), "utf8"),
    );

    const kept = await readVersionsIn(
      designHistoryDirectory(root(), DEFAULT_DESIGN_SYSTEM),
    );
    expect(recorded).to.equal(undefined);
    expect(kept.map(({ seq }) => seq)).to.deep.equal([1]);
  });

  it("answers no design for a version recorded without one, moved from the history kept outside the mockup", async () => {
    if (!DESK) throw new Error("desk is a mockup name");
    await writeLegacyHistory(join(root(), "mockups"), DESK, [
      {
        seq: 1,
        at: new Date().toISOString(),
        by: "you",
        summary: "Old",
        spec: spec("Home"),
      },
    ]);

    const [old] = await listed();
    const answer = version.parse((await owner().get(`${HISTORY}/1`)).data);

    expect(old.design).to.equal(undefined);
    expect(answer.design).to.equal(undefined);
  });
});

describe("[unit] restoring a mockup version with its design system", function () {
  const { owner, root, setDesign, put, listed } = useDesk();

  const theme = () => readFile(join(root(), "design", "theme.json"), "utf8");
  const top = async () => (await listed())[0].seq;
  const newest = async () =>
    version.parse((await owner().get(`${HISTORY}/${await top()}`)).data);
  const restore = async (seq: number, body?: { design: boolean }) =>
    written.parse((await owner().post(`${HISTORY}/${seq}/restore`, body)).data);
  const designSeqs = async () =>
    (await listDesignVersions(root(), DEFAULT_DESIGN_SYSTEM)).map(
      ({ seq }) => seq,
    );

  async function twoDesigns(): Promise<void> {
    await setDesign("One");
    await put("Orders");
    await setDesign("Two");
    await put("Customers");
  }

  it("brings the design system back as a new version equal to the recorded one when asked, and the restored mockup version records it", async () => {
    await twoDesigns();
    const recorded = await listDesignVersions(root(), DEFAULT_DESIGN_SYSTEM);

    const result = await restore(2, { design: true });
    const after = await newest();

    expect(result.ok).to.equal(true);
    expect(await theme()).to.equal(themeText("One"));
    expect(await designSeqs()).to.deep.equal([3, 2, 1]);
    expect(recorded.map(({ seq }) => seq)).to.deep.equal([2, 1]);
    expect(after.design).to.deep.equal({
      system: "default",
      seq: 3,
      current: true,
      platform: true,
    });
    const [restored] = await listDesignVersions(root(), DEFAULT_DESIGN_SYSTEM);
    expect(restored).to.include({
      summary: "Restored version 1",
      by: "you",
      parent: 1,
    });
  });

  it("leaves the design system as it is without the body, with design false and when the version used its newest version (fails when the design is always restored)", async () => {
    await twoDesigns();

    await restore(2);
    await restore(2, { design: false });
    await restore(3, { design: true });

    expect(await theme()).to.equal(themeText("Two"));
    expect(await designSeqs()).to.deep.equal([2, 1]);
    expect((await newest()).design).to.include({ seq: 2, current: true });
  });

  it("takes back a hand edit made after the newest recorded design version when asked (fails when the newest recorded version counts as the files on disk)", async () => {
    await twoDesigns();
    await setDesign("Three");

    const result = await restore(3, { design: true });

    expect(result.ok).to.equal(true);
    expect(await theme()).to.equal(themeText("Two"));
    expect(await designSeqs()).to.deep.equal([4, 3, 2, 1]);
  });

  it("leaves the design system as it is when the pages of the version are refused (fails when the design is restored before the spec is checked)", async () => {
    await setDesign("One");
    await recordRefusedPages(root());
    const refusedSeq = await top();
    await setDesign("Two");
    await put("Customers");

    const result = await restore(refusedSeq, { design: true });

    expect(result.ok).to.equal(false);
    expect(await theme()).to.equal(themeText("Two"));
  });

  it("refuses the whole restore when the design version no longer compiles, and writes neither the pages nor the design", async () => {
    await mkdir(join(root(), "design"), { recursive: true });
    await writeFile(join(root(), "design", "theme.json"), "{ not json");
    await put("Orders");
    await setDesign("Fine");
    await put("Customers");
    const before = await top();

    const result = await restore(2, { design: true });

    expect(result.ok).to.equal(false);
    expect(!result.ok && result.errors[0].path).to.equal("design");
    expect(await theme()).to.equal(themeText("Fine"));
    expect(await top()).to.equal(before);
    expect(await designSeqs()).to.deep.equal([2, 1]);
  });
});
