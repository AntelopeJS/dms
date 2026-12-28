import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect } from "chai";
import {
  keepDefinitions,
  listDefinitionVersions,
  restoreDefinition,
} from "../../../mockup";
import { readDefinition } from "../../../utils/named-compositions";

const NAME = "banner";

function definitionOf(title: string) {
  return {
    props: { title: { default: title } },
    tree: { component: "DmsCardPanel" },
  };
}

function keep(root: string, title: string) {
  return keepDefinitions(
    root,
    [NAME],
    new Map([[NAME, readDefinition(definitionOf(title))]]),
  );
}

describe("[unit] composition history", () => {
  let root = "";
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "dms-composition-history-"));
  });
  afterEach(() => rm(root, { recursive: true, force: true }));

  it("names the version a restore was made from (fails when a restored version reads as made from the one before it)", async () => {
    await keep(root, "one");
    await keep(root, "two");
    const restored = await restoreDefinition(root, NAME, 1);

    expect(restored).to.deep.include({ seq: 3, parent: 1 });
  });

  it("records each summary with the phrases a viewer words in its own language (fails when a version keeps only the English text)", async () => {
    await keep(root, "one");
    await keep(root, "two");
    await restoreDefinition(root, NAME, 1);

    const versions = await listDefinitionVersions(root, NAME);

    expect(
      versions.map(({ summary, phrases }) => ({ summary, phrases })),
    ).to.deep.equal([
      {
        summary: "Restored version 1",
        phrases: [{ kind: "restored", values: { number: 1 } }],
      },
      {
        summary: "Changed banner",
        phrases: [{ kind: "composition_changed", values: { name: NAME } }],
      },
      {
        summary: "Created banner",
        phrases: [{ kind: "composition_created", values: { name: NAME } }],
      },
    ]);
  });
});
