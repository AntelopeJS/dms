import fs from "node:fs";
import path from "node:path";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { z } from "zod";
import { listDesignSystems } from "../../../implementations/dms-builder/engine";
import { MOCKUP_DESIGN_API } from "../../../mockup";
import {
  createDesignFixture,
  destroyDesignFixture,
  OP_TIMEOUT,
} from "../builder/helpers/design-harness";
import { createMockup } from "../builder/helpers/design-systems-harness";
import { authorizedClient, registerUser } from "../../helpers/auth";
import { ENGINE_DESIGN } from "../../helpers/design-engine";
import {
  FONT,
  fixtureRoot,
  folderExists,
  LOGO,
  writeUnder,
} from "../../helpers/design-versions";
import { createClient } from "../../helpers/http";
import { serveMockupRoutes } from "../../helpers/mockup-routes";

const SYSTEMS = `${MOCKUP_DESIGN_API}/systems`;
const PLATFORM = `${MOCKUP_DESIGN_API}/platform`;

const entry = z.object({
  name: z.string(),
  platform: z.boolean(),
  seq: z.number(),
});

const created = z.object({ ok: z.literal(true), data: entry });

const uses = z.object({
  mockups: z.array(z.string()),
  versions: z.number(),
});

const removed = z.object({
  ok: z.literal(true),
  data: z.object({ systems: z.array(entry) }),
});

const refused = z.object({
  ok: z.literal(false),
  error: z.discriminatedUnion("code", [
    z.object({ code: z.literal("unsupported"), detail: z.string() }),
    z.object({
      code: z.literal("referential_integrity"),
      blockedBy: z.array(z.string()),
    }),
  ]),
});

const historyList = z.object({
  versions: z.array(z.object({ seq: z.number(), summary: z.string() })),
});

const radius = {
  action: "Radius 1rem",
  tokens: {
    base: {
      ui: {
        radius: { $type: "dimension", $value: { value: 1, unit: "rem" } },
      },
    },
  },
};

function rootPath(...parts: string[]): string {
  return path.join(fixtureRoot(), ...parts);
}

const systemFolder = (name: string) => rootPath("design-systems", name);
const historyFolder = (name: string) =>
  rootPath(".antelope", "design-history", name);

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
  });
  afterEach(() => {
    destroyDesignFixture();
  });
  return (): AxiosInstance => served().owner;
}

async function makeSystem(owner: AxiosInstance, name: string) {
  const answer = await owner.post(SYSTEMS, { name });
  return created.parse(answer.data).data;
}

const listedNames = () => listDesignSystems().map(({ name }) => name);

describe("[unit] the mockups a design system is used by", function () {
  const owner = serveDesign(this);

  it("lists the mockups whose spec names the system, sorted, and how many versions its history keeps (fails when every mockup, or the platform's, is listed, or the count is the newest number of another system)", async () => {
    await makeSystem(owner(), "kiosk");
    await makeSystem(owner(), "other");
    createMockup("shop", "kiosk");
    createMockup("cafe", "kiosk");
    createMockup("plain");
    createMockup("elsewhere", "other");
    await owner().patch(`${MOCKUP_DESIGN_API}?mockup=shop`, radius);

    const answer = await owner().get(`${SYSTEMS}/kiosk/uses`);

    expect(answer.status).to.equal(200);
    expect(uses.parse(answer.data)).to.deep.equal({
      mockups: ["cafe", "shop"],
      versions: 2,
    });
  });

  it("lists a mockup whose folder is a link, so its system is not deleted under it (fails when a linked folder is skipped)", async () => {
    await makeSystem(owner(), "kiosk");
    createMockup("shop", "kiosk");
    fs.renameSync(rootPath("mockups", "shop"), rootPath("shared-shop"));
    fs.symlinkSync(rootPath("shared-shop"), rootPath("mockups", "shop"), "dir");

    const listed = await owner().get(`${SYSTEMS}/kiosk/uses`);
    const answer = await owner().delete(`${SYSTEMS}/kiosk`);

    expect(uses.parse(listed.data).mockups).to.deep.equal(["shop"]);
    expect(refused.parse(answer.data).error).to.deep.equal({
      code: "referential_integrity",
      blockedBy: ["shop"],
    });
    expect(folderExists(systemFolder("kiosk"))).to.equal(true);
  });

  it("lists no mockup for a system none names, and skips a spec that is unreadable or invalid", async () => {
    await makeSystem(owner(), "kiosk");
    createMockup("plain");
    writeUnder(rootPath("mockups", "broken"), "spec.json", "{ not json");
    writeUnder(rootPath("mockups", "array"), "spec.json", "[]");
    writeUnder(rootPath("mockups", "empty"), "other.json", "{}");

    const answer = await owner().get(`${SYSTEMS}/kiosk/uses`);

    expect(uses.parse(answer.data)).to.deep.equal({
      mockups: [],
      versions: 1,
    });
  });

  it("answers 404 for an unlisted or invalid system, and 403 and 401 for a member and a caller with no session", async () => {
    const member = authorizedClient((await registerUser()).accessToken);

    const statuses = [
      (await owner().get(`${SYSTEMS}/ghost/uses`)).status,
      (await owner().get(`${SYSTEMS}/Not Valid/uses`)).status,
      (await member.get(`${SYSTEMS}/default/uses`)).status,
      (await createClient().get(`${SYSTEMS}/default/uses`)).status,
    ];

    expect(statuses).to.deep.equal([404, 404, 403, 401]);
  });
});

