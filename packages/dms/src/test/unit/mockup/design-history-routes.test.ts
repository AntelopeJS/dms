import path from "node:path";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { z } from "zod";
import { getBuilderConfig, setBuilderConfig } from "../../../config";
import { MOCKUP_DESIGN_API } from "../../../mockup";
import {
  createDesignFixture,
  designPath,
  destroyDesignFixture,
  OP_TIMEOUT,
} from "../builder/helpers/design-harness";
import { createMockup } from "../builder/helpers/design-systems-harness";
import { ENGINE_DESIGN } from "../../helpers/design-engine";
import { serveMockupRoutes } from "../../helpers/mockup-routes";
import {
  filesUnder,
  fixtureRoot,
  folderExists,
  LOGO,
  removeFolder,
  writeUnder,
} from "../../helpers/design-versions";

const HISTORY = `${MOCKUP_DESIGN_API}/systems/default/history`;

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

const versionList = z.object({
  system: z.object({ name: z.string(), platform: z.boolean() }),
  versions: z.array(
    z.object({
      seq: z.number(),
      by: z.enum(["ai", "you", "disk"]),
      summary: z.string(),
      parent: z.number().optional(),
    }),
  ),
});

const versionAnswer = z.object({
  ok: z.literal(true),
  data: z.object({
    seq: z.number(),
    current: z.number(),
    summary: z.string(),
    preview: z.object({
      values: z.object({ light: z.record(z.string(), z.string()) }),
    }),
    document: z.object({ theme: z.record(z.string(), z.unknown()) }).optional(),
    logos: z.record(z.string(), z.string()),
  }),
});

const restoreAnswer = z.object({
  ok: z.literal(true),
  data: z.object({ seq: z.number() }),
});

const refusal = z.object({
  ok: z.literal(false),
  error: z.object({ code: z.string() }),
});

const readAnswer = z.object({
  data: z.object({
    system: z.object({
      name: z.string(),
      platform: z.boolean(),
      seq: z.number(),
    }),
  }),
});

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

async function versionsOf(owner: AxiosInstance) {
  return versionList.parse((await owner.get(HISTORY)).data);
}

describe("[unit] the recording of the writes of a design system", function () {
  const owner = serveDesign(this);

  const versions = () => versionsOf(owner());

  it("records a write as a version by you with the action as its summary, a second write as another, and the state the first one replaced before them (fails when the state before an edit is not kept)", async () => {
    await owner().patch(MOCKUP_DESIGN_API, radius(0.5));
    await owner().patch(MOCKUP_DESIGN_API, radius(1));

    const { system, versions: listed } = await versions();

    expect(system).to.deep.equal({ name: "default", platform: true });
    expect(
      listed.map(({ seq, by, summary }) => ({ seq, by, summary })),
    ).to.deep.equal([
      { seq: 3, by: "you", summary: "Radius 1rem" },
      { seq: 2, by: "you", summary: "Radius 0.5rem" },
      { seq: 1, by: "disk", summary: "First recorded state" },
    ]);
  });

  it("folds the writes of one group into one version (fails when the group of the body is dropped)", async () => {
    await owner().patch(MOCKUP_DESIGN_API, { ...radius(0.5), group: "tuner" });
    await owner().patch(MOCKUP_DESIGN_API, { ...radius(0.75), group: "tuner" });
    await owner().patch(MOCKUP_DESIGN_API, { ...radius(1), group: "other" });

    const { versions: listed } = await versions();

    expect(listed.map(({ summary }) => summary)).to.deep.equal([
      "Radius 1rem",
      "Radius 0.75rem",
      "First recorded state",
    ]);
  });

  it("refuses a group that is not an id, and writes nothing", async () => {
    const answer = await owner().patch(MOCKUP_DESIGN_API, {
      ...radius(0.5),
      group: "not an id",
    });

    expect(answer.status).to.equal(400);
    expect(folderExists(designPath("theme.json"))).to.equal(false);
  });

  it("lists the phrases a write sent beside its action, and the backend's own for the first recorded state (fails when the body's phrases are dropped before the history)", async () => {
    const phrases = [{ kind: "radius", values: { from: 8, to: 12 } }];
    await owner().patch(MOCKUP_DESIGN_API, { ...radius(0.5), phrases });
    await owner().patch(MOCKUP_DESIGN_API, radius(1));

    const listed = z
      .object({
        versions: z.array(
          z.object({
            phrases: z
              .array(z.object({ kind: z.string() }).passthrough())
              .optional(),
          }),
        ),
      })
      .parse((await owner().get(HISTORY)).data).versions;

    expect(listed.map(({ phrases: kept }) => kept)).to.deep.equal([
      undefined,
      phrases,
      [{ kind: "first_state" }],
    ]);
  });

  it("refuses phrases that are not kinds with values of text or numbers, and writes nothing (fails when the body's phrases go unchecked)", async () => {
    const malformed = [
      [{ kind: "Radius 8" }],
      [{ kind: "radius", values: { from: { deep: 1 } } }],
      [{ kind: "radius", values: { "bad key": 1 } }],
      [{ kind: "radius", values: { from: "x".repeat(201) } }],
      Array.from({ length: 21 }, () => ({ kind: "undo" })),
    ];
    for (const phrases of malformed) {
      const answer = await owner().patch(MOCKUP_DESIGN_API, {
        ...radius(0.5),
        phrases,
      });
      expect(answer.status).to.equal(400);
    }
    expect(folderExists(designPath("theme.json"))).to.equal(false);
  });

  it("records nothing for a stale write, nor for a write to a mockup none has (fails when a refused write is kept)", async () => {
    const stale = await owner().patch(MOCKUP_DESIGN_API, {
      ...radius(1),
      expectedVersion: "stale",
    });
    const ghost = await owner().patch(
      `${MOCKUP_DESIGN_API}?mockup=ghost`,
      radius(1),
    );

    expect(refusal.parse(stale.data).error.code).to.equal("stale");
    expect(refusal.parse(ghost.data).error.code).to.equal("not_found");
    expect(
      folderExists(path.join(fixtureRoot(), ".antelope", "design-history")),
    ).to.equal(false);
  });

  it("keeps a version of the system a write to a mockup reaches, by you (fails when a write that names a mockup is not kept)", async () => {
    await owner().patch(`${MOCKUP_DESIGN_API}?mockup=shop`, radius(0.75));

    const { versions: listed } = await versions();

    expect(listed[0]).to.include({ by: "you", summary: "Radius 0.75rem" });
  });

  it("lists a hand edit as a version by disk", async () => {
    await owner().patch(MOCKUP_DESIGN_API, radius(0.5));
    writeUnder(designPath(""), "vision.md", "by hand");

    const { versions: listed } = await versions();

    expect(listed[0]).to.include({
      by: "disk",
      summary: "Changed outside the editor",
    });
    expect(listed).to.have.length(3);
  });
});

