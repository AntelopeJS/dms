import {
  compileDesign,
  dmsDefaultDesign,
  SKETCH_ALIASES,
} from "@antelopejs/dms-design";
import { expect } from "chai";
import { readMockupSkill } from "../../helpers/mockup-skill";

const START = "<!-- sketch-variables:start -->";
const END = "<!-- sketch-variables:end -->";

function blockOf(skill: string): string {
  const from = skill.indexOf(START);
  const to = skill.indexOf(END);
  expect(from, "the start marker").to.be.greaterThan(-1);
  expect(to, "the end marker").to.be.greaterThan(from);
  return skill.slice(from + START.length, to).trim();
}

function expectedBlock(): string {
  const dms = dmsDefaultDesign();
  const compiled = compileDesign(dms.sources, dms);
  const lines: { names: string[]; description: string }[] = [];
  for (const { name, description } of compiled.publicVariables) {
    const alias = [...SKETCH_ALIASES].find(([, target]) => target === name);
    const text = `${description ?? ""}${alias === undefined ? "" : ` Older sketches: \`${alias[0]}\`.`}`;
    const last = lines[lines.length - 1];
    if (last?.description === text) last.names.push(name);
    else lines.push({ names: [name], description: text });
  }
  return lines
    .map(
      ({ names, description }) =>
        `- ${names.map((name) => `\`${name}\``).join(", ")}: ${description}`,
    )
    .join("\n");
}

describe("[unit] the sketch variables block of the dms-mockup skill", () => {
  it("lists exactly the public variables of the pinned @antelopejs/dms-design", () => {
    expect(blockOf(readMockupSkill())).to.equal(expectedBlock());
  });
});