describe("[unit] deleting a design system", function () {
  const owner = serveDesign(this);

  it("removes its folder with its logos and fonts and its history folder, and the list no longer has it (fails when only the folder, or only the history, goes)", async () => {
    await makeSystem(owner(), "kiosk");
    await makeSystem(owner(), "keep");
    writeUnder(systemFolder("kiosk"), "brand/logo.svg", LOGO);
    writeUnder(systemFolder("kiosk"), "fonts/face.woff2", FONT);
    await owner().get(`${SYSTEMS}/kiosk/history`);
    expect(folderExists(historyFolder("kiosk"))).to.equal(true);

    const answer = await owner().delete(`${SYSTEMS}/kiosk`);

    expect(answer.status).to.equal(200);
    expect(
      removed
        .parse(answer.data)
        .data.systems.map(({ name, platform }) => [name, platform]),
    ).to.deep.equal([
      ["default", true],
      ["keep", false],
    ]);
    expect(folderExists(systemFolder("kiosk"))).to.equal(false);
    expect(folderExists(historyFolder("kiosk"))).to.equal(false);
    expect(folderExists(systemFolder("keep"))).to.equal(true);
    expect(folderExists(historyFolder("keep"))).to.equal(true);
    expect(listedNames()).to.deep.equal(["default", "keep"]);
    expect((await owner().get(SYSTEMS)).status).to.equal(200);
  });

  it("lets a system of the same name start over with an empty history (fails when the old versions survive the delete)", async () => {
    await makeSystem(owner(), "kiosk");
    createMockup("shop", "kiosk");
    await owner().patch(`${MOCKUP_DESIGN_API}?mockup=shop`, radius);
    expect(
      uses.parse((await owner().get(`${SYSTEMS}/kiosk/uses`)).data),
    ).to.include({ versions: 2 });
    createMockup("shop");

    await owner().delete(`${SYSTEMS}/kiosk`);
    const again = await makeSystem(owner(), "kiosk");

    expect(again).to.deep.equal({ name: "kiosk", platform: false, seq: 1 });
    expect(
      historyList.parse((await owner().get(`${SYSTEMS}/kiosk/history`)).data)
        .versions,
    ).to.deep.equal([{ seq: 1, summary: "Created blank" }]);
  });

  it("refuses default, whose folder is design/, and removes nothing", async () => {
    await makeSystem(owner(), "kiosk");
    await owner().put(PLATFORM, { system: "kiosk" });

    const answer = await owner().delete(`${SYSTEMS}/default`);

    expect(refused.parse(answer.data).error).to.deep.equal({
      code: "unsupported",
      detail: "default",
    });
    expect(listedNames()).to.deep.equal(["default", "kiosk"]);
  });

  it("refuses default before the platform when default is the platform system", async () => {
    const answer = await owner().delete(`${SYSTEMS}/default`);

    expect(refused.parse(answer.data).error).to.deep.equal({
      code: "unsupported",
      detail: "default",
    });
  });

  it("refuses the platform system, and removes nothing (fails when the platform flag is not checked)", async () => {
    await makeSystem(owner(), "kiosk");
    await owner().put(PLATFORM, { system: "kiosk" });

    const answer = await owner().delete(`${SYSTEMS}/kiosk`);

    expect(refused.parse(answer.data).error).to.deep.equal({
      code: "unsupported",
      detail: "platform",
    });
    expect(folderExists(systemFolder("kiosk"))).to.equal(true);
    expect(folderExists(historyFolder("kiosk"))).to.equal(true);
  });

  it("refuses a system a mockup's spec names with the mockups sorted in blockedBy, and removes nothing (fails when a mockup of another system, or none, is named)", async () => {
    await makeSystem(owner(), "kiosk");
    await makeSystem(owner(), "other");
    createMockup("shop", "kiosk");
    createMockup("cafe", "kiosk");
    createMockup("plain", "other");

    const answer = await owner().delete(`${SYSTEMS}/kiosk`);

    expect(refused.parse(answer.data).error).to.deep.equal({
      code: "referential_integrity",
      blockedBy: ["cafe", "shop"],
    });
    expect(folderExists(systemFolder("kiosk"))).to.equal(true);
    expect(folderExists(historyFolder("kiosk"))).to.equal(true);
    expect(listedNames()).to.deep.equal(["default", "kiosk", "other"]);
  });

  it("answers 404 for an unlisted or invalid system, before any other refusal", async () => {
    createMockup("shop", "ghost");

    const statuses = [
      (await owner().delete(`${SYSTEMS}/ghost`)).status,
      (await owner().delete(`${SYSTEMS}/Not Valid`)).status,
    ];

    expect(statuses).to.deep.equal([404, 404]);
  });

  it("refuses a member with 403 and a caller with no session with 401, and removes nothing", async () => {
    await makeSystem(owner(), "kiosk");
    const member = authorizedClient((await registerUser()).accessToken);

    const statuses = [
      (await member.delete(`${SYSTEMS}/kiosk`)).status,
      (await createClient().delete(`${SYSTEMS}/kiosk`)).status,
    ];

    expect(statuses).to.deep.equal([403, 401]);
    expect(folderExists(systemFolder("kiosk"))).to.equal(true);
  });
});
