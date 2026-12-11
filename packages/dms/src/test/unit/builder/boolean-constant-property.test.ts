import { expect } from "chai";
import { Node, Project, type ObjectLiteralExpression } from "ts-morph";
import { getBooleanProperty } from "../../../implementations/dms-builder/engine/literals";

function options(source: string): ObjectLiteralExpression {
  const file = new Project({ useInMemoryFileSystem: true }).createSourceFile(
    "a.ts",
    source,
  );
  const obj = file.getVariableDeclarationOrThrow("options").getInitializer();
  if (!obj || !Node.isObjectLiteralExpression(obj)) {
    throw new Error("options is not an object literal");
  }
  return obj;
}

describe("getBooleanProperty", () => {
  it("reads a boolean option written as a const", () => {
    const obj = options(
      "const YES = true;\nconst NO = false;\nconst options = { a: YES, b: NO, c: true };",
    );
    expect(getBooleanProperty(obj, "a")).to.equal(true);
    expect(getBooleanProperty(obj, "b")).to.equal(false);
    expect(getBooleanProperty(obj, "c")).to.equal(true);
  });

  it("reads a non-boolean constant or other code as absent", () => {
    const obj = options(
      'const S = "x";\nconst options = { a: S, b: foo(), c: 1 };',
    );
    for (const key of ["a", "b", "c", "missing"]) {
      expect(getBooleanProperty(obj, key)).to.equal(undefined);
    }
  });
});
