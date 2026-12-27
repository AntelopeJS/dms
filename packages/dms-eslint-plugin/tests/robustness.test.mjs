import dms from "../src/index.mjs";
import {
  HALO_CLASS,
  SHADOW_CHOICES,
  SPACING,
  fails,
  hardColour,
  passes,
  typescript,
  use,
  vue,
} from "./helpers.mjs";

vue.run(
  "a style block's text comes from the file",
  dms.rules["no-off-scale-spacing"],
  {
    valid: [],
    invalid: [
      {
        name: "a v-bind() in a style block is read around, not crashed on; a reader that takes the parser's text children throws on the expression child",
        filename: "Card.vue",
        code: "<template><div /></template>\n<style>\n.a { color: v-bind(tone); padding: 13px; }\n</style>\n",
        errors: [
          {
            message: use(
              "calc(var(--spacing) * 3.25) (13 px)",
              "padding: 13px",
              SPACING,
            ),
            line: 3,
            column: 36,
          },
        ],
      },
      {
        name: "a style block of a CRLF file reports at the raw position; a reader that adds offsets of the parser's LF text to raw ranges drifts one column per line",
        filename: "Card.vue",
        code: "<template><div /></template>\r\n<style>\r\n.a {\r\n  color: red;\r\n  padding: 13px;\r\n}\r\n</style>\r\n",
        errors: [
          {
            message: use(
              "calc(var(--spacing) * 3.25) (13 px)",
              "padding: 13px",
              SPACING,
            ),
            line: 5,
            column: 12,
          },
        ],
      },
    ],
  },
);

vue.run("a zero is on every scale", dms.rules["no-off-scale-spacing"], {
  valid: [
    passes(
      "a zero margin, gap and padding declaration passes; a check that offers 0 for 0px reports them",
      '<p style="margin: 0px; gap: 0rem; padding: 0 0" />',
    ),
  ],
  invalid: [],
});

vue.run("a zero radius passes", dms.rules["no-off-scale-radius"], {
  valid: [
    passes(
      "a zero radius passes; a check that measures 0px reports it",
      '<p style="border-radius: 0px" />',
    ),
  ],
  invalid: [],
});

vue.run(
  "a zero line height and letter spacing pass",
  dms.rules["no-off-scale-typography"],
  {
    valid: [
      passes(
        "a zero line height and letter spacing pass; a check that rounds them to leading-none or finds no em step reports them",
        '<p style="line-height: 0; letter-spacing: 0" class="leading-[0] tracking-[0] tracking-[0px]" />',
      ),
    ],
    invalid: [],
  },
);

vue.run("relative text sizes pass", dms.rules["no-off-scale-text"], {
  valid: [
    passes(
      "smaller, larger and a zero size pass; a check that only knows em and % reports them as off the scale",
      '<p style="font-size: smaller" /><small style="font-size: larger" /><i style="font-size: 0" />',
    ),
  ],
  invalid: [],
});

vue.run("a component's colour prop is no CSS", dms.rules["no-hard-colour"], {
  valid: [
    passes(
      "a colour keyword in a component's color prop passes; a check that reads every color attribute as CSS reports it",
      '<UButton color="white" /><u-badge color="black" />',
    ),
  ],
  invalid: [
    fails(
      "a colour keyword on a native element and a literal colour on a component fail; a check that skips components misses the literal",
      '<svg><path fill="red" /></svg><UButton color="#fff" />',
      [hardColour("red"), hardColour("#fff")],
    ),
  ],
});

typescript.run(
  "a variable in prose is no variable",
  dms.rules["no-unknown-variable"],
  {
    valid: [
      {
        name: "a parenthesised flag in a script string passes; a shorthand pattern that matches any (--x) reports it",
        filename: "cli.ts",
        code: 'export const hint = "pass (--force) to override";',
      },
    ],
    invalid: [
      {
        name: "a class shorthand still fails; a pattern that drops the shorthand misses it",
        filename: "theme.ts",
        code: 'export const base = "bg-(--brand)";',
        errors: [
          {
            message:
              "'--brand' is no variable of the design: use a token such as --ui-primary, or add it to design/.",
          },
        ],
      },
    ],
  },
);

vue.run("a reference to an SVG id is no colour", dms.rules["no-hard-colour"], {
  valid: [
    passes(
      "an id written like a hex colour passes in a style, a class and an attribute; a check that takes the # of url(#fade) for a colour reports it",
      `<rect style="fill: url(#fade); mask: url('#abc')" class="fill-[url(#fade)]" fill="url(#abc)" />`,
    ),
  ],
  invalid: [
    fails(
      "the fallback colour after a reference fails; a check that skips a value with url() misses it",
      '<rect style="fill: url(#fade) #ff0000" />',
      [hardColour("#ff0000")],
    ),
  ],
});

const LAYERS = "0 0 0 0 transparent, 0 4px 12px var(--ui-border)";
const HALO_LAYERS = "0 0 0 1px var(--ui-border), 0 4px 12px var(--ui-bg)";
const asClass = (/** @type {string} */ shadow) =>
  `shadow-[${shadow.replaceAll(", ", ",").replaceAll(" ", "_")}]`;
const rawClass = (/** @type {string} */ shadow) =>
  `'${asClass(shadow)}' draws a raw shadow: ${SHADOW_CHOICES}`;

