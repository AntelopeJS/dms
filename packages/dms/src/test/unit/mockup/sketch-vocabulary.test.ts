import { expect } from "chai";
import {
  type CompiledSpec,
  compileSpec,
  type JsonObject,
  mockupNameSchema,
  parseSpec,
  readExampleSpec,
  sketchFor,
} from "../../../mockup";

const DEMO = mockupNameSchema.parse("demo");
const AT = "/pages/0/tree/0/options";

function compileWith(spec: JsonObject): CompiledSpec {
  const read = parseSpec(JSON.stringify({ version: 1, ...spec }));
  if (!read.ok) throw new Error(JSON.stringify(read.issues));
  return compileSpec(DEMO, read.spec);
}

function compile(options: JsonObject): CompiledSpec {
  return compileWith({
    pages: [
      {
        id: "home",
        title: "Home",
        description: "The demo's home.",
        tree: [{ type: "sketch", options }],
      },
    ],
  });
}

function warnings(options: JsonObject): string[] {
  const compiled = compile(options);
  expect(compiled.issues).to.deep.equal([]);
  return compiled.warnings.map(({ path, message }) => `${path}: ${message}`);
}

describe("[unit] mockup sketch vocabulary", () => {
  it("accepts the public variables, color-mix over them and the variables the sketch declares itself (fails when var(--ui-primary) or a local variable is flagged)", () => {
    expect(
      warnings({
        html: '<p style="--gap:4px;padding:var(--gap)">x</p>',
        css: ".a{--tone:var(--ui-primary);color:var(--tone);background:color-mix(in srgb,var(--ui-primary) 10%,transparent);font:var(--text-sm)/1 var(--font-sans);border-radius:var(--dms-radius-card)}",
      }),
    ).to.deep.equal([]);
  });

  it("warns of a variable the frame does not receive, with the public one nearest by name, and draws the sketch anyway (fails when an unknown variable passes or refuses the sketch)", () => {
    const compiled = compile({
      html: "<p>x</p>",
      css: "p{color:var(--ui-primray)}",
    });
    expect(compiled.issues).to.deep.equal([]);
    expect(compiled.pages[0].tree[0].options).to.deep.include({
      css: "p{color:var(--ui-primray)}",
    });
    expect(compiled.warnings).to.deep.equal([
      {
        path: `${AT}/css`,
        message:
          "var(--ui-primray) is not a public variable, so the sketch's frame does not receive it: the nearest public name is --ui-primary",
        title: "var(--ui-primray) is not a public variable",
        hint: "Write a public variable",
      },
    ]);
  });

  it("warns of a palette step --ui-color-<role>-<step>, which is internal, with the public colour of the same value (fails when the steps are public or the hint goes by name)", () => {
    expect(
      warnings({
        html: "<p>x</p>",
        css: "p{color:var(--ui-color-primary-800)}",
      }),
    ).to.deep.equal([
      `${AT}/css: var(--ui-color-primary-800) is not a public variable, so the sketch's frame does not receive it: write var(--ui-primary), the public colour nearest to its value`,
    ]);
  });

  it("warns of a --sketch-* alias with the public variable it stands for (fails when aliases pass in silence)", () => {
    expect(
      warnings({ html: "<p>x</p>", css: "p{color:var(--sketch-accent)}" }),
    ).to.deep.equal([
      `${AT}/css: var(--sketch-accent) is an alias kept for older sketches: write var(--ui-primary)`,
    ]);
  });

  it("warns of a literal hex, rgb() or hsl() colour, in a fallback too, with the nearest public colour, and leaves an #id selector alone (fails when a literal passes, or a selector counts as a colour)", () => {
    expect(
      warnings({
        html: "<p>x</p>",
        css: "#abc{color:var(--ui-text,#136470)}.b{background:rgb(193 0 7)}.c{border-color:hsl(188deg 71% 26%)}",
      }),
    ).to.deep.equal([
      `${AT}/css: #136470 is a literal colour, so it follows neither dark mode nor the project's design system: write var(--ui-primary), the public colour nearest to it`,
      `${AT}/css: rgb(193 0 7) is a literal colour, so it follows neither dark mode nor the project's design system: write var(--ui-error), the public colour nearest to it`,
      `${AT}/css: hsl(188deg 71% 26%) is a literal colour, so it follows neither dark mode nor the project's design system: write var(--ui-primary), the public colour nearest to it`,
    ]);
  });

  it("reads the colours a sketch's markup writes, in a style attribute, a <style> element or an SVG fill, at the markup's pointer; a white names --ui-bg (fails when the markup goes unread)", () => {
    expect(
      warnings({
        html: '<style>.x{color:#c10007}</style><p style="background:#fff">x</p><svg viewBox="0 0 1 1"><rect fill="#136470" width="1" height="1"/></svg>',
      }),
    ).to.deep.equal([
      `${AT}/html: #c10007 is a literal colour, so it follows neither dark mode nor the project's design system: write var(--ui-error), the public colour nearest to it`,
      `${AT}/html: #fff is a literal colour, so it follows neither dark mode nor the project's design system: write var(--ui-bg), the public colour nearest to it`,
      `${AT}/html: #136470 is a literal colour, so it follows neither dark mode nor the project's design system: write var(--ui-primary), the public colour nearest to it`,
    ]);
  });

  it("reads each state and each sidebar widget at its own pointer, and leaves a refused sketch to its issue (fails when a state or a widget goes unread)", () => {
    const compiled = compileWith({
      pages: [
        {
          id: "home",
          title: "Home",
          description: "The demo's home.",
          tree: [
            {
              type: "sketch",
              options: {
                html: "<p>x</p>",
                states: { empty: '<p style="color:var(--nope)">none</p>' },
              },
            },
            {
              type: "sketch",
              options: { html: "<script></script>", css: "p{color:#167f8a}" },
            },
          ],
        },
      ],
      sidebar: {
        widgets: [{ id: "plan", html: "<p>x</p>", css: "p{color:#167f8a}" }],
      },
    });
    expect(compiled.warnings.map(({ path }) => path)).to.deep.equal([
      `${AT}/states/empty`,
      "/sidebar/widgets/0/css",
    ]);
    expect(compiled.issues.map(({ path }) => path)).to.deep.equal([
      "/pages/0/tree/1/options/html",
    ]);
  });
});

