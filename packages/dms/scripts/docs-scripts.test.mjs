import assert from "node:assert/strict";
import { test } from "node:test";
import {
  captureExamples,
  checkPages,
  generateCatalog,
  skillFile,
  withSkillsTree,
} from "./helpers/docs-scripts-tree.mjs";

/**
 * The third entry is the `dmsVersion` entries the catalogue must hold, or
 * `undefined` for the version the package.json written to the scratch root has.
 * @type {readonly [string, (manifest: Record<string, unknown>) => void, [string, unknown][] | undefined][]}
 */
const manifests = [
  ["the shipped package.json", () => {}, undefined],
  [
    "a package.json without a version",
    (manifest) => {
      delete manifest.version;
    },
    [],
  ],
  [
    "a numeric version",
    (manifest) => {
      manifest.version = 5;
    },
    [["dmsVersion", 5]],
  ],
  [
    "a null version",
    (manifest) => {
      manifest.version = null;
    },
    [["dmsVersion", null]],
  ],
  [
    "an object version",
    (manifest) => {
      manifest.version = { major: 1 };
    },
    [["dmsVersion", { major: 1 }]],
  ],
];

for (const [name, edit, expected] of manifests) {
  await test(`docs-catalog: generates and checks with ${name}`, () => {
    const { generate, check, dmsVersion, shipped } = generateCatalog(edit);
    assert.equal(generate.status, 0);
    assert.deepEqual(dmsVersion, expected ?? shipped);
    assert.equal(check.status, 0);
  });
}

await test("docs-catalog: passes when every block type has one page with both directives", () => {
  const { generate, check } = checkPages(() => {});
  assert.equal(generate.status, 0);
  assert.equal(check.status, 0, check.stderr);
});

await test("docs-catalog: fails on a block type no page documents", () => {
  const { check } = checkPages((pages) => {
    pages.delete("docs/Banner.md");
  });
  assert.notEqual(check.status, 0);
  assert.match(check.stderr, /Banner: no page/);
});

await test("docs-catalog: fails on a block type two pages document", () => {
  const { check } = checkPages((pages) => {
    pages.set("docs/more/Banner.md", pages.get("docs/Banner.md") ?? "");
  });
  assert.notEqual(check.status, 0);
  assert.match(check.stderr, /Banner: 2 pages/);
  assert.match(check.stderr, /docs[\\/]Banner\.md/);
  assert.match(check.stderr, /docs[\\/]more[\\/]Banner\.md/);
});

await test("docs-catalog: a page with only one of the two directives does not document the type", () => {
  const { check } = checkPages((pages) => {
    pages.set("docs/Banner.md", '::block-playground{type="Banner"}\n');
  });
  assert.notEqual(check.status, 0);
  assert.match(check.stderr, /Banner: no page/);
});

await test("docs-catalog: a playground that names its block type with example= counts", () => {
  const { check } = checkPages((pages) => {
    pages.set(
      "docs/Spacer.md",
      '::block-playground{example="Spacer" height="120"}\n\n::block-options{type="Spacer"}\n',
    );
  });
  assert.equal(check.status, 0, check.stderr);
});

await test("docs-catalog: a directive inside a code fence documents nothing", () => {
  const { check } = checkPages((pages) => {
    pages.set(
      "docs/Banner.md",
      '```md\n::block-playground{type="Banner"}\n\n::block-options{type="Banner"}\n```\n',
    );
  });
  assert.notEqual(check.status, 0);
  assert.match(check.stderr, /Banner: no page/);
});

await test("docs-catalog: a playground and a table on different pages document nothing", () => {
  const { check } = checkPages((pages) => {
    pages.set("docs/Banner.md", '::block-playground{type="Banner"}\n');
    pages.set("docs/BannerOptions.md", '::block-options{type="Banner"}\n');
  });
  assert.notEqual(check.status, 0);
  assert.match(check.stderr, /Banner: no page/);
});

/**
 * What a page holds outside its skill-catalog regions.
 * @param {string} page
 * @returns {string}
 */
function outsideRegions(page) {
  return page.replace(
    /(<!-- skill-catalog:(\w+):start -->)[\s\S]*?(<!-- skill-catalog:\2:end -->)/g,
    "$1$3",
  );
}

await test("docs-skills: generate then check agree and the text outside the markers is untouched", () => {
  withSkillsTree(
    () => {},
    ({ page, run, read }) => {
      const before = read(page);
      const generate = run();
      assert.equal(generate.status, 0, generate.stderr);
      assert.equal(generate.stdout, "");
      const after = read(page);
      assert.notEqual(after, before);
      assert.equal(outsideRegions(after), outsideRegions(before));
      assert.match(
        after,
        /^\| `antelopejs:dms-pages` \| Does `dms-pages` work\./m,
      );
      assert.match(after, /^\| `dms-auth` \| Does `dms-auth` work\./m);
      const check = run(["--check"]);
      assert.equal(check.status, 0, check.stderr);
    },
  );
});

