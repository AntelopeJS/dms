import { expect } from "chai";
import { proposeMapping } from "../../../implementations/dms-builder/engine";
import { Column, Input, Reference, Relation } from "./analysis-catalog";

describe("the titles an analysis gives: a name split at its accents or cut at its last letter is no word a person reads", () => {
  it("titles an accented name with its letters, words split where its case says (L2)", () => {
    const events = Relation({
      relation: "erp.événements",
      key: ["id"],
      columns: [
        Column("id", "string"),
        Column("name", "string"),
        Column("prénom", "string"),
        Column("dateDeCréation", "date"),
        Column("straße_2", "string"),
      ],
    });
    const { title, fields } = proposeMapping(Input([events], [])).resources[0];
    expect(
      [title, ...fields.map(({ label }) => label)].map(({ value }) => value),
    ).to.deep.equal([
      "Événements",
      "Id",
      "Name",
      "Prénom",
      "Date de création",
      "Straße 2",
    ]);
  });

  it("ends a comment's first sentence where a person ends one (fails on a title cut at the dot of an abbreviation, a number or a name, or one that runs into a second sentence in lower case) (L2)", () => {
    const titles: [string, string][] = [
      ["Kind, e.g. retail or trade", "Kind, e.g. retail or trade"],
      ["Rate above 1.2 percent", "Rate above 1.2 percent"],
      ["Node.js version. Set by the build", "Node.js version"],
      ["net price. never negative", "net price"],
      ["State of the order... and more", "State of the order"],
      ["Short name\nof the shop", "Short name"],
      ["Region.", "Region"],
    ];
    const shops = Relation({
      relation: "erp.shops",
      key: ["id"],
      columns: [
        Column("id", "string"),
        Column("name", "string"),
        ...titles.map(([comment], index) =>
          Column(`c${index}`, "string", { comment }),
        ),
      ],
    });
    const { fields } = proposeMapping(Input([shops], [])).resources[0];
    expect(fields.map(({ label }) => label.value)).to.deep.equal([
      "Id",
      "Name",
      ...titles.map(([, title]) => title),
    ]);
  });

  it("labels a relation column with the singular a person writes, whatever the plural's ending (D3)", () => {
    const singulars: [string, string][] = [
      ["addresses", "Address"],
      ["boxes", "Box"],
      ["branches", "Branch"],
      ["dishes", "Dish"],
      ["order_statuses", "Order status"],
      ["movies", "Movie"],
      ["series", "Series"],
      ["news", "News"],
      ["categories", "Category"],
      ["caches", "Cache"],
      ["warehouses", "Warehouse"],
      ["prices", "Price"],
    ];
    const label = (name: string) => {
      const target = Relation({
        relation: `shop.${name}`,
        key: ["id"],
        columns: [Column("id", "string"), Column("name", "string")],
      });
      const link = Reference("shop.links", "target", `shop.${name}`, "id");
      const links = Relation({
        relation: "shop.links",
        key: ["id"],
        columns: [
          Column("id", "string"),
          Column("name", "string"),
          Column("target", "string"),
        ],
        references: [link],
      });
      const { resources } = proposeMapping(Input([target, links], []));
      const proposed = resources.find(
        ({ relation }) => relation === "shop.links",
      );
      return proposed?.fields.find(({ column }) => column === "target")?.label
        .value;
    };
    expect(singulars.map(([name]) => [name, label(name)])).to.deep.equal(
      singulars,
    );
  });
});

describe("the declaration an analysis proposes for a column that loses precision as a number", () => {
  it("warns on the number and not on the relation column declared as a string (fails when the warning of the first reading is copied)", () => {
    const lossy = "a bigint beyond 2^53 loses precision as a number";
    const bigint = (name: string) =>
      Column(name, "number", {
        native: "bigint",
        accepts: [{ declared: "number", lossy }, { declared: "string" }],
      });
    const targets = Relation({
      relation: "shop.targets",
      key: ["id"],
      columns: [bigint("id"), Column("name", "string")],
    });
    const links = Relation({
      relation: "shop.links",
      key: ["id"],
      columns: [
        Column("id", "string"),
        Column("name", "string"),
        bigint("target"),
        bigint("views"),
      ],
      references: [Reference("shop.links", "target", "shop.targets", "id")],
    });
    const fields = proposeMapping(Input([targets, links], [])).resources.find(
      ({ relation }) => relation === "shop.links",
    )?.fields;
    const declared = (name: string) =>
      fields?.find(({ column }) => column === name)?.declared;
    expect(declared("views")).to.include({ value: "number", lossy });
    expect(declared("target")).to.include({ value: "string" });
    expect(declared("target")?.lossy).to.equal(undefined);
  });
});
