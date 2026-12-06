import Ajv2020 from "ajv/dist/2020";
import { expect } from "chai";
import {
  compileSpec,
  mockupNameSchema,
  parseSpec,
  type JsonObject,
} from "../../../mockup";
import { MOCKUP_SPEC_SCHEMA } from "../../helpers/mockup-spec-schema";
import { agentText } from "../../helpers/mockup";

const NAME = mockupNameSchema.parse("books");

function specWith(page: JsonObject) {
  return {
    version: 1,
    pages: [{ id: "books", title: "Books", tree: [], ...page }],
  };
}

const validate = new Ajv2020({ validateFormats: false }).compile(
  MOCKUP_SPEC_SCHEMA,
);

function parsed(page: JsonObject) {
  return parseSpec(JSON.stringify(specWith(page)));
}

describe("[unit] mockup header button targets and confirmations", () => {
  it("accepts a header button's page target and its confirmation, in the zod model and in the JSON Schema alike", () => {
    const page: JsonObject = {
      headerActions: [
        {
          label: "Close the day",
          target: { type: "page", url: "page:books" },
          confirm: {
            title: "Close {day}?",
            description: "No sale can be added to it afterwards.",
            params: { day: "Monday", count: 3 },
            icon: "i-ph-lock",
            color: "warning",
            confirmLabel: "Close the day",
            cancelLabel: "Keep it open",
            impact: [{ icon: "i-ph-receipt", label: "Sales", count: 12 }],
            blocked: false,
            confirmText: "{day}",
            confirmTextCaseInsensitive: true,
          },
        },
        { label: "Help", confirm: { title: "Nothing to do here" } },
      ],
    };
    expect(parsed(page).ok).to.equal(true);
    expect(validate(specWith(page))).to.equal(true);
  });

  it("opens the page a header button's target names in the viewer, and lists it among the page's links", () => {
    const read = parseSpec(
      JSON.stringify({
        version: 1,
        pages: [
          {
            id: "books",
            title: "Books",
            tree: [],
            headerActions: [
              {
                label: "New book",
                target: { type: "page", url: "page:book-new" },
                confirm: { title: "Start a book?" },
              },
              { label: "Export" },
            ],
          },
          { id: "book-new", title: "New book", tree: [] },
        ],
      }),
    );
    if (!read.ok) throw new Error("the spec did not parse");
    const state = compileSpec(NAME, read.spec);
    expect(state.issues).to.deep.equal([]);
    const [books] = state.pages;
    expect(books?.headerActions).to.deep.equal([
      {
        label: "New book",
        target: { type: "page", url: "/mockup?name=books&page=book-new" },
        confirm: { title: "Start a book?" },
      },
      { label: "Export" },
    ]);
    expect(books?.links).to.deep.equal(["book-new"]);
  });

  it("reports a header button's target naming no page at its url", () => {
    const read = parsed({
      headerActions: [
        { label: "Go", target: { type: "page", url: "page:nowhere" } },
      ],
    });
    if (!read.ok) throw new Error("the spec did not parse");
    const state = compileSpec(NAME, read.spec);
    expect(agentText(state.issues)).to.deep.equal([
      {
        path: "/pages/0/headerActions/0/target/url",
        message: 'no page has the id "nowhere": the pages are books',
      },
    ]);
  });

  it("refuses a target that is not a page of the mockup, and a dialog that is not a fixed one, in the zod model and in the JSON Schema alike", () => {
    const refused: JsonObject[] = [
      {
        headerActions: [{ label: "Go", target: { type: "page", url: "/" } }],
      },
      {
        headerActions: [
          { label: "Go", target: { type: "api", url: "page:books" } },
        ],
      },
      { headerActions: [{ label: "Go", target: "page:books" }] },
      { headerActions: [{ label: "Go", confirm: { from: "/api/x" } }] },
      { headerActions: [{ label: "Go", confirm: { description: "Sure?" } }] },
      {
        headerActions: [
          { label: "Go", confirm: { title: "Sure?", color: "purple" } },
        ],
      },
    ];
    for (const page of refused) {
      expect(parsed(page).ok, JSON.stringify(page)).to.equal(false);
      expect(validate(specWith(page)), JSON.stringify(page)).to.equal(false);
    }
  });
});