await test("docs-skills: check fails and says the page is stale after a row is edited", () => {
  withSkillsTree(
    () => {},
    ({ page, run, read, write }) => {
      assert.equal(run().status, 0);
      const generated = read(page);
      const edited = generated.replace("| `dms-auth` |", "| `dms-auth-old` |");
      assert.notEqual(edited, generated);
      write(page, edited);
      const check = run(["--check"]);
      assert.equal(check.status, 1);
      assert.match(
        check.stderr,
        /2\.skill-catalog\.md is stale: run `pnpm --dir packages\/dms docs:skills` and commit it/,
      );
      assert.equal(read(page), edited);
    },
  );
});

await test("docs-skills: a description without Use when fails and names its file", () => {
  withSkillsTree(
    (files) => {
      files.set(
        "skills/dms-auth/SKILL.md",
        skillFile("dms-auth", "Wires authentication."),
      );
    },
    ({ run }) => {
      const generate = run();
      assert.notEqual(generate.status, 0);
      assert.match(generate.stderr, /dms-auth[\\/]SKILL\.md/);
    },
  );
});

await test("docs-skills: a pipe and angle brackets in a description keep a row at four cells", () => {
  withSkillsTree(
    (files) => {
      files.set(
        "workflow-skills/dms-pages/SKILL.md",
        skillFile(
          "dms-pages",
          "Writes a | b into mockups/<name>/spec.json. Use when a | b names <name> or `<code>`.",
        ),
      );
    },
    ({ page, run, read }) => {
      assert.equal(run().status, 0);
      const row = read(page)
        .split("\n")
        .find((line) => line.startsWith("| `antelopejs:dms-pages` |"));
      assert.ok(row);
      assert.equal(row.split(/(?<!\\)\|/).length, 6);
      assert.match(
        row,
        /Writes a \\\| b into mockups\/&lt;name&gt;\/spec\.json/,
      );
      assert.match(row, /A \\\| b names &lt;name&gt; or `<code>`/);
    },
  );
});

await test("docs-skills: a lowercase dms or antelopejs word becomes a code span, so the docs check accepts the row", () => {
  withSkillsTree(
    (files) => {
      files.set(
        "skills/dms-auth/SKILL.md",
        skillFile(
          "dms-auth",
          "Wires the AntelopeJS DMS. Use when working in @antelopejs/dms or any dms-* module (see dms-project), not `dms` alone.",
        ),
      );
    },
    ({ page, run, read }) => {
      assert.equal(run().status, 0);
      const row = read(page)
        .split("\n")
        .find((line) => line.startsWith("| `dms-auth` |"));
      assert.ok(row);
      assert.match(
        row,
        /\| Wires the AntelopeJS DMS\. \| Working in `@antelopejs\/dms` or any `dms-\*` module \(see `dms-project`\), not `dms` alone\. \|/,
      );
    },
  );
});

const block = '{ "type": "Heading", "options": {}, "children": [] }';
const withWidth = (/** @type {string} */ width) =>
  `{ "type": "Heading", "options": {}, "children": [], "width": ${width} }`;

await test("docs-screenshots: asks for the width an example names", () => {
  const { status, widths, shots } = captureExamples(
    `{ "a": ${withWidth("800")} }`,
    "a",
  );
  assert.equal(status, 0);
  assert.deepEqual(shots, ["a.dark.png"]);
  assert.deepEqual(widths, [800]);
});

await test("docs-screenshots: renders dark only and refuses a light theme", () => {
  const dark = captureExamples(`{ "a": ${block} }`, "a");
  assert.equal(dark.status, 0);
  assert.deepEqual(dark.shots, ["a.dark.png"]);
  const light = captureExamples(`{ "a": ${block} }`, "a", ["--theme", "light"]);
  assert.notEqual(light.status, 0);
  assert.deepEqual(light.shots, []);
});

await test("docs-screenshots: a null width gets the width of an example without one", () => {
  const withoutWidth = captureExamples(`{ "a": ${block} }`, "a");
  const nullWidth = captureExamples(`{ "a": ${withWidth("null")} }`, "a");
  assert.equal(nullWidth.status, 0);
  assert.deepEqual(nullWidth.shots, ["a.dark.png"]);
  assert.equal(nullWidth.widths.length, 1);
  assert.deepEqual(nullWidth.widths, withoutWidth.widths);
});

await test("docs-screenshots: captures an example named __proto__", () => {
  const { status, shots } = captureExamples(
    `{ "__proto__": ${block} }`,
    "__proto__",
  );
  assert.equal(status, 0);
  assert.deepEqual(shots, ["__proto__.dark.png"]);
});

await test("docs-screenshots: captures the entries of a root array by index", () => {
  const { status, shots } = captureExamples(`[ ${block} ]`, "0");
  assert.equal(status, 0);
  assert.deepEqual(shots, ["0.dark.png"]);
});

