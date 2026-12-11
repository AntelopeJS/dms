import path from "node:path";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { z } from "zod";
import { listDesignSystems } from "../../../implementations/dms-builder/engine";
import { MOCKUP_DESIGN_API } from "../../../mockup";
import {
  createDesignFixture,
  designPath,
  destroyDesignFixture,
  OP_TIMEOUT,
} from "../builder/helpers/design-harness";
import { createMockup } from "../builder/helpers/design-systems-harness";
import { authorizedClient, registerUser } from "../../helpers/auth";
import { ENGINE_DESIGN } from "../../helpers/design-engine";
import {
  filesUnder,
  fixtureRoot,
  folderExists,
  folderNames,
  LOGO,
  makeFolder,
  readTextFile,
  removeFolder,
  writeUnder,
} from "../../helpers/design-versions";
import { createClient } from "../../helpers/http";
import { serveMockupRoutes } from "../../helpers/mockup-routes";

const SYSTEMS = `${MOCKUP_DESIGN_API}/systems`;
const PLATFORM = `${MOCKUP_DESIGN_API}/platform`;
const SHOP = `${MOCKUP_DESIGN_API}?mockup=shop`;

const radius = (rem: number) => ({
  action: `Radius ${rem}rem`,
  tokens: {
    base: {
      ui: {
        radius: { $type: "dimension", $value: { value: rem, unit: "rem" } },
      },
    },
  },
});

const entry = z.object({
  name: z.string(),
  platform: z.boolean(),
  seq: z.number(),
});

const systemList = z.object({ systems: z.array(entry) });

const created = z.object({ ok: z.literal(true), data: entry });

const values = z.record(z.string(), z.string());

const mockupRead = z.object({
  ok: z.literal(true),
  data: z.object({
    design: z.object({
      exists: z.boolean(),
      directory: z.string(),
      compiled: z.object({ values: z.object({ light: values }) }),
    }),
    system: entry.optional(),
    project: z.object({ values: z.object({ light: values }) }).optional(),
    projectDirectory: z.string(),
  }),
});

const historyList = z.object({
  versions: z.array(z.object({ seq: z.number(), summary: z.string() })),
});

const notFoundAnswer = z.object({
  ok: z.literal(false),
  error: z.object({ code: z.string() }),
});

const previewAnswer = z.object({
  ok: z.literal(true),
  data: z.object({ values: z.object({ light: values }) }),
});

function rootPath(...parts: string[]): string {
  return path.join(fixtureRoot(), ...parts);
}

function systemPath(name: string, ...parts: string[]): string {
  return rootPath("design-systems", name, ...parts);
}

const platformFile = () => rootPath("design-systems", "platform.json");

/** Points the spec of mockup `shop` at the design system `design`, as the viewer's spec edit does. */
function useSystem(design: string): void {
  writeUnder(
    rootPath("mockups", "shop"),
    "spec.json",
    `${JSON.stringify({ version: 1, title: "shop", pages: [], design })}\n`,
  );
}

function writePlatformFile(text: string): void {
  writeUnder(rootPath("design-systems"), "platform.json", text);
}

function serveDesign(suite: Mocha.Suite | Mocha.Context) {
  suite.timeout(OP_TIMEOUT);
  const served = serveMockupRoutes(
    JSON.stringify({ version: 1, pages: [] }),
    undefined,
    undefined,
    ENGINE_DESIGN,
  );
  beforeEach(() => {
    createDesignFixture();
    createMockup("shop");
  });
  afterEach(() => {
    destroyDesignFixture();
  });
  return (): AxiosInstance => served().owner;
}

async function makeSystem(
  owner: AxiosInstance,
  name: string,
  from?: string,
): Promise<z.infer<typeof entry>> {
  const answer = await owner.post(SYSTEMS, from ? { name, from } : { name });
  return created.parse(answer.data).data;
}

async function systemsOf(owner: AxiosInstance) {
  return systemList.parse((await owner.get(SYSTEMS)).data).systems;
}