vue.run("a shadow is judged layer by layer", dms.rules["no-raw-shadow"], {
  valid: [
    passes(
      "layers that are all zero draw nothing; a check that takes a list of layers for a raw shadow reports it",
      `<p style="box-shadow: 0 0 0 0 transparent, inset 0 0 0 0 rgb(0, 0, 0)" class="${asClass("0 0 0 0 transparent, 0 0 0 0 transparent")}" />`,
    ),
  ],
  invalid: [LAYERS, HALO_LAYERS].map((shadow) =>
    fails(
      `${shadow}; a check that reads the first layer for the whole value passes it or names a halo`,
      `<p class="${asClass(shadow)}" />`,
      [rawClass(shadow)],
    ),
  ),
});

const MASK = '"linear-gradient(#000, transparent)"';
const OPEN_MASK = "`linear-gradient(#000 ${n}%, transparent)`";

typescript.run(
  "a colour in a mask is alpha only",
  dms.rules["no-hard-colour"],
  {
    valid: [
      `export const style = { maskImage: fade ? ${MASK} : "none" };`,
      `export const style = { maskImage: fade && ${MASK} };`,
      `export const style = { maskImage: ${MASK} as string };`,
      `el.style.maskImage = ${OPEN_MASK};`,
      `el.style.setProperty("mask-image", ${OPEN_MASK});`,
      `Object.assign(el.style, { maskImage: ${OPEN_MASK} });`,
    ].map((code) => ({
      name: `${code} passes; a check that looks only at the parent of the string reports #000`,
      filename: "mask.ts",
      code,
    })),
    invalid: [
      `export const style = { background: fade ? ${MASK} : "none" };`,
      `el.style.background = ${OPEN_MASK};`,
      `export const style = { maskImage: ${MASK} === fade };`,
    ].map((code) => ({
      name: `${code} fails; a check that skips a string near any property misses it`,
      filename: "mask.ts",
      code,
      errors: [{ message: hardColour("#000") }],
    })),
  },
);

vue.run("a name in a v-bind is no colour", dms.rules["no-hard-colour"], {
  valid: [
    {
      name: "a script variable named like a colour passes; a check that reads the words of v-bind() reports it",
      filename: "Card.vue",
      code: "<style>\n.a { color: v-bind(gold); background: v-bind( theme.gold ) }\n</style>",
    },
  ],
  invalid: [
    {
      name: "a colour beside a v-bind fails; a check that skips the whole value misses it",
      filename: "Card.vue",
      code: "<style>\n.a { background: v-bind(tone) gold }\n</style>",
      errors: [{ message: hardColour("gold") }],
    },
  ],
});

vue.run("a ring drawn inside is no halo", dms.rules["no-raw-shadow"], {
  valid: [
    passes(
      "an inset ring passes; a check that reads only the width and the colour names a step that draws outside the box",
      '<p class="ring-inset ring-4 ring-primary/20" />',
    ),
  ],
  invalid: [
    fails(
      "the same ring outside fails",
      '<p class="ring-4 ring-primary/20" />',
      [
        use("shadow-halo", "ring-4", HALO_CLASS("base")).replace(
          "'ring-4'",
          "'ring-4' with 'ring-primary/20'",
        ),
      ],
    ),
  ],
});

vue.run(
  "a rule after an odd token is read",
  dms.rules["no-off-scale-spacing"],
  {
    valid: [
      {
        name: "a rule in a comment after a url is no rule; a reader that turns comments off once it saw a url reports it",
        filename: "Card.vue",
        code: '<style lang="scss">\n.a { background: url(//cdn.example.com/x.png); } // .b { padding: 13px; }\n.c { background: url("x.png" /* .d { padding: 13px; } */); }\n</style>',
      },
    ],
    invalid: [
      ["scss", ".a { background: url(//cdn.example.com/x.png); }"],
      [
        "scss",
        ".a { background: URL( data:image/png;base64,iVBORw0KGgo//8AAP8= ); }",
      ],
      ["css", ".it\\'s { margin: 0; }"],
      ["scss", ".it\\'s { margin: 0; }"],
    ].map(([lang, rule]) => ({
      name: `${rule} in ${lang}; a reader that opens a comment or a string there misses the next rule`,
      filename: "Card.vue",
      code: `<style lang="${lang}">\n${rule}\n.b { padding: 12px; }\n</style>`,
      errors: [
        {
          message: use(
            "calc(var(--spacing) * 3) (12 px)",
            "padding: 12px",
            SPACING,
          ),
          line: 3,
        },
      ],
    })),
  },
);

const LINES = `<script setup>\nconst a = cn(\`p-2\n  border\`);\n</script>\n<template>\n  <p class="p-2\n    border" />\n  <UButton variant="ghost" class="p-2\n    h-auto" />\n</template>\n`;

for (const [name, code] of Object.entries({
  LF: LINES,
  CRLF: LINES.replaceAll("\n", "\r\n"),
})) {
  vue.run(
    `a class on its own line, ${name}`,
    dms.rules["no-raw-border-width"],
    {
      valid: [],
      invalid: [
        {
          name: "each class is reported at its place and fixed there; a reader that looks for the parsed text in the file finds none and reports the attribute",
          filename: "Card.vue",
          code,
          output: code.replaceAll("border", "border-thin"),
          errors: [
            { messageId: "debt", line: 3, column: 3, endColumn: 9 },
            { messageId: "debt", line: 7, column: 5, endColumn: 11 },
          ],
        },
      ],
    },
  );
  vue.run(
    `an undo class on its own line, ${name}`,
    dms.rules["no-undo-class"],
    {
      valid: [],
      invalid: [
        {
          name: "the class is reported at its place; a reader that looks for the parsed text in the file reports the attribute",
          filename: "Card.vue",
          code,
          errors: [{ messageId: "debt", line: 9, column: 5, endColumn: 11 }],
        },
      ],
    },
  );
}
