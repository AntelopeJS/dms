import Ajv2020 from "ajv/dist/2020";
import { expect } from "chai";
import {
  compileSpec,
  mockupNameSchema,
  WIRING_REASONS,
  type JsonObject,
} from "../../../mockup";
import { MOCKUP_SPEC_SCHEMA } from "../../helpers/mockup-spec-schema";
import type { BlockDraft } from "../../helpers/live-page";
import { planEdited } from "../../helpers/mockup-apply";
import { parsed, refused } from "../../helpers/mockup-issues";

const NAME = mockupNameSchema.parse("kiosk");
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
  const [compiled] = compileSpec(NAME, parsed(specWith(page))).pages;
  return compiled;
}

const issuesOf = (page: JsonObject) => refused(specWith(page));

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
  });

  describe("building a mockup page back into its live page", () => {
    it("leaves the layout to code: it lists it as wiring, and tells whoever builds a custom layout to write one of the project from the sketch regions, never in interface-dms", () => {
      const plan = planEdited(BLOCKS, (page) => {
        page.layout = { type: "empty", options: { hideBrand: true } };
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
