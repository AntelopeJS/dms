import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { z } from "zod";
import {
  designHistoryDirectory,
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
      design: await keepDesign(root, DEFAULT_DESIGN_SYSTEM),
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

describe("[unit] the design version a mockup version records", function () {
  const served = serveMockupRoutes(JSON.stringify(spec("Home")));
  let owner: AxiosInstance;
  let root: string;

  beforeEach(async () => {
    ({ owner, dir: root } = served());
    await Promise.all(
      [".antelope", "design", "design-systems"].map((folder) =>
        rm(join(root, folder), { recursive: true, force: true }),
      ),
    );
    await writeFile(
      join(root, "mockups", "desk", "spec.json"),
      JSON.stringify(spec("Home")),
    );
  });

  async function setDesign(brand: string, system?: string): Promise<void> {
    const folder = system
      ? join(root, "design-systems", system)
      : join(root, "design");
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, "theme.json"), themeText(brand));
  }

  async function put(title: string, design?: string): Promise<void> {
    await sealedWrite(root, title, design);
  }

  async function listed() {
    return list.parse((await owner.get(HISTORY)).data).versions;
  }

  it("records the newest version of the platform system with a write, and the list and the version answer say so", async () => {
    await setDesign("One");
    await put("Orders");

    const [newest] = await listed();
    const answer = version.parse((await owner.get(`${HISTORY}/2`)).data);
    const kept = await listDesignVersions(root, DEFAULT_DESIGN_SYSTEM);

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
      join(root, "mockups"),
      DESK,
      await readFile(join(root, "mockups", "desk", "spec.json"), "utf8"),
    );

    const kept = await readVersionsIn(
      designHistoryDirectory(root, DEFAULT_DESIGN_SYSTEM),
    );
    expect(recorded).to.equal(undefined);
    expect(kept.map(({ seq }) => seq)).to.deep.equal([1]);
  });

  it("answers no design for a version recorded without one", async () => {
    await mkdir(join(root, ".antelope", "mockup-history", "desk"), {
      recursive: true,
    });
    await writeFile(
      join(root, ".antelope", "mockup-history", "desk", "1.json"),
      JSON.stringify({
        seq: 1,
        at: new Date().toISOString(),
        by: "you",
        summary: "Old",
        spec: spec("Home"),
      }),
    );

    const [old] = await listed();
    const answer = version.parse((await owner.get(`${HISTORY}/1`)).data);

    expect(old.design).to.equal(undefined);
    expect(answer.design).to.equal(undefined);
  });
});

describe("[unit] restoring a mockup version with its design system", function () {
  const served = serveMockupRoutes(JSON.stringify(spec("Home")));
  let owner: AxiosInstance;
  let root: string;

  beforeEach(async () => {
    ({ owner, dir: root } = served());
    await Promise.all(
      [".antelope", "design", "design-systems"].map((folder) =>
        rm(join(root, folder), { recursive: true, force: true }),
      ),
    );
    await writeFile(
      join(root, "mockups", "desk", "spec.json"),
      JSON.stringify(spec("Home")),
    );
  });

  async function setTheme(brand: string): Promise<void> {
    await mkdir(join(root, "design"), { recursive: true });
    await writeFile(join(root, "design", "theme.json"), themeText(brand));
  }

  async function put(title: string): Promise<void> {
    await sealedWrite(root, title);
  }

  async function theme(): Promise<string> {
    return readFile(join(root, "design", "theme.json"), "utf8");
  }

  async function newest() {
    return version.parse((await owner.get(`${HISTORY}/${await top()}`)).data);
  }

  async function top(): Promise<number> {
    const [first] = list.parse((await owner.get(HISTORY)).data).versions;
    return first.seq;
  }

  async function restore(seq: number, body?: { design: boolean }) {
    return written.parse(
      (await owner.post(`${HISTORY}/${seq}/restore`, body)).data,
    );
  }

  async function designSeqs(): Promise<number[]> {
    return (await listDesignVersions(root, DEFAULT_DESIGN_SYSTEM)).map(
      ({ seq }) => seq,
    );
  }

  async function twoDesigns(): Promise<void> {
    await setTheme("One");
    await put("Orders");
    await setTheme("Two");
    await put("Customers");
  }

  it("brings the design system back as a new version equal to the recorded one when asked, and the restored mockup version records it", async () => {
    await twoDesigns();
    const recorded = await listDesignVersions(root, DEFAULT_DESIGN_SYSTEM);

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
    const [restored] = await listDesignVersions(root, DEFAULT_DESIGN_SYSTEM);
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
    await setTheme("Three");

    const result = await restore(3, { design: true });

    expect(result.ok).to.equal(true);
    expect(await theme()).to.equal(themeText("Two"));
    expect(await designSeqs()).to.deep.equal([4, 3, 2, 1]);
  });

  it("leaves the design system as it is when the pages of the version are refused (fails when the design is restored before the spec is checked)", async () => {
    await setTheme("One");
    await recordRefusedPages(root);
    const refusedSeq = await top();
    await setTheme("Two");
    await put("Customers");

    const result = await restore(refusedSeq, { design: true });

    expect(result.ok).to.equal(false);
    expect(await theme()).to.equal(themeText("Two"));
  });

  it("refuses the whole restore when the design version no longer compiles, and writes neither the pages nor the design", async () => {
    await mkdir(join(root, "design"), { recursive: true });
    await writeFile(join(root, "design", "theme.json"), "{ not json");
    await put("Orders");
    await setTheme("Fine");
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