async function readMockup(owner: AxiosInstance) {
  return mockupRead.parse((await owner.get(SHOP)).data).data;
}

const platformNames = () =>
  listDesignSystems()
    .filter(({ platform }) => platform)
    .map(({ name }) => name);

describe("[unit] the platform system", function () {
  const owner = serveDesign(this);

  it("is default when the platform file is absent, and the list says so with default first", async () => {
    await makeSystem(owner(), "kiosk");

    expect(
      (await systemsOf(owner())).map(({ name, platform }) => [name, platform]),
    ).to.deep.equal([
      ["default", true],
      ["kiosk", false],
    ]);
    expect(folderExists(platformFile())).to.equal(false);
  });

  it("is default for a platform file that names an unlisted or invalid system, carries a key more, holds no valid JSON or is no file (fails when the name is trusted unlisted, a loose read takes an extra key, or a bad file throws)", async () => {
    await makeSystem(owner(), "kiosk");
    const unusable = [
      "",
      "{ not json",
      "[]",
      '{"platform":"ghost"}',
      '{"platform":"Not Valid"}',
      '{"platform":"../design"}',
      '{"platform":3}',
      '{"other":"kiosk"}',
      '{"platform":"kiosk","extra":true}',
    ];

    for (const text of unusable) {
      writePlatformFile(text);
      expect(platformNames(), text).to.deep.equal(["default"]);
    }
    removeFolder(platformFile());
    makeFolder(platformFile());
    expect(platformNames()).to.deep.equal(["default"]);
  });

  it("moves with PUT /platform, which writes platform.json whole and no other file, and GET /systems and a mockup on the platform system report it", async () => {
    writeUnder(systemPath("kiosk"), "theme.json", "{}\n");
    const before = filesUnder(systemPath("kiosk"));

    const moved = await owner().put(PLATFORM, { system: "kiosk" });

    expect(moved.status).to.equal(200);
    const expected = [
      ["default", false],
      ["kiosk", true],
    ];
    expect(
      systemList
        .parse(moved.data)
        .systems.map(({ name, platform }) => [name, platform]),
    ).to.deep.equal(expected);
    expect(
      (await systemsOf(owner())).map(({ name, platform }) => [name, platform]),
    ).to.deep.equal(expected);
    expect(readTextFile(platformFile())).to.equal('{"platform":"kiosk"}\n');
    expect(folderNames(rootPath("design-systems"))).to.deep.equal([
      "kiosk",
      "platform.json",
    ]);
    expect(filesUnder(systemPath("kiosk"))).to.deep.equal(before);
    expect((await readMockup(owner())).system).to.include({
      name: "kiosk",
      platform: true,
    });
  });

  it("is the system a mockup that names default reads as no longer the platform one, with the platform system's values as its project", async () => {
    await makeSystem(owner(), "kiosk");
    await owner().patch(`${MOCKUP_DESIGN_API}?mockup=shop`, radius(0.5));
    useSystem("kiosk");
    await owner().patch(SHOP, radius(2));
    await owner().put(PLATFORM, { system: "kiosk" });
    useSystem("default");

    const read = await readMockup(owner());

    expect(read.system).to.include({ name: "default", platform: false });
    expect(read.design.compiled.values.light["--ui-radius"]).to.equal("0.5rem");
    expect(read.project?.values.light["--ui-radius"]).to.equal("2rem");
    expect(read.projectDirectory).to.equal(systemPath("kiosk"));
  });

  it("moves back to default by PUT /platform, replacing the file", async () => {
    await makeSystem(owner(), "kiosk");
    await owner().put(PLATFORM, { system: "kiosk" });

    await owner().put(PLATFORM, { system: "default" });

    expect(readTextFile(platformFile())).to.equal('{"platform":"default"}\n');
    expect(platformNames()).to.deep.equal(["default"]);
  });

  it("answers 404 for an unlisted or invalid system and 400 for a bad body, and writes nothing", async () => {
    await makeSystem(owner(), "kiosk");

    const answers = await Promise.all(
      [
        { system: "ghost" },
        { system: "Not Valid" },
        { system: "../design" },
        { system: 3 },
        { system: "kiosk", extra: true },
        {},
        [],
      ].map(async (body) => (await owner().put(PLATFORM, body)).status),
    );

    expect(answers).to.deep.equal([404, 404, 404, 400, 400, 400, 400]);
    expect(folderExists(platformFile())).to.equal(false);
  });

  it("refuses a member who is not the platform owner with 403, and a caller with no session with 401, and writes nothing", async () => {
    await makeSystem(owner(), "kiosk");
    const member = authorizedClient((await registerUser()).accessToken);

    const refused = [
      (await member.put(PLATFORM, { system: "kiosk" })).status,
      (await createClient().put(PLATFORM, { system: "kiosk" })).status,
    ];

    expect(refused).to.deep.equal([403, 401]);
    expect(folderExists(platformFile())).to.equal(false);
    expect(platformNames()).to.deep.equal(["default"]);
  });
});

