import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect } from "chai";
import {
  type JsonObject,
  mockupNameSchema,
  MockupStore,
} from "../../../mockup";

const NAME = mockupNameSchema.parse("desk");
const WAIT_MS = 5000;
const ISSUE_PATH = "/design";

function banner(title: string): string {
  return JSON.stringify({
    description: "The loyalty programme",
    props: { title: { default: title, description: "Its heading" } },
    tree: {
      component: "DmsCardPanel",
      children: [
        { component: "DmsSectionHeader", props: { title: "$props.title" } },
      ],
    },
  });
}

const BANNER_SPEC = {
  version: 1,
  pages: [
    {
      id: "home",
      title: "Home",
      tree: [{ type: "Composition", options: { uses: "loyalty-banner" } }],
    },
  ],
};

const BRAND_SPEC = {
  version: 1,
  design: "brand",
  pages: [{ id: "home", title: "Home", tree: [] }],
};

describe("[unit] mockup store: the project files a spec is compiled against", () => {
  let project: string;
  let store: MockupStore;
  const components = () => join(project, "design", "components");
  const systems = () => join(project, "design-systems");

  async function writeSpec(spec: JsonObject): Promise<void> {
    await mkdir(join(project, "mockups", NAME), { recursive: true });
    await writeFile(
      join(project, "mockups", NAME, "spec.json"),
      JSON.stringify(spec),
    );
  }

  async function writeBanner(title: string): Promise<void> {
    await mkdir(components(), { recursive: true });
    await writeFile(join(components(), "loyalty-banner.json"), banner(title));
  }

  async function follow(): Promise<(text: string) => Promise<string>> {
    let received = "";
    let check: () => void = () => undefined;
    await store.subscribe(NAME, (event) => {
      received += JSON.stringify(event.data);
      check();
    });
    return (text) =>
      new Promise((resolve, reject) => {
        const timer = setTimeout(
          () => reject(new Error(`no event held ${text}`)),
          WAIT_MS,
        );
        check = () => {
          if (!received.includes(text)) return;
          clearTimeout(timer);
          check = () => undefined;
          resolve(received);
          received = "";
        };
        check();
      });
  }

  async function issuePaths(): Promise<string[]> {
    return ((await store.state(NAME))?.issues ?? []).map(({ path }) => path);
  }

  beforeEach(async () => {
    project = await mkdtemp(join(tmpdir(), "dms-mockups-project-"));
    store = new MockupStore(join(project, "mockups"));
  });

  afterEach(async () => {
    store.close();
    await rm(project, { recursive: true, force: true, maxRetries: 10 });
  });

  it("reads a named composition again once it changed, with no viewer open (fails when the entry is kept on the spec's text alone)", async () => {
    await writeBanner("Before");
    await writeSpec(BANNER_SPEC);
    expect(JSON.stringify(await store.state(NAME))).to.include("Before");

    await writeBanner("After");

    expect(JSON.stringify(await store.state(NAME))).to.include("After");
  });

  it("clears the /design issue once the named system is made, with no viewer open (fails when the entry is kept on the spec's text alone)", async () => {
    await writeSpec(BRAND_SPEC);
    expect(await issuePaths()).to.include(ISSUE_PATH);

    await mkdir(join(systems(), "brand"), { recursive: true });

    expect(await issuePaths()).to.not.include(ISSUE_PATH);
  });

  it("follows design/components/ deleted and made again, as a git checkout does (fails when the watch stays on the deleted directory)", async () => {
    await writeBanner("Before");
    await writeSpec(BANNER_SPEC);
    const received = await follow();
    await writeBanner("Between");
    await received("Between");

    await rm(components(), { recursive: true });
    await received('"issues":[{');
    await writeBanner("After");

    expect(await received("After")).to.include("After");
  });

  it("follows design-systems/ deleted and made again (fails when the watch stays on the deleted directory)", async () => {
    await mkdir(join(systems(), "brand"), { recursive: true });
    await writeSpec(BRAND_SPEC);
    const received = await follow();
    await received('"issues":[]');

    await rm(systems(), { recursive: true });
    await received(`"path":"${ISSUE_PATH}"`);
    await mkdir(join(systems(), "brand"), { recursive: true });

    expect(await received('"issues":[]')).to.include('"issues":[]');
  });

  it("follows mockups/ deleted and made again (fails when the watch stays on the deleted directory)", async () => {
    await writeSpec({ ...BRAND_SPEC, title: "Before" });
    const received = await follow();

    await rm(join(project, "mockups"), { recursive: true });
    await received('"specMissing":true');
    await writeSpec({ ...BRAND_SPEC, title: "After" });

    expect(await received("After")).to.include("After");
  });
});