describe("[unit] mockup sketch vocabulary: named states and nested rules", () => {
  it("accepts in a state a variable the sketch's css declares, and warns once of what that css writes (fails when a state is read without the css, or the css is read again with each state)", () => {
    expect(
      warnings({
        html: "<p>x</p>",
        css: ":root{--gap:4px;color:#c10007}",
        states: {
          empty: '<p style="padding:var(--gap)">none</p>',
          error: '<p style="padding:var(--gapp)">failed</p>',
        },
      }).map((warning) => warning.split(" is ")[0]),
    ).to.deep.equal([`${AT}/css: #c10007`, `${AT}/states/error: var(--gapp)`]);
  });

  it("leaves an #id after a pseudo-class alone inside @media, and still reads the declarations around it (fails when a nested selector counts as a declaration)", () => {
    expect(
      warnings({
        html: "<p>x</p>",
        css: "@media (min-width:10px){a:hover #add{margin:0;color:#c10007}b:focus{--tone:#fff}}",
      }).map((warning) => warning.split(" is ")[0]),
    ).to.deep.equal([`${AT}/css: #c10007`, `${AT}/css: #fff`]);
  });
});

describe("[unit] mockup sketches the DMS writes and sample values", () => {
  it("finds only public variables in the example the DMS ships and in the sketch Edit as mockup writes (fails when either keeps a --sketch-* name)", async () => {
    const example = await readExampleSpec();
    if (example === undefined) throw new Error("the example spec is missing");
    const fallback = sketchFor(
      { name: "Banner", type: null, children: ["Title", "Body"] },
      "custom-component",
    ).options;
    if (fallback === undefined) throw new Error("the fallback has no options");
    expect(
      compileWith(example).warnings.filter(({ path }) =>
        /\/options\/(?:html|css)$/.test(path),
      ),
    ).to.deep.equal([]);
    expect(warnings(fallback)).to.deep.equal([]);
  });

  it("keeps a value the sketch marks data-fixture marked in the compiled mockup, with no issue nor warning (fails when the check strips the flag)", () => {
    const compiled = compile({
      html: '<p>Gold members <b data-fixture="">1,687</b></p>',
    });
    expect(compiled.issues).to.deep.equal([]);
    expect(compiled.warnings).to.deep.equal([]);
    expect(compiled.pages[0].tree[0].options).to.deep.include({
      html: '<p>Gold members <b data-fixture="">1,687</b></p>',
    });
  });
});
