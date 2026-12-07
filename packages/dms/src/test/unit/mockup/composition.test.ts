import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Ajv2020 from "ajv/dist/2020";
import { expect } from "chai";
import { z } from "zod";
import {
  MAX_COMPOSITION_DEPTH,
  MAX_COMPOSITION_NODES,
} from "@antelopejs/interface-dms/base/composition";
import { ValidateBlockOptions } from "@antelopejs/interface-dms/base/block-types";
import {
  compileSpec,
  type Json,
  type JsonObject,
  jsonObjectSchema,
  mockupNameSchema,
  parseSpec,
  readVersions,
  recordVersion,
} from "../../../mockup";
import { docsExamplesSpecTexts } from "../../helpers/mockup";
import { MOCKUP_SPEC_SCHEMA } from "../../helpers/mockup-spec-schema";

const DEMO = mockupNameSchema.parse("demo");
const XSS = '<img src="x" onerror="window.__pwn = 1">';

function specOf(tree: Json[]): JsonObject {
  return { version: 1, pages: [{ id: "home", title: "Home", tree }] };
}

function issuesOf(spec: JsonObject) {
  const read = parseSpec(JSON.stringify(spec));
  if (!read.ok) throw new Error(JSON.stringify(read.issues));
  return compileSpec(DEMO, read.spec).issues;
}

function compositionOf(tree: Json): Json {
  return { type: "Composition", options: { tree } };
}

const pill = { component: "DmsStatusPill", props: { label: "Gold" } };

function cardOf(...children: Json[]): Json {
  return { component: "DmsCardPanel", props: { title: "Loyalty" }, children };
}

async function dmsVersion(): Promise<string> {
  const manifest = join(__dirname, "..", "..", "..", "..", "package.json");
  return z
    .object({ version: z.string() })
    .parse(JSON.parse(await readFile(manifest, "utf8"))).version;
}

describe("[unit] mockup composition node", () => {
  it("compiles a composition of atoms within their contracts with no issue, as written (fails when a valid tree is refused or rewritten)", () => {
    const tree = cardOf(pill, {
      component: "DmsHStack",
      props: { spacing: "12px", alignment: "center" },
      children: [
        "Members",
        { component: "DmsIconWell", props: { icon: "i-ph-crown" } },
      ],
    });
    const read = parseSpec(JSON.stringify(specOf([compositionOf(tree)])));
    if (!read.ok) throw new Error(JSON.stringify(read.issues));
    const compiled = compileSpec(DEMO, read.spec);
    expect(compiled.issues).to.deep.equal([]);
    expect(compiled.pages[0].tree[0].options?.tree).to.deep.equal(tree);
  });

  it("reports each of the seven attacks at the node that carries it (fails when an attack compiles, or its issue points elsewhere)", () => {
    const tree = cardOf(
      { component: "x-evil", props: { innerHTML: XSS } },
      { component: "DmsEyebrowLabel", props: { innerHTML: XSS } },
      { component: "DmsStatusPill", props: { onclick: "alert(1)" } },
      { component: "DmsCardPanel", props: { as: "script" } },
      {
        component: "DmsHStack",
        props: { spacing: "0;background:url(https://example.invalid)" },
      },
      { component: "DmsTableRoot" },
      { component: "DmsIconWell", slots: { footer: ["x"] } },
      pill,
    );
    const at = "/pages/0/tree/0/options/tree/children";
    expect(
      issuesOf(specOf([compositionOf(tree)])).map(({ path }) => path),
    ).to.deep.equal([
      `${at}/0/component`,
      `${at}/1/props/innerHTML`,
      `${at}/2/props/onclick`,
      `${at}/3/props/as`,
      `${at}/4/props/spacing`,
      `${at}/5/component`,
      `${at}/6/slots/footer`,
    ]);
  });

  it("names what the atom allows in its issue (fails when an issue only says the node is refused)", () => {
    const issues = issuesOf(
      specOf([compositionOf(cardOf({ component: "DmsTableRoot" }))]),
    );
    expect(issues[0].message).to.match(/"DmsTableRoot" is no composition atom/);
    expect(issues[0].message).to.include("DmsCardPanel");
  });

  it(`accepts ${MAX_COMPOSITION_NODES} atoms and refuses one more, at the tree (fails when the cap is off by one or missing)`, () => {
    const stackOf = (atoms: number) =>
      compositionOf({
        component: "DmsVStack",
        children: Array.from({ length: atoms - 1 }, () => pill),
      });
    expect(issuesOf(specOf([stackOf(MAX_COMPOSITION_NODES)]))).to.deep.equal(
      [],
    );
    expect(
      issuesOf(specOf([stackOf(MAX_COMPOSITION_NODES + 1)])).map(
        ({ path }) => path,
      ),
    ).to.deep.equal(["/pages/0/tree/0/options/tree"]);
  });

  it("is a node of a version 1 spec, which the shipped JSON Schema describes atom by atom (fails when the schema refuses a composition, or lets an attack through)", () => {
    const validate = new Ajv2020({ validateFormats: false }).compile(
      MOCKUP_SPEC_SCHEMA,
    );
    expect(validate(specOf([compositionOf(cardOf(pill, "text"))]))).to.equal(
      true,
    );
    expect(
      validate(
        specOf([
          compositionOf(
            cardOf({ component: "DmsCardPanel", props: { as: "script" } }),
          ),
        ]),
      ),
    ).to.equal(false);
    expect(
      validate(specOf([compositionOf(cardOf({ component: "DmsTableRoot" }))])),
    ).to.equal(false);
  });
});