describe("[unit] creating a design system", function () {
  const owner = serveDesign(this);

  it("makes a blank system that holds its theme file alone, compiles to the DMS default and keeps its first version", async () => {
    const made = await makeSystem(owner(), "kiosk");
    useSystem("kiosk");
    const plain = await readMockup(owner());
    const history = historyList.parse(
      (await owner().get(`${SYSTEMS}/kiosk/history`)).data,
    );

    expect(made).to.deep.equal({ name: "kiosk", platform: false, seq: 1 });
    expect([...filesUnder(systemPath("kiosk")).keys()]).to.deep.equal([
      "theme.json",
    ]);
    expect(plain.design.exists).to.equal(true);
    useSystem("default");
    const standard = await readMockup(owner());
    expect(plain.design.compiled.values).to.deep.equal(
      standard.design.compiled.values,
    );
    expect(history.versions).to.deep.equal([
      { seq: 1, summary: "Created blank" },
    ]);
  });

  it("copies the builder files of a listed system, logos included, and leaves the source as it was", async () => {
    writeUnder(designPath(""), "brand/logo.svg", LOGO);
    await owner().patch(MOCKUP_DESIGN_API, radius(0.5));
    const source = filesUnder(designPath(""));

    const made = await makeSystem(owner(), "copy", "default");
    const again = await makeSystem(owner(), "second", "copy");

    expect(made.name).to.equal("copy");
    expect([...source.keys()]).to.include("brand/logo.svg");
    expect(filesUnder(systemPath("copy"))).to.deep.equal(source);
    expect(filesUnder(systemPath("second"))).to.deep.equal(source);
    expect(filesUnder(designPath(""))).to.deep.equal(source);
    expect(again.seq).to.equal(1);
    expect(
      historyList.parse((await owner().get(`${SYSTEMS}/copy/history`)).data)
        .versions[0]?.summary,
    ).to.equal("Copied from default");
  });

  it("takes the next free name for a taken one, default included, and leaves the system holding the name as it was (fails when a taken name is overwritten)", async () => {
    await makeSystem(owner(), "kiosk");
    useSystem("kiosk");
    await owner().patch(SHOP, radius(2));
    const kiosk = filesUnder(systemPath("kiosk"));

    const names = [
      (await makeSystem(owner(), "kiosk")).name,
      (await makeSystem(owner(), "kiosk")).name,
      (await makeSystem(owner(), "default")).name,
    ];

    expect(names).to.deep.equal(["kiosk-2", "kiosk-3", "default-2"]);
    expect(filesUnder(systemPath("kiosk"))).to.deep.equal(kiosk);
    expect((await systemsOf(owner())).map(({ name }) => name)).to.deep.equal([
      "default",
      "default-2",
      "kiosk",
      "kiosk-2",
      "kiosk-3",
    ]);
  });

  it("gives two requests sent at once for one name two systems (fails when both take the name the first finds free)", async () => {
    const names = await Promise.all([
      makeSystem(owner(), "kiosk"),
      makeSystem(owner(), "kiosk"),
    ]);

    expect(names.map(({ name }) => name).sort()).to.deep.equal([
      "kiosk",
      "kiosk-2",
    ]);
  });

  it("answers 404 for a `from` that is not listed, or not a name, and creates nothing", async () => {
    const answers = await Promise.all(
      ["ghost", "Not Valid", "../design", "platform.json"].map(
        async (from) =>
          (await owner().post(SYSTEMS, { name: "kiosk", from })).status,
      ),
    );

    expect(answers).to.deep.equal([404, 404, 404, 404]);
    expect(folderExists(rootPath("design-systems"))).to.equal(false);
  });

  it("answers 400 for an invalid name or a bad body, and creates nothing", async () => {
    const answers = await Promise.all(
      [
        { name: "Not Valid" },
        { name: "../x" },
        { name: "-a" },
        { name: "" },
        { name: "a".repeat(65) },
        { name: "platform.json" },
        { name: 3 },
        { name: "kiosk", extra: true },
        {},
      ].map(async (body) => (await owner().post(SYSTEMS, body)).status),
    );

    expect(answers).to.deep.equal(Array(9).fill(400));
    expect(folderExists(rootPath("design-systems"))).to.equal(false);
  });

  it("refuses a member with 403 and a caller with no session with 401, and creates nothing", async () => {
    const member = authorizedClient((await registerUser()).accessToken);

    const refused = [
      (await member.post(SYSTEMS, { name: "kiosk" })).status,
      (await member.get(SYSTEMS)).status,
      (await createClient().post(SYSTEMS, { name: "kiosk" })).status,
      (await createClient().get(SYSTEMS)).status,
    ];

    expect(refused).to.deep.equal([403, 403, 401, 401]);
    expect(folderExists(rootPath("design-systems"))).to.equal(false);
  });
});

