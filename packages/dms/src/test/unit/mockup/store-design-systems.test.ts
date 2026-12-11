import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect } from "chai";
import {
  type MockupEvent,
  mockupNameSchema,
  MockupStore,
} from "../../../mockup";

const NAME = mockupNameSchema.parse("desk");
const WAIT_MS = 3000;
const ISSUE_PATH = "/design";

const SPEC = JSON.stringify({
  version: 1,
  design: "brand",
  pages: [
    {
      id: "home",
      title: "Home",
      tree: [{ type: "KpiCard", options: { title: "People", staticValue: 1 } }],
    },
  ],
});

describe("[unit] mockup store: the design systems of the project", () => {
  let project: string;
  let store: MockupStore;

  beforeEach(async () => {
    project = await mkdtemp(join(tmpdir(), "dms-mockups-systems-"));
    const root = join(project, "mockups");
    await mkdir(join(root, NAME), { recursive: true });
    await writeFile(join(root, NAME, "spec.json"), SPEC);
    store = new MockupStore(root);
  });

  afterEach(async () => {
    store.close();
    await rm(project, { recursive: true, force: true });
  });

  it("clears the /design issue of an open viewer once the named system is made, without a save (fails a store that does not watch design-systems/)", async () => {
    const before = await store.state(NAME);
    expect(before?.issues.map((issue) => issue.path)).to.include(ISSUE_PATH);

    const events: MockupEvent[] = [];
    let cleared: () => void = () => undefined;
    const done = new Promise<void>((resolve) => (cleared = resolve));
    const unsubscribe = await store.subscribe(NAME, (event) => {
      events.push(event);
      if (
        event.event === "patch" &&
        (event.data.unset?.includes("issues") ||
          (event.data.set?.issues !== undefined &&
            !event.data.set.issues.some((issue) => issue.path === ISSUE_PATH)))
      ) {
        cleared();
      }
    });
    try {
      await mkdir(join(project, "design-systems", "brand"), {
        recursive: true,
      });
      await Promise.race([
        done,
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error("no patch cleared it")), WAIT_MS),
        ),
      ]);
      const after = await store.state(NAME);

      expect(after?.issues.map((issue) => issue.path)).to.not.include(
        ISSUE_PATH,
      );
    } finally {
      unsubscribe?.();
    }
  });
});