await test("docs-screenshots: leaves a numeric type to the preview page", () => {
  const { status, shots } = captureExamples(
    '{ "a": { "type": 5, "options": {}, "children": [] } }',
    "a",
  );
  assert.equal(status, 0);
  assert.deepEqual(shots, ["a.dark.png"]);
});

await test("docs-screenshots: leaves an entry that is a string to the preview page", () => {
  const { status, shots } = captureExamples('{ "a": "heading" }', "a");
  assert.equal(status, 0);
  assert.deepEqual(shots, ["a.dark.png"]);
});

await test("docs-screenshots: refuses a width that is neither a number nor null", () => {
  for (const width of ['"800"', "true", "{}"]) {
    const { status, shots } = captureExamples(
      `{ "a": ${withWidth(width)} }`,
      "a",
    );
    assert.notEqual(status, 0, width);
    assert.deepEqual(shots, [], width);
  }
});

await test("docs-screenshots: refuses a null entry and still captures the others", () => {
  const { status, shots } = captureExamples(
    `{ "a": null, "b": ${block} }`,
    "a,b",
  );
  assert.notEqual(status, 0);
  assert.deepEqual(shots, ["b.dark.png"]);
});

await test("docs-screenshots: refuses an examples file that is not an object or array", () => {
  for (const examples of ["5", "null", '"text"']) {
    const { status, shots } = captureExamples(examples, "0");
    assert.notEqual(status, 0, examples);
    assert.deepEqual(shots, [], examples);
  }
});

const sixBlocks = `{ ${["a", "b", "c", "d", "e", "f"].map((id) => `"${id}": ${block}`).join(", ")} }`;
const sixIds = "a,b,c,d,e,f";

await test("docs-screenshots: captures every example with at most as many contexts open as the concurrency", () => {
  for (const concurrency of [1, 2, 4]) {
    const { status, shots, peak } = captureExamples(sixBlocks, sixIds, [
      "--concurrency",
      String(concurrency),
    ]);
    assert.equal(status, 0, `concurrency ${concurrency}`);
    assert.equal(shots.length, 6, `concurrency ${concurrency}`);
    assert.equal(peak, concurrency, `concurrency ${concurrency}`);
  }
});

await test("docs-screenshots: reads the concurrency from the environment and lets the option win", () => {
  const fromEnvironment = captureExamples(sixBlocks, sixIds, [], {
    DMS_SCREENSHOT_CONCURRENCY: "3",
  });
  assert.equal(fromEnvironment.peak, 3);
  const overridden = captureExamples(
    sixBlocks,
    sixIds,
    ["--concurrency", "2"],
    {
      DMS_SCREENSHOT_CONCURRENCY: "3",
    },
  );
  assert.equal(overridden.peak, 2);
});

await test("docs-screenshots: runs four captures at once by default", () => {
  const { status, peak } = captureExamples(sixBlocks, sixIds);
  assert.equal(status, 0);
  assert.equal(peak, 4);
});

await test("docs-screenshots: a failed example does not stop the pool", () => {
  const { status, shots } = captureExamples(
    `{ "a": null, "b": ${block}, "c": null, "d": ${block}, "e": ${block} }`,
    "a,b,c,d,e",
    ["--concurrency", "2"],
  );
  assert.notEqual(status, 0);
  assert.deepEqual(shots, ["b.dark.png", "d.dark.png", "e.dark.png"]);
});

await test("docs-screenshots: refuses a concurrency that is not a positive integer", () => {
  for (const concurrency of ["0", "-1", "1.5", "many", ""]) {
    const { status, stderr, shots } = captureExamples(sixBlocks, sixIds, [
      `--concurrency=${concurrency}`,
    ]);
    assert.notEqual(status, 0, concurrency);
    assert.match(stderr, /concurrency must be a positive integer/, concurrency);
    assert.deepEqual(shots, [], concurrency);
  }
});

await test("docs-screenshots: refuses a concurrency from the environment that is not a positive integer", () => {
  for (const concurrency of ["0", "-1", "1.5", "many", ""]) {
    const { status, stderr, shots } = captureExamples(sixBlocks, sixIds, [], {
      DMS_SCREENSHOT_CONCURRENCY: concurrency,
    });
    assert.notEqual(status, 0, concurrency);
    assert.match(stderr, /concurrency must be a positive integer/, concurrency);
    assert.deepEqual(shots, [], concurrency);
  }
});

await test("docs-screenshots: fixes every page to one clock before it loads, at any concurrency", () => {
  const instants = new Set();
  for (const concurrency of [1, 4]) {
    const { status, clocks } = captureExamples(sixBlocks, sixIds, [
      `--concurrency=${concurrency}`,
    ]);
    assert.equal(status, 0, `concurrency ${concurrency}`);
    assert.equal(clocks.length, 6, `concurrency ${concurrency}`);
    for (const clock of clocks) instants.add(clock);
  }
  assert.equal(instants.size, 1);
  assert.match([...instants].join(), /T08:30:00\.000Z$/);
});