describe("[unit] the design a mockup reads", function () {
  const owner = serveDesign(this);

  it("is the system its spec names, with the platform system's values as its project (fails when design/ is read for every mockup)", async () => {
    await makeSystem(owner(), "kiosk");
    await owner().patch(MOCKUP_DESIGN_API, radius(0.5));
    useSystem("kiosk");
    await owner().patch(SHOP, radius(2));

    const read = await readMockup(owner());

    expect(read.system).to.deep.equal({
      name: "kiosk",
      platform: false,
      seq: 2,
    });
    expect(read.design.directory).to.equal(systemPath("kiosk"));
    expect(read.design.compiled.values.light["--ui-radius"]).to.equal("2rem");
    expect(read.project?.values.light["--ui-radius"]).to.equal("0.5rem");
    expect(read.projectDirectory).to.equal(designPath(""));
  });

  it("is the platform system for a spec that names none, with no project (fails when a project is always sent)", async () => {
    const read = await readMockup(owner());

    expect(read.system).to.deep.equal({
      name: "default",
      platform: true,
      seq: 1,
    });
    expect(read.project).to.equal(undefined);
  });

  it("is the platform system for a spec that names a system the project does not list", async () => {
    await makeSystem(owner(), "kiosk");
    await owner().put(PLATFORM, { system: "kiosk" });
    await owner().patch(SHOP, radius(2));
    useSystem("gone");

    const read = await readMockup(owner());

    expect(read.system).to.include({ name: "kiosk", platform: true });
    expect(read.design.directory).to.equal(systemPath("kiosk"));
    expect(read.project).to.equal(undefined);
  });

  it("previews and exports over the system, not design/", async () => {
    await makeSystem(owner(), "kiosk");
    await owner().patch(MOCKUP_DESIGN_API, radius(0.5));
    useSystem("kiosk");
    await owner().patch(SHOP, radius(2));

    const radiusOf = async (url: string) =>
      previewAnswer.parse((await owner().post(url, {})).data).data.values.light[
        "--ui-radius"
      ];

    expect(await radiusOf(`${MOCKUP_DESIGN_API}/preview?mockup=shop`)).to.equal(
      "2rem",
    );
    expect(await radiusOf(`${MOCKUP_DESIGN_API}/preview`)).to.equal("0.5rem");
  });

  it("answers not_found for a mockup nobody has on every route that takes ?mockup=, rather than the platform's design (fails when a route falls back to the platform system)", async () => {
    const ghost = "?mockup=ghost";
    const answers = [
      await owner().get(`${MOCKUP_DESIGN_API}${ghost}`),
      await owner().post(`${MOCKUP_DESIGN_API}/preview${ghost}`, {}),
      await owner().get(`${MOCKUP_DESIGN_API}/export${ghost}`),
      await owner().patch(`${MOCKUP_DESIGN_API}${ghost}`, radius(1)),
    ];

    for (const answer of answers) {
      expect(notFoundAnswer.parse(answer.data).error.code).to.equal(
        "not_found",
      );
    }
    expect(folderExists(designPath(""))).to.equal(false);
  });

  it("prints the platform system and the system the mockup reads in its fingerprint (fails when only the platform system or only design/ is printed)", async () => {
    await makeSystem(owner(), "kiosk");
    const own = await ENGINE_DESIGN.fingerprint("shop");
    useSystem("kiosk");
    const onKiosk = await ENGINE_DESIGN.fingerprint("shop");
    await owner().patch(SHOP, radius(2));
    const edited = await ENGINE_DESIGN.fingerprint("shop");
    const noMockup = await ENGINE_DESIGN.fingerprint();
    await owner().put(PLATFORM, { system: "kiosk" });
    const moved = await ENGINE_DESIGN.fingerprint("shop");
    useSystem("default");
    const backOnDefault = await ENGINE_DESIGN.fingerprint("shop");

    expect(new Set([own, onKiosk, edited, moved, backOnDefault]).size).to.equal(
      5,
    );
    expect(await ENGINE_DESIGN.fingerprint()).to.not.equal(noMockup);
  });
});

