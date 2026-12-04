import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect } from "chai";
import { z } from "zod";
import { PageCaptureStore, parseMockupName } from "../../../mockup";
import { MOCKUP_API, serveMockupRoutes } from "../../helpers/mockup-routes";

const BASE = `${MOCKUP_API}/desk/captures`;

const WEBP = Buffer.concat([
  Buffer.from("RIFF"),
  Buffer.from([0x1a, 0, 0, 0]),
  Buffer.from("WEBPVP8 "),
  Buffer.from("home"),
]);
const WEBP_NEXT = Buffer.concat([WEBP.subarray(0, 20), Buffer.from("next")]);

const dataUrl = (bytes: Buffer) =>
  `data:image/webp;base64,${bytes.toString("base64")}`;

const spec = (...ids: string[]) =>
  JSON.stringify({
    version: 1,
    title: "Desk",
    pages: ids.map((id) => ({
      id,
      title: id,
      tree: [{ type: "KpiCard", options: {} }],
    })),
  });

const viewSchema = z.object({ key: z.string(), src: z.string() });
const listedSchema = z.record(
  z.string(),
  z.object({ light: viewSchema.optional(), dark: viewSchema.optional() }),
);

describe("[unit] mockup routes: a capture per color scheme", () => {
  const served = serveMockupRoutes(spec("home", "constructor"));
  const put = (page: string, scheme: string, key: string, bytes = WEBP) =>
    served().owner.put(
      `${BASE}/${page}`,
      { scheme, key, image: dataUrl(bytes) },
      { validateStatus: () => true },
    );
  const listed = async () =>
    listedSchema.parse((await served().owner.get(BASE)).data);

  it("keeps the capture of each scheme of a page beside the other, and a new key of one replaces that one alone (fails when the dark capture overwrites the light one, or is dropped, or a recapture of one scheme drops the other)", async () => {
    await put("home", "light", "k-light");
    await put("home", "dark", "k-dark", WEBP_NEXT);
    await put("home", "light", "k-light-2");

    const answer = await listed();

    expect(answer.home?.light?.key).to.equal("k-light-2");
    expect(answer.home?.dark?.key).to.equal("k-dark");
    expect(answer.home?.dark?.src).to.equal(dataUrl(WEBP_NEXT));
  });

  it("answers a page whose id is also a property of every object under its own name (fails when the answer is a plain object keyed by page id, which hands `constructor` the Object function)", async () => {
    await put("constructor", "dark", "k-ctor");

    const answer = await listed();

    expect(answer.constructor).to.deep.equal({
      dark: { key: "k-ctor", src: dataUrl(WEBP) },
    });
    expect(Object.keys(answer).sort()).to.deep.equal(["constructor", "home"]);
  });
});

describe("[unit] page capture store: its folder", () => {
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "dms-page-captures-"));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("sweeps a record an older version wrote without its scheme, and serves nothing from it (fails when a scheme-less record is served as a capture, or left on disk)", async () => {
    const desk = parseMockupName("desk");
    if (!desk) throw new Error("desk is not a mockup name");
    const folder = join(root, "desk");
    await mkdir(folder, { recursive: true });
    await writeFile(
      join(folder, "home.json"),
      JSON.stringify({ key: "k1", contentType: "image/webp" }),
    );

    const answer = await new PageCaptureStore(root).view(
      desk,
      new Set(["home"]),
    );

    expect(answer.json).to.equal("{}");
    expect(await readdir(folder)).to.deep.equal([]);
  });
});
