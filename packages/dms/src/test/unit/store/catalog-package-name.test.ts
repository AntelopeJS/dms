import { expect } from "chai";
import { readCatalogDocument } from "../../../store";

function entry(packageName: string) {
  return {
    id: "lang",
    package: packageName,
    icon: "i-ph-translate",
    category: "content",
  };
}

describe("[unit] store/catalog package names", () => {
  it("keeps an entry that names an npm package, scoped or not, and drops one that names anything else, so no entry adds arguments, a path or a source to the install (fails when a package with a space, a flag, a path, a URL or a git source is read)", () => {
    const refused = [
      "@antelopejs/dms-lang --registry=https://example.invalid",
      "@antelopejs/dms-lang\n--ignore-scripts=false",
      "--registry=https://example.invalid",
      "-g",
      "../../dms-lang",
      "./dms-lang",
      "https://example.invalid/dms-lang.tgz",
      "git+https://example.invalid/dms-lang.git",
      "file:../dms-lang",
      "@antelopejs/dms-lang@latest",
      "",
    ];

    const read = readCatalogDocument({
      version: 1,
      modules: [
        entry("@antelopejs/dms-lang"),
        entry("dms-lang"),
        ...refused.map(entry),
      ],
    });

    expect(read.map((module) => module.package)).to.deep.equal([
      "@antelopejs/dms-lang",
      "dms-lang",
    ]);
  });
});
