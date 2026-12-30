import { tmpdir } from "node:os";
import { setTimeout as delay } from "node:timers/promises";
import { expect } from "chai";
import { findOutdatedModules, formatModuleList } from "../../../dev";
import { isRangeBehind, runNpm } from "../../../store";
import { itOnPosix } from "../../helpers/posix";
import { recordNpm, type RecordingNpm } from "../../helpers/recording-npm";

const LOOKUPS_AT_ONCE = 3;
const NPM_RUNS_AT_ONCE = 5;
const NPM_TIMEOUT_MS = 30_000;
const SLOW_NPM_MS = 1500;
const INSTALLED = Array.from({ length: 12 }, (_, index) => ({
  type: "package" as const,
  package: `@acme/installed-${index}`,
  version: "^1.0.0",
}));
const STORE_PACKAGES = Array.from(
  { length: 8 },
  (_, index) => `@acme/catalog-${index}`,
);
const [CURRENT, UNKNOWN] = INSTALLED;
const LATEST: Record<string, string> = {};
for (const name of STORE_PACKAGES) LATEST[name] = "3.0.0";
for (const source of INSTALLED) LATEST[source.package] = "2.0.0";
LATEST[CURRENT.package] = "1.4.0";
delete LATEST[UNKNOWN.package];

const viewStorePackage = (name: string) =>
  runNpm(["view", name, "version"], {
    cwd: tmpdir(),
    timeout: NPM_TIMEOUT_MS,
  });

describe("[unit] dev/module-update-notifications", () => {
  describe("isRangeBehind", () => {
    it("treats an identical spec and latest as up to date", () => {
      expect(isRangeBehind("1.2.3", "1.2.3")).to.equal(false);
    });

    it("treats a latest inside a caret range as up to date", () => {
      expect(isRangeBehind("1.9.4", "^1.2.0")).to.equal(false);
    });

    it("flags a latest outside a caret range", () => {
      expect(isRangeBehind("2.0.0", "^1.2.0")).to.equal(true);
    });

    it("flags a latest outside a tilde range", () => {
      expect(isRangeBehind("1.3.0", "~1.2.0")).to.equal(true);
    });

    it("flags a newer latest against an exact spec", () => {
      expect(isRangeBehind("1.2.4", "1.2.3")).to.equal(true);
    });

    it("ignores non-semver specs such as dist-tags", () => {
      expect(isRangeBehind("2.0.0", "beta")).to.equal(false);
    });

    it("offers no release older than the range (fails when any release outside the range counts as an update)", () => {
      expect(isRangeBehind("1.9.0", "^2.0.0-beta.1")).to.equal(false);
      expect(isRangeBehind("2.0.0", "^1.0.0 || ^3.0.0")).to.equal(false);
    });
  });

  describe("formatModuleList", () => {
    it("formats each module as package current → latest", () => {
      const formatted = formatModuleList([
        { package: "@antelopejs/database", current: "^1.2.0", latest: "2.0.0" },
        {
          package: "@antelopejs/dms-media",
          current: "0.4.1",
          latest: "1.0.0",
        },
      ]);
      expect(formatted).to.equal(
        "@antelopejs/database ^1.2.0 → 2.0.0, @antelopejs/dms-media 0.4.1 → 1.0.0",
      );
    });

    it("returns an empty string for an empty list", () => {
      expect(formatModuleList([])).to.equal("");
    });
  });

  describe("findOutdatedModules", () => {
    let npm: RecordingNpm;

    beforeEach(async () => {
      npm = await recordNpm();
      await npm.answer(LATEST);
    });

    afterEach(() => npm.restore());

    it("looks each module up once, a few at a time, and names those whose range leaves the latest version out (fails when the check starts all its lookups at once)", async () => {
      const outdated = await findOutdatedModules(
        INSTALLED,
        tmpdir(),
        new AbortController().signal,
      );

      expect(await npm.mostAtOnce()).to.be.within(2, LOOKUPS_AT_ONCE);
      expect(await npm.runs()).to.have.members(
        INSTALLED.map((source) => `view ${source.package} version --json`),
      );
      expect(outdated).to.have.deep.members(
        INSTALLED.slice(2).map((source) => ({
          package: source.package,
          current: "^1.0.0",
          latest: "2.0.0",
        })),
      );
    });

    it("shares one limit with the store's npm, and neither loses an answer (fails when the check and the Modules page each run their own number)", async () => {
      const [outdated, versions] = await Promise.all([
        findOutdatedModules(INSTALLED, tmpdir(), new AbortController().signal),
        Promise.all(STORE_PACKAGES.map(viewStorePackage)),
      ]);

      expect(await npm.mostAtOnce()).to.be.within(2, NPM_RUNS_AT_ONCE);
      expect(outdated).to.have.lengthOf(INSTALLED.length - 2);
      expect(versions).to.deep.equal(STORE_PACKAGES.map(() => "3.0.0"));
    });

    it("stops waiting for a turn at once when it is aborted (fails when a waiting lookup outlives the stop of the server)", async () => {
      await npm.answer(LATEST, SLOW_NPM_MS);
      const holding = STORE_PACKAGES.slice(0, NPM_RUNS_AT_ONCE);
      const held = Promise.all(holding.map(viewStorePackage));
      const controller = new AbortController();
      const check = findOutdatedModules(INSTALLED, tmpdir(), controller.signal);
      await delay(0);
      controller.abort();

      expect(await check).to.deep.equal([]);
      expect(await npm.ended()).to.equal(0);
      await held;
      expect(await npm.runs()).to.have.members(
        holding.map((name) => `view ${name} version`),
      );
    });

    itOnPosix(
      "leaves no npm behind when it is aborted while they run (fails when the signal does not reach npm)",
      async () => {
        await npm.answer(LATEST, SLOW_NPM_MS);
        const controller = new AbortController();
        const check = findOutdatedModules(
          INSTALLED,
          tmpdir(),
          controller.signal,
        );
        while ((await npm.runs()).length < LOOKUPS_AT_ONCE) await delay(20);
        controller.abort();

        expect(await check).to.deep.equal([]);
        await delay(SLOW_NPM_MS);
        expect(await npm.runs()).to.have.lengthOf(LOOKUPS_AT_ONCE);
        expect(await npm.ended()).to.equal(0);
      },
    );
  });
});

describe("[unit] dev/module-update-notifications under an npm configured to answer JSON", () => {
  let npm: RecordingNpm;

  before(async () => {
    npm = await recordNpm();
    await npm.answer(LATEST);
    process.env.npm_config_json = "true";
  });

  after(async () => {
    delete process.env.npm_config_json;
    await npm.restore();
  });

  it("names the outdated modules (fails when the quotes npm then prints around a version end the check)", async () => {
    const outdated = await findOutdatedModules(
      INSTALLED.slice(0, 3),
      tmpdir(),
      new AbortController().signal,
    );

    expect(outdated.map((module) => module.latest)).to.deep.equal(["2.0.0"]);
  });
});
