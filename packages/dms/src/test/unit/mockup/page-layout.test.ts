import { NO_DEFINITIONS } from "../../../utils/named-compositions";
import Ajv2020 from "ajv/dist/2020";
import { expect } from "chai";
import {
  compileSpec,
  convertPage,
  mockupNameSchema,
  openOracle,
  parseSpec,
  planApply,
  WIRING_REASONS,
  type JsonObject,
  type MockupSpecPage,
} from "../../../mockup";
import { MOCKUP_SPEC_SCHEMA } from "../../helpers/mockup-spec-schema";
import {
  BOOK_RESOURCE,
  structureOf,
  type BlockDraft,
} from "../../helpers/live-page";

const NAME = mockupNameSchema.parse("kiosk");
const REF = "/kiosk";
const BLOCKS: BlockDraft[] = [
  { name: "revenue", type: "KpiCard", config: { title: "Revenue" } },
];

function specWith(page: JsonObject) {
  return {
    version: 1,
    pages: [{ id: "kiosk", title: "Kiosk", tree: [], ...page }],
  };
}

const validate = new Ajv2020({ validateFormats: false }).compile(
  MOCKUP_SPEC_SCHEMA,
);

function compiledPage(page: JsonObject) {
  const read = parseSpec(JSON.stringify(specWith(page)));
  if (!read.ok) throw new Error(JSON.stringify(read.issues));
  const [compiled] = compileSpec(NAME, read.spec).pages;
  return compiled;
}

function issuesOf(page: JsonObject) {
  const read = parseSpec(JSON.stringify(specWith(page)));
  return read.ok ? [] : read.issues;
}

function planWith(edit: (page: MockupSpecPage) => void) {
  const structure = structureOf(REF, BLOCKS);
  const oracle = openOracle(NAME, "kiosk");
  const resources = new Map([[BOOK_RESOURCE.ref, BOOK_RESOURCE]]);
  const reconverted = convertPage(structure, "kiosk", { oracle, resources });
  const page = structuredClone(reconverted.page);
  edit(page);
  return planApply(page, structure, reconverted.page, {
    pointer: "/pages/0",
    oracle,
    definitions: NO_DEFINITIONS,
  });
}

describe("[unit] mockup page layout", () => {
  describe("the spec", () => {
    it("takes each DMS layout by its name, in the zod model and in the JSON Schema alike", () => {
      for (const layout of ["default", "form-page", "settings", "empty"]) {
        expect(issuesOf({ layout }), layout).to.deep.equal([]);
        expect(validate(specWith({ layout })), layout).to.equal(true);
      }
    });

    it("takes each layout's own options", () => {
      const accepted: JsonObject[] = [
        {
          type: "default",
          options: { fullWidth: false, hideHeader: true, fillHeight: true },
        },
        { type: "form-page", options: { hideHeader: true, fillHeight: true } },
        { type: "settings", options: { hideHeader: true } },
        {
          type: "empty",
          options: { hideBrand: true, hideFooter: true, fillHeight: true },
        },
      ];
      for (const layout of accepted) {
        expect(issuesOf({ layout }), JSON.stringify(layout)).to.deep.equal([]);
        expect(validate(specWith({ layout })), JSON.stringify(layout)).to.equal(
          true,
        );
      }
    });

    it("refuses a layout the DMS has not, and an option its layout does not take, at the layout", () => {
      const refused: JsonObject[] = [
        { layout: "kiosk" },
        { layout: { type: "empty", options: { fullWidth: false } } },
        { layout: { type: "form-page", options: { fullWidth: true } } },
        { layout: { type: "default", options: { hideHeader: "yes" } } },
        { layout: { type: "empty", headerActions: [] } },
      ];
      for (const page of refused) {
        const issues = issuesOf(page);
        expect(issues, JSON.stringify(page)).to.not.deep.equal([]);
        for (const issue of issues) {
          expect(issue.path, JSON.stringify(page)).to.match(
            /^\/pages\/0\/layout/,
          );
        }
        expect(validate(specWith(page)), JSON.stringify(page)).to.equal(false);
      }
    });

    it("hands the compiled page its layout as a type and options, the name alone or not", () => {
      expect(compiledPage({ layout: "empty" }).layout).to.deep.equal({
        type: "empty",
      });
      const layout = { type: "empty", options: { hideFooter: true } };
      expect(compiledPage({ layout }).layout).to.deep.equal(layout);
    });

    it("hands a page without a layout none, as every spec written before", () => {
      expect(compiledPage({})).to.not.have.property("layout");
    });
  });

  describe("building a mockup page back into its live page", () => {
    it("leaves the layout to code: it lists it as wiring", () => {
      const plan = planWith((page) => {
        page.layout = { type: "empty", options: { hideBrand: true } };
      });
      expect(plan.wiring).to.deep.equal([
        { pointer: "/pages/0/layout", reason: "layout" },
      ]);
    });

    it("lists no layout for a page that names none", () => {
      expect(planWith(() => undefined).wiring).to.deep.equal([]);
    });

    it("lists a custom layout as wiring too, and tells whoever builds it to write a layout of the project from the sketch regions, never in interface-dms (fails when a custom layout is built like one of the DMS's four)", () => {
      const plan = planWith((page) => {
        page.layout = { type: "custom", id: "kiosk" };
      });

      expect(plan.wiring).to.deep.equal([
        { pointer: "/pages/0/layout", reason: "layout" },
      ]);
      expect(WIRING_REASONS.layout).to.contain("Vue layout component");
      expect(WIRING_REASONS.layout).to.contain("ComponentInfo");
      expect(WIRING_REASONS.layout).to.contain("never in interface-dms");
    });
  });
});