describe("[unit] reading and restoring the versions of a design system", function () {
  const owner = serveDesign(this);
  const versions = () => versionsOf(owner());

  it("answers an old version as it compiled and with the logos it held, not as the system is now", async () => {
    writeUnder(designPath(""), "brand/logo.svg", LOGO);
    await owner().patch(MOCKUP_DESIGN_API, radius(0.5));
    await owner().patch(MOCKUP_DESIGN_API, radius(1));
    removeFolder(designPath("brand"));
    await owner().patch(MOCKUP_DESIGN_API, radius(2));

    const old = versionAnswer.parse(
      (await owner().get(`${HISTORY}/2`)).data,
    ).data;
    const now = versionAnswer.parse(
      (await owner().get(`${HISTORY}/5`)).data,
    ).data;

    expect(old.preview.values.light["--ui-radius"]).to.equal("0.5rem");
    expect(old.current).to.equal(5);
    expect(old.logos["brand/logo.svg"]).to.equal(
      `data:image/svg+xml;base64,${LOGO.toString("base64")}`,
    );
    expect(old.document).to.not.equal(undefined);
    expect(now.preview.values.light["--ui-radius"]).to.equal("2rem");
    expect(now.logos).to.deep.equal({});
  });

  it("restores an old version's files as a new version made from it", async () => {
    writeUnder(designPath(""), "brand/logo.svg", LOGO);
    await owner().patch(MOCKUP_DESIGN_API, radius(0.5));
    const old = filesUnder(designPath(""));
    removeFolder(designPath("brand"));
    await owner().patch(MOCKUP_DESIGN_API, radius(1));

    const restored = restoreAnswer.parse(
      (await owner().post(`${HISTORY}/2/restore`)).data,
    );

    expect(restored.data.seq).to.equal(5);
    expect(filesUnder(designPath(""))).to.deep.equal(old);
    const [newest] = (await versions()).versions;
    expect(newest).to.include({
      seq: 5,
      by: "you",
      summary: "Restored version 2",
      parent: 2,
    });
  });

  it("answers 404 for an unknown, an invalid or an unlisted system, and for a version it does not hold, each naming what it did not find (fails when a missing system says a version is missing)", async () => {
    await owner().patch(MOCKUP_DESIGN_API, radius(0.5));
    const ghost = `${MOCKUP_DESIGN_API}/systems/ghost/history`;
    const invalid = `${MOCKUP_DESIGN_API}/systems/Not%20Valid/history`;

    const statuses = await Promise.all(
      [
        owner().get(ghost),
        owner().get(`${ghost}/1`),
        owner().post(`${ghost}/1/restore`),
        owner().get(invalid),
        owner().get(`${HISTORY}/9`),
        owner().get(`${HISTORY}/zero`),
        owner().post(`${HISTORY}/9/restore`),
      ].map(async (request) => (await request).status),
    );

    expect(statuses).to.deep.equal([404, 404, 404, 404, 404, 404, 404]);
    const unknownSystem = await owner().get(ghost);
    const unknownVersion = await owner().get(`${HISTORY}/9`);
    expect(unknownSystem.data).to.deep.equal({
      message: "$dms.refusals.mockup.design_system_not_found",
    });
    expect(unknownVersion.data).to.deep.equal({
      message: "$dms.refusals.mockup.version_not_found",
    });
  });

  it("refuses to restore a version that no longer compiles, and keeps the files", async () => {
    writeUnder(designPath(""), "theme.json", "{ not json");
    await owner().get(HISTORY);
    writeUnder(designPath(""), "theme.json", '{ "brand": { "name": "Fine" } }');
    await owner().patch(MOCKUP_DESIGN_API, radius(1));
    const before = filesUnder(designPath(""));

    const answer = await owner().post(`${HISTORY}/1/restore`);

    expect(refusal.parse(answer.data).error.code).to.equal("invalid_config");
    expect(filesUnder(designPath(""))).to.deep.equal(before);
  });

  it("answers the system the read stands on, the platform's without a mockup and the mockup's with one, counting each write in its newest version (fails when a read that names a mockup leaves the system out)", async () => {
    const plain = readAnswer.parse((await owner().get(MOCKUP_DESIGN_API)).data);
    const named = readAnswer.parse(
      (await owner().get(`${MOCKUP_DESIGN_API}?mockup=shop`)).data,
    );
    await owner().patch(`${MOCKUP_DESIGN_API}?mockup=shop`, radius(0.5));
    const written = readAnswer.parse(
      (await owner().get(`${MOCKUP_DESIGN_API}?mockup=shop`)).data,
    );

    expect(plain.data.system).to.deep.equal({
      name: "default",
      platform: true,
      seq: 1,
    });
    expect(named.data.system).to.deep.equal(plain.data.system);
    expect(written.data.system).to.deep.equal({
      name: "default",
      platform: true,
      seq: 2,
    });
  });
});

