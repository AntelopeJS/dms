import {
  compileDesign,
  dmsDefaultDesign,
  renderDesignMarkdown,
} from "@antelopejs/dms-design";
import { COMPOSITION_ATOMS } from "@antelopejs/interface-dms/base/composition";
import { expect } from "chai";
import { renderProjectDesignMarkdown } from "../../../mockup/design-context";
import { readDefinition } from "../../../utils/named-compositions";

const FOOTER =
  "Generated from the design system in `design/`: change the design system, not this file.";

function dmsDefault() {
  const dms = dmsDefaultDesign();
  return compileDesign(dms.sources, dms);
}

const BANNER = readDefinition({
  description: "The loyalty banner of the customer pages.",
  props: { title: { default: "Loyalty programme" } },
  tree: {
    component: "DmsCardPanel",
    children: [
      { component: "DmsSectionHeader", props: { title: "$props.title" } },
    ],
  },
});

describe("[unit] the DESIGN.md a project exports", () => {
  it("carries the design system, then the component registry with every atom and the project's named compositions, then its footer last (fails when the export leaves the registry out, as the design system's own DESIGN.md does)", () => {
    const compiled = dmsDefault();
    const markdown = renderProjectDesignMarkdown(
      compiled,
      new Map([["loyalty-banner", BANNER]]),
    );
    const lines = markdown.trimEnd().split("\n");

    expect(markdown).to.contain(
      renderDesignMarkdown(compiled).split(FOOTER)[0]?.trimEnd(),
    );
    expect(markdown).to.contain("## Component registry");
    for (const name of Object.keys(COMPOSITION_ATOMS)) {
      expect(
        lines.some((line) => line.startsWith(`| \`${name}\` |`)),
        name,
      ).to.equal(true);
    }
    expect(
      lines.find((line) => line.startsWith("| `loyalty-banner` |")),
    ).to.contain("The loyalty banner of the customer pages.");
    expect(lines.at(-1)).to.equal(FOOTER);
  });
});
