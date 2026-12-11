import { join } from "node:path";
import { expect } from "chai";
import {
  compileSpecWithModules,
  type JsonObject,
  mockupNameSchema,
  parseSpec,
  WARNING_HINT_MAX,
  WARNING_TITLE_MAX,
  writeSpec,
} from "../../../mockup";
import {
  createDesignFixture,
  destroyDesignFixture,
} from "../builder/helpers/design-harness";
import { fixtureRoot, makeFolder } from "../../helpers/design-versions";
import { moduleContext } from "../../helpers/mockup-modules";

const DEMO = mockupNameSchema.parse("demo");

const specNaming = (design?: string): JsonObject => ({
  version: 1,
  ...(design !== undefined && { design }),
  pages: [{ id: "home", title: "Home", tree: [] }],
});

async function issuesOf(spec: JsonObject) {
  const read = parseSpec(JSON.stringify(spec));
  if (!read.ok) throw new Error(JSON.stringify(read.issues));
  const compiled = await compileSpecWithModules(
    DEMO,
    read.spec,
    undefined,
    async () => moduleContext(),
  );
  return compiled.issues;
}

describe("[unit] a mockup spec that names a design system", () => {
  beforeEach(() => {
    createDesignFixture();
  });

  afterEach(() => {
    destroyDesignFixture();
  });

  it("is one issue at /design when the project lists no system of that name (fails when the name is not checked)", async () => {
    const issues = await issuesOf(specNaming("gone"));

    expect(issues).to.have.length(1);
    expect(issues[0]).to.include({ path: "/design" });
    expect(issues[0]?.message).to.include('"gone"');
    expect(issues[0]?.title.length).to.be.at.most(WARNING_TITLE_MAX);
    expect(issues[0]?.hint.length).to.be.at.most(WARNING_HINT_MAX);
  });

  it("is no issue for default, a listed system, or no design (fails when a listed name is refused)", async () => {
    makeFolder(join(fixtureRoot(), "design-systems", "kiosk"));

    expect(await issuesOf(specNaming("default"))).to.deep.equal([]);
    expect(await issuesOf(specNaming("kiosk"))).to.deep.equal([]);
    expect(await issuesOf(specNaming())).to.deep.equal([]);
  });

  it("refuses a spec write that names an unlisted system until it names a listed one", async () => {
    const mockups = join(fixtureRoot(), "mockups");
    makeFolder(join(mockups, "demo"));

    const refused = await writeSpec(mockups, DEMO, specNaming("gone"), {
      by: "you",
      sealed: true,
    });
    const written = await writeSpec(mockups, DEMO, specNaming("default"), {
      by: "you",
      sealed: true,
    });

    expect(refused.ok).to.equal(false);
    expect(!refused.ok && refused.errors.map(({ path }) => path)).to.deep.equal(
      ["/design"],
    );
    expect(written.ok).to.equal(true);
  });
});
