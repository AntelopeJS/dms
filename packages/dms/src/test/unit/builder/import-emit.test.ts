import { expect } from "chai";
import { IndentationText, Project, type SourceFile } from "ts-morph";
import { applyImportRef } from "../../../implementations/dms-builder/engine";

const MODULE = "@antelopejs/interface-dms/base";

function fileWith(text: string): SourceFile {
  const project = new Project({
    useInMemoryFileSystem: true,
    manipulationSettings: { indentationText: IndentationText.TwoSpaces },
  });
  return project.createSourceFile("page.ts", text);
}

function add(file: SourceFile, ...names: string[]): string {
  for (const name of names) {
    applyImportRef(file, { name, module: MODULE });
  }
  return file.getFullText();
}

describe("extending an import leaves no declaration the builder mangled in the author's own file, which would be a diff they did not ask for or a file that no longer parses", () => {
  it("keeps a declaration on one line while it fits", () => {
    const file = fileWith('import { Grid } from "./grid";\n');
    expect(add(file, "chartCardData", "ChartCardData")).to.contain(
      'import { ChartCardData, chartCardData } from "@antelopejs/interface-dms/base";',
    );
  });

  it("lays a grown declaration out again instead of splicing into it", () => {
    const file = fileWith(
      `import {\n  ChartArea,\n  ChartCard,\n  PeriodSelector,\n} from "${MODULE}";\n`,
    );
    const text = add(file, "chartCardData");

    expect(text).to.contain("chartCardData");
    expect(text).to.contain(`\n} from "${MODULE}";`);
    for (const line of text.split("\n")) {
      expect(
        line.length,
        `"${line}" stays inside the line budget`,
      ).to.be.at.most(80);
    }
  });

  it("places a name past the first among several", () => {
    const file = fileWith(
      `import { ChartArea, ChartCard } from "${MODULE}";\n`,
    );
    const text = add(file, "chartCardData", "ChartCardData");

    expect(text).to.contain("ChartCardData");
    expect(text).to.contain("chartCardData");
    expect(text.indexOf("ChartCardData")).to.be.lessThan(
      text.indexOf("chartCardData"),
    );
  });
});

describe("adding a name to an import whose list holds comments keeps each comment beside its name (fails on a writer that throws at a line comment, or that writes the list again without them)", () => {
  for (const { title, before, name, after } of [
    {
      title: "after the last name, commented on its line",
      before: "{\n  Banner, // the notice\n}",
      name: "Grid",
      after: "{\n  Banner, // the notice\n  Grid,\n}",
    },
    {
      title: "after a last name that has no comma",
      before: "{\n  Banner // the notice\n}",
      name: "Grid",
      after: "{\n  Banner, // the notice\n  Grid\n}",
    },
    {
      title: "before a name commented on its line",
      before: "{\n  Banner, // the notice\n}",
      name: "Alert",
      after: "{\n  Alert,\n  Banner, // the notice\n}",
    },
    {
      title: "between two commented names",
      before: "{\n  // on top\n  Banner,\n  // below\n  VStack,\n}",
      name: "Grid",
      after: "{\n  // on top\n  Banner,\n  Grid,\n  // below\n  VStack,\n}",
    },
    {
      title: "beside a block comment on one line",
      before: "{ /* the notice at the top */ Banner }",
      name: "Grid",
      after: "{ /* the notice at the top */ Banner, Grid }",
    },
    {
      title: "beside a default import",
      before: "base, {\n  Banner, // the notice\n}",
      name: "Grid",
      after: "base, {\n  Banner, // the notice\n  Grid,\n}",
    },
  ]) {
    it(`adds ${name} ${title}`, () => {
      const file = fileWith(`import ${before} from "${MODULE}";\n`);
      expect(add(file, name)).to.equal(`import ${after} from "${MODULE}";\n`);
    });
  }
});