describe("[unit] mockup specs written before compositions", () => {
  it("reads every shipped example spec and its history unchanged once a composition joins it (fails when a version 1 spec or an older version stops compiling)", async () => {
    const project = await mkdtemp(join(tmpdir(), "dms-composition-history-"));
    const mockups = join(project, "mockups");
    try {
      const specs = docsExamplesSpecTexts().map((text) =>
        jsonObjectSchema.parse(JSON.parse(text)),
      );
      const start = Date.parse("2026-01-01T10:00:00.000Z");
      const withComposition = specOf([compositionOf(cardOf(pill))]);
      const written = [...specs, withComposition];
      for (const [index, spec] of written.entries()) {
        await recordVersion(mockups, DEMO, spec, {
          by: "ai",
          at: new Date(start + index * 60 * 60 * 1000),
        });
      }
      const versions = await readVersions(mockups, DEMO);
      expect(versions.map(({ spec }) => spec)).to.deep.equal(written);
      for (const { spec } of versions) {
        const read = parseSpec(JSON.stringify(spec));
        expect(read.ok, JSON.stringify(read.ok ? [] : read.issues)).to.equal(
          true,
        );
        if (read.ok)
          expect(compileSpec(DEMO, read.spec).issues).to.deep.equal([]);
      }
    } finally {
      await rm(project, { recursive: true, force: true });
    }
  });
});

describe("[unit] a spec written for a newer DMS", () => {
  it("parses, and the issue at its unknown node type names this DMS's version (fails when a reader refuses the whole spec or names no version)", async () => {
    const node = { type: "NewerBlock", options: { tree: {} } };
    const read = parseSpec(JSON.stringify(specOf([node])));
    expect(read.ok).to.equal(true);
    if (!read.ok) return;
    const [issue] = compileSpec(DEMO, read.spec).issues;
    expect(issue.path).to.equal("/pages/0/tree/0/type");
    expect(issue.message).to.include(`in DMS ${await dmsVersion()}`);
    expect(issue.message).to.include("a newer DMS");
  });
});

/** What {@link ValidateBlockOptions} answers, without the zod issue behind each message. */
function refusalOf(type: string, options: Json) {
  const validation = ValidateBlockOptions(type, options);
  return validation.valid
    ? validation
    : {
        valid: false,
        issues: validation.issues.map(({ pointer, message }) => ({
          pointer,
          message,
        })),
      };
}

describe("[unit] how deep a composition nests", () => {
  it(`accepts atoms nested ${MAX_COMPOSITION_DEPTH} deep and refuses one level more, at the tree, however deep (fails when the depth is uncapped or a deep tree overflows the stack)`, () => {
    const nestedOf = (depth: number) => ({
      tree: Array.from({ length: depth - 1 }).reduce<Json>(
        (child) => ({ component: "DmsVStack", children: [child] }),
        pill,
      ),
    });
    expect(
      ValidateBlockOptions("Composition", nestedOf(MAX_COMPOSITION_DEPTH)),
    ).to.deep.equal({ valid: true });
    for (const depth of [MAX_COMPOSITION_DEPTH + 1, 5000]) {
      expect(refusalOf("Composition", nestedOf(depth))).to.deep.equal({
        valid: false,
        issues: [
          {
            pointer: "/tree",
            message: `a composition nests its atoms ${MAX_COMPOSITION_DEPTH} levels deep at most: flatten it, or draw the rest with a sketch`,
          },
        ],
      });
    }
  });

  it(`refuses a prop value nested more than ${MAX_COMPOSITION_DEPTH} levels deep at the prop, however deep (fails when a prop's depth is uncapped or overflows the stack)`, () => {
    const labelOf = (depth: number) => ({
      tree: {
        component: "DmsStatusPill",
        props: {
          label: Array.from({ length: depth }).reduce<Json>(
            (value) => [value],
            "Gold",
          ),
        },
      },
    });
    for (const depth of [MAX_COMPOSITION_DEPTH + 1, 3000]) {
      expect(refusalOf("Composition", labelOf(depth))).to.deep.equal({
        valid: false,
        issues: [
          {
            pointer: "/tree/props/label",
            message: `a prop value nests ${MAX_COMPOSITION_DEPTH} levels deep at most`,
          },
        ],
      });
    }
  });

  it(`refuses a nested atom's prop value nested more than ${MAX_COMPOSITION_DEPTH} levels deep at that prop (fails when the refusal aborts the text-or-atom choice and lands on the child)`, () => {
    for (const depth of [MAX_COMPOSITION_DEPTH + 1, 3000]) {
      const options = {
        tree: {
          component: "DmsVStack",
          children: [
            {
              component: "DmsStatusPill",
              props: {
                label: Array.from({ length: depth }).reduce<Json>(
                  (value) => [value],
                  "Gold",
                ),
              },
            },
          ],
        },
      };
      expect(refusalOf("Composition", options)).to.deep.equal({
        valid: false,
        issues: [
          {
            pointer: "/tree/children/0/props/label",
            message: `a prop value nests ${MAX_COMPOSITION_DEPTH} levels deep at most`,
          },
        ],
      });
    }
  });
});