describe("[unit] writing the design of a mockup", function () {
  const owner = serveDesign(this);

  it("writes the system the mockup draws with, leaves design/ untouched and records a version of that system alone", async () => {
    await makeSystem(owner(), "kiosk");
    useSystem("kiosk");

    const written = await owner().patch(SHOP, radius(1));

    expect(written.status, JSON.stringify(written.data)).to.equal(200);
    expect([...filesUnder(systemPath("kiosk")).keys()].sort()).to.deep.equal(
      [
        "theme.json",
        "tokens/base.tokens.json",
        "tokens/design.resolver.json",
        "tokens/dark.tokens.json",
        "tokens/light.tokens.json",
      ].sort(),
    );
    expect(folderExists(designPath(""))).to.equal(false);
    expect(
      historyList
        .parse((await owner().get(`${SYSTEMS}/kiosk/history`)).data)
        .versions.map(({ seq, summary }) => [seq, summary]),
    ).to.deep.equal([
      [2, "Radius 1rem"],
      [1, "Created blank"],
    ]);
    expect(
      folderExists(rootPath(".antelope", "design-history", "default")),
    ).to.equal(false);
  });

  it("writes the platform system for a mockup that names none, wherever the platform flag is (fails when design/ is written)", async () => {
    await makeSystem(owner(), "kiosk");
    await owner().put(PLATFORM, { system: "kiosk" });

    await owner().patch(SHOP, radius(1));

    expect(
      filesUnder(systemPath("kiosk")).has("tokens/base.tokens.json"),
    ).to.equal(true);
    expect(folderExists(designPath(""))).to.equal(false);
  });

  it("refuses a write that carries a stale version, and records nothing for it", async () => {
    await makeSystem(owner(), "kiosk");
    useSystem("kiosk");

    const refused = await owner().patch(SHOP, {
      ...radius(1),
      expectedVersion: "stale",
    });

    expect(z.object({ ok: z.literal(false) }).parse(refused.data).ok).to.equal(
      false,
    );
    expect(
      historyList.parse((await owner().get(`${SYSTEMS}/kiosk/history`)).data)
        .versions,
    ).to.have.length(1);
  });
});