describe("[unit] the design routes without the builder, or without a history to write", function () {
  const owner = serveDesign(this);

  it("refuses to restore a version where the builder is not enabled, and keeps the files (fails when a restore skips the check every other write makes)", async () => {
    await owner().patch(MOCKUP_DESIGN_API, radius(0.5));
    const before = filesUnder(designPath(""));
    const builder = getBuilderConfig();
    setBuilderConfig({ ...builder, enabled: false });
    try {
      const answer = await owner().post(`${HISTORY}/1/restore`);

      expect(answer.status).to.equal(500);
      expect(filesUnder(designPath(""))).to.deep.equal(before);
    } finally {
      setBuilderConfig(builder);
    }
  });

  it("answers the design, the systems and a new system while the history cannot be written, each with the newest version still read, 0 for none (fails when a history problem closes the Design mode, or fails a system that was created)", async () => {
    await owner().patch(MOCKUP_DESIGN_API, radius(0.5));
    const history = path.join(fixtureRoot(), ".antelope", "design-history");
    removeFolder(path.join(history, "default", "blobs"));
    writeUnder(path.join(history, "default"), "blobs", "");
    writeUnder(history, "kiosk", "");
    writeUnder(designPath(""), "theme.json", '{ "brand": { "name": "Hand" } }');

    const read = await owner().get(MOCKUP_DESIGN_API);
    const made = await owner().post(`${MOCKUP_DESIGN_API}/systems`, {
      name: "kiosk",
    });
    const listed = await owner().get(`${MOCKUP_DESIGN_API}/systems`);

    expect(readAnswer.parse(read.data).data.system.seq).to.equal(2);
    expect(made.data).to.deep.include({ ok: true });
    expect(listed.data).to.deep.equal({
      systems: [
        { name: "default", platform: true, seq: 2 },
        { name: "kiosk", platform: false, seq: 0 },
      ],
    });
  });
});
