import { expect } from "chai";
import {
  compiled,
  refused,
  spec,
  withModules,
} from "../../helpers/mockup-issues";

describe("[unit] mockup issue text: a module the catalog lacks", () => {
  it("names the module in the title and keeps the sentence that lists every module (fails when the title is the backend's sentence)", async () => {
    const [issue] = await withModules({
      version: 1,
      modules: ["dms-members"],
      pages: [],
    });

    expect(issue.title).to.equal('No module has the id "dms-members"');
    expect(issue.message).to.contain("the modules are");
  });
});

describe("[unit] mockup issue text: a value the spec leaves out", () => {
  const titleAt = (issues: ReturnType<typeof refused>, path: string) =>
    issues.find((issue) => issue.path === path)?.title;

  it("says a missing page title, version, sketch markup and generated fields are missing (fails when the zod code of an absent value is worded as a wrong value)", () => {
    expect(
      titleAt(
        refused({ version: 1, pages: [{ id: "a", tree: [] }] }),
        "/pages/0/title",
      ),
    ).to.equal('"title" is missing');
    expect(titleAt(refused({ pages: [] }), "/version")).to.equal(
      '"version" is missing',
    );
    expect(
      titleAt(
        compiled(spec([{ type: "sketch", options: { height: 120 } }])),
        "/pages/0/tree/0/options/html",
      ),
    ).to.equal('"html" is missing');
    expect(
      titleAt(
        refused(spec([], { people: { $generate: { count: 2 } } })),
        "/pages/0/fixtures/people/$generate/fields",
      ),
    ).to.equal('"fields" is missing');
  });

  it("still says a written title of the wrong kind and an unknown version are wrong, null among them (fails when every refused value is read as absent)", () => {
    for (const title of [5, null]) {
      expect(
        titleAt(
          refused({ version: 1, pages: [{ id: "a", title, tree: [] }] }),
          "/pages/0/title",
        ),
      ).to.equal('Wrong kind of value for "title"');
    }
    expect(titleAt(refused({ version: 2, pages: [] }), "/version")).to.equal(
      '"version" is not an allowed value',
    );
  });
});

describe("[unit] mockup issue text: a money bound with a fraction", () => {
  it("shows the hint whole, its example included (fails when the hint is longer than the Problems row and is cut)", () => {
    const [issue] = refused(
      spec([], {
        people: { $generate: { fields: { paid: { money: [1.5, 5] } } } },
      }),
    );

    expect(issue.title).to.equal("A money bound has a fraction");
    expect(issue.hint).to.match(/1000 for 10\.00$/);
  });
});
