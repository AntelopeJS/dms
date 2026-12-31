import { expect } from "chai";
import {
  compileSpec,
  type Json,
  type JsonObject,
  mockupNameSchema,
  parseSpec,
} from "../../../mockup";
import { validateMockupSpec } from "../../helpers/mockup-spec-schema";

const DEMO = mockupNameSchema.parse("demo");

/** A page with the states `states`, each opening a window over it. */
function pageOf(id: string, states: string[] = []): JsonObject {
  const page: JsonObject = { id, title: id, tree: [] };
  if (states.length > 0) {
    page.states = Object.fromEntries(
      states.map((name) => [
        name,
        { title: name, window: { type: "modal", title: name } },
      ]),
    );
  }
  return page;
}

function flowOf(
  id: string,
  steps: JsonObject[],
  branches?: JsonObject[],
): JsonObject {
  return {
    id,
    role: "Seller",
    chapter: "Returns",
    title: `Flow ${id}`,
    description: "Nora takes an item back.",
    steps,
    ...(branches && { branches }),
  };
}

const step = (page: string, state?: string): JsonObject => ({
  page,
  ...(state !== undefined && { state }),
  text: `Nora opens ${page}.`,
});

function compiled(spec: Json) {
  const read = parseSpec(JSON.stringify(spec));
  if (!read.ok) throw new Error(JSON.stringify(read.issues));
  return compileSpec(DEMO, read.spec);
}

function issuesOf(spec: Json): string[] {
  const read = parseSpec(JSON.stringify(spec));
  return read.ok ? [] : read.issues.map((issue) => issue.path);
}

describe("[unit] mockup flows", () => {
  it("keeps a step whose page or state is gone, marks what it lacks, puts its flow to review and warns at the step, and trusts a page the spec does not hold (fails when such a step is dropped, a flow stays clean, a whole page reads as gone for its state, or a settings page reads as gone)", () => {
    const state = compiled({
      version: 1,
      pages: [pageOf("returns", ["invoice"]), pageOf("refund")],
      flows: [
        flowOf(
          "clean",
          [
            step("returns", "invoice"),
            step("refund"),
            step("settings.user.profile"),
          ],
          [{ after: 1, when: "Invoice lost", steps: [step("returns")] }],
        ),
        flowOf(
          "broken",
          [step("returns", "scanned"), step("refund"), step("gone")],
          [{ after: 2, when: "Card refused", steps: [step("cashier")] }],
        ),
      ],
    });

    expect(state.issues).to.deep.equal([]);
    const [clean, broken] = state.flows ?? [];
    expect(clean).to.not.have.property("review");
    expect(clean?.steps).to.deep.equal([
      step("returns", "invoice"),
      step("refund"),
      step("settings.user.profile"),
    ]);
    expect(broken?.review).to.equal(true);
    expect(broken?.steps.map((entry) => entry.missing)).to.deep.equal([
      "state",
      undefined,
      "page",
    ]);
    expect(broken?.branches?.[0]?.steps[0]?.missing).to.equal("page");
    expect(
      state.warnings
        .filter((warning) => warning.path.startsWith("/flows"))
        .map((warning) => warning.path),
    ).to.deep.equal([
      "/flows/1/steps/0/state",
      "/flows/1/steps/2/page",
      "/flows/1/branches/0/steps/0/page",
    ]);
  });

  it("reads the pages as they are now: a state added to the page clears the review with the flow unchanged (fails when a step keeps a copy of the page)", () => {
    const flows = [flowOf("returns", [step("returns", "scanned")])];
    const before = compiled({
      version: 1,
      pages: [pageOf("returns")],
      flows,
    });
    const after = compiled({
      version: 1,
      pages: [pageOf("returns", ["scanned"])],
      flows,
    });

    expect(before.flows?.[0]?.review).to.equal(true);
    expect(after.flows?.[0]).to.not.have.property("review");
    expect(after.warnings.map((warning) => warning.path)).to.not.include(
      "/flows/0/steps/0/state",
    );
  });

  it("compiles a spec with no flows as before (fails when a mockup without flows gets an empty list)", () => {
    expect(
      compiled({ version: 1, pages: [pageOf("home")] }),
    ).to.not.have.property("flows");
  });

  it("refuses a flow id given twice and a branch leaving from a step the flow lacks, each at its pointer, as the published schema allows the keys", () => {
    const valid = flowOf(
      "returns",
      [step("returns"), step("refund")],
      [{ after: 2, when: "Card refused", steps: [step("refund")] }],
    );
    expect(
      issuesOf({
        version: 1,
        pages: [pageOf("returns")],
        flows: [
          valid,
          flowOf(
            "returns",
            [step("returns")],
            [{ after: 2, when: "Lost", steps: [step("returns")] }],
          ),
        ],
      }),
    ).to.deep.equal(["/flows/1/id", "/flows/1/branches/0/after"]);
    expect(
      validateMockupSpec({
        version: 1,
        pages: [pageOf("returns"), pageOf("refund")],
        flows: [{ ...valid, rules: ["No invoice, no return."] }],
      }),
    ).to.equal(true);
  });
});
