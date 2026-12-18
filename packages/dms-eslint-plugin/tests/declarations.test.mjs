import { RuleTester } from "eslint";
import dms from "../src/index.mjs";
import {
  ADD_STEP,
  HALO_TOKEN,
  haloName,
  RADIUS,
  SPACING,
  TEXT,
  TYPE,
  VUE_OPTIONS,
  fails,
  hardColour,
  passes,
  use,
  vue,
} from "./helpers.mjs";

vue.run("no-off-scale-spacing", dms.rules["no-off-scale-spacing"], {
  valid: [
    passes(
      "steps, variables, keywords, relative lengths and other units pass",
      '<div class="p-4 p-px p-0 p-0.75 -mt-1 m-auto mx-auto px-(--x) p-[var(--x)] p-[calc(100%-2rem)] p-[2em] p-[5%] p-[3vw] gap-[inherit] [padding:var(--x)] [margin:auto]" style="padding: var(--x) calc(100% - 2rem); margin: 0 auto; gap: 1em; padding-left: 5%" />',
    ),
  ],
  invalid: [
    fails(
      "a length names its step, keeping variants, a minus sign and important",
      '<div class="p-[7px] -mt-[3px] mt-[-3px] gap-[0.4rem] p-[1px] p-[0px] p-[2.5px] md:px-[10px] gap-x-[5px] space-y-[2px] ms-[6px] !p-[7px] p-[7px]! [padding-top:7px] pb-[length:7px]" />',
      [
        use("p-1.75 (7 px)", "p-[7px]", SPACING),
        use("-mt-0.75 (3 px)", "-mt-[3px]", SPACING),
        use("-mt-0.75 (3 px)", "mt-[-3px]", SPACING),
        use("gap-1.5 (6 px)", "gap-[0.4rem]", SPACING),
        use("p-px (1 px)", "p-[1px]", SPACING),
        use("p-0", "p-[0px]", SPACING),
        use("p-0.75 (3 px)", "p-[2.5px]", SPACING),
        use("md:px-2.5 (10 px)", "md:px-[10px]", SPACING),
        use("gap-x-1.25 (5 px)", "gap-x-[5px]", SPACING),
        use("space-y-0.5 (2 px)", "space-y-[2px]", SPACING),
        use("ms-1.5 (6 px)", "ms-[6px]", SPACING),
        use("!p-1.75 (7 px)", "!p-[7px]", SPACING),
        use("p-1.75! (7 px)", "p-[7px]!", SPACING),
        use("pt-1.75 (7 px)", "[padding-top:7px]", SPACING),
        use("pb-1.75 (7 px)", "pb-[length:7px]", SPACING),
      ],
    ),
    fails(
      "a declaration names the spacing step as a variable, once for a shorthand, and a zero passes",
      '<p style="padding: 7px 12px; margin: 0 auto 3px; gap: 8px; row-gap: 0px; padding-left: 7px" />',
      [
        `Use calc(var(--spacing) * 1.75) for 7px and calc(var(--spacing) * 3) for 12px in 'padding: 7px 12px': ${SPACING}.`,
        `Use calc(var(--spacing) * 0.75) for 3px in 'margin: 0 auto 3px': ${SPACING}.`,
        use("calc(var(--spacing) * 2) (8 px)", "gap: 8px", SPACING),
        use("calc(var(--spacing) * 1.75) (7 px)", "padding-left: 7px", SPACING),
      ],
    ),
    fails(
      "a bound style reads each object key, camelCase or kebab, and a plain string",
      "<p :style=\"{ paddingTop: '7px', 'margin-left': '3px' }\" v-bind:style=\"'gap: 6px'\" />",
      [
        use("calc(var(--spacing) * 1.75) (7 px)", "paddingTop: 7px", SPACING),
        use("calc(var(--spacing) * 0.75) (3 px)", "margin-left: 3px", SPACING),
        use("calc(var(--spacing) * 1.5) (6 px)", "gap: 6px", SPACING),
      ],
    ),
    {
      ...fails(
        "the report sits on the length",
        '<p\n  class="m-2 p-[7px]"\n  style="margin: 0 3px"\n/>',
        [],
      ),
      errors: [
        {
          message: use("p-1.75 (7 px)", "p-[7px]", SPACING),
          line: 2,
          column: 14,
          endColumn: 21,
        },
        {
          message: `Use calc(var(--spacing) * 0.75) for 3px in 'margin: 0 3px': ${SPACING}.`,
          line: 3,
          column: 18,
          endColumn: 23,
        },
      ],
    },
  ],
});

const declarations = new RuleTester({ languageOptions: VUE_OPTIONS });

declarations.run(
  "no-off-scale-text in a style",
  dms.rules["no-off-scale-text"],
  {
    valid: [
      passes(
        "a size in em or %, a variable and a keyword pass in a style",
        "<p style=\"font-size: 0.85em; font-size: 90%\" :style=\"{ fontSize: 'var(--text-md)', lineHeight: 'inherit' }\" />",
      ),
      passes(
        "a font shorthand of variables, a system font and a keyword pass",
        '<p style="font: 600 var(--text-md)/var(--leading-tight) var(--font-sans); font: caption; font: inherit" />',
      ),
    ],
    invalid: [
      fails(
        "a size in px or rem names its step as a variable, in a style and a bound style",
        "<p style=\"font-size: 13px\" :style=\"{ fontSize: '0.8125rem', 'font-size': '15px !important' }\" />",
        [
          use("var(--text-md) (13 px)", "font-size: 13px", TEXT),
          use("var(--text-md) (13 px)", "fontSize: 0.8125rem", TEXT),
          use("var(--text-sm) (14 px)", "font-size: 15px !important", TEXT),
        ],
      ),
      fails(
        "a font shorthand reports its size, in a style and a bound style",
        '<p style="font: 450 9.5px var(--font-mono)" :style="{ font: \'italic 600 13px/1.3 Inter, sans-serif\' }" />',
        [
          `Use var(--text-3xs) for 9.5px in 'font: 450 9.5px var(--font-mono)': ${TEXT}.`,
          `Use var(--text-md) for 13px in 'font: italic 600 13px/1.3 Inter, sans-serif': ${TEXT}.`,
        ],
      ),
      fails(
        "a font shorthand reports a size in any unit, after an oblique angle in any unit",
        '<p style="font: 14pt Inter; font: oblique 0.2turn 20PX Inter" />',
        [
          `'font: 14pt Inter' is off the type scale: use var(--text-3xs), var(--text-2xs), var(--text-xs), var(--text-md), var(--text-sm) or var(--text-base) (10 to 16 px), ${ADD_STEP}.`,
          `'font: oblique 0.2turn 20PX Inter' is off the type scale: use var(--text-3xs), var(--text-2xs), var(--text-xs), var(--text-md), var(--text-sm) or var(--text-base) (10 to 16 px), ${ADD_STEP}.`,
        ],
      ),
      fails(
        "a tiny size names text-3xs as a variable and design/",
        '<p style="font-size: 8px" />',
        [
          `'font-size: 8px' is under the smallest text step: use var(--text-3xs) (10 px), ${ADD_STEP}.`,
        ],
      ),
    ],
  },
);

declarations.run(
  "no-off-scale-typography in a style",
  dms.rules["no-off-scale-typography"],
  {
    valid: [
      passes(
        "variables and keywords pass",
        '<p style="font-weight: var(--x); line-height: normal; letter-spacing: inherit" />',
      ),
    ],
    invalid: [
      fails(
        "a weight, a line height and a letter spacing name their variables",
        '<p style="font-weight: 650; line-height: 1.3; line-height: 20px; letter-spacing: 0.08em; letter-spacing: 1px" />',
        [
          use("var(--font-weight-semibold) (600)", "font-weight: 650", TYPE),
          use("var(--leading-tight) (1.25)", "line-height: 1.3", TYPE),
          use("calc(var(--spacing) * 5) (20 px)", "line-height: 20px", TYPE),
          use("var(--tracking-widest) (0.1em)", "letter-spacing: 0.08em", TYPE),
          "'letter-spacing: 1px' is off the type scale: use var(--tracking-tighter), var(--tracking-tight), var(--tracking-normal), var(--tracking-wide), var(--tracking-wider) or var(--tracking-widest).",
        ],
      ),
      fails(
        "a font shorthand reports its weight and its line height, each once",
        '<p style="font: 450 9.5px var(--font-mono); font: italic 650 13px/1.3 Inter, sans-serif" />',
        [
          `Use var(--font-weight-medium) for 450 in 'font: 450 9.5px var(--font-mono)': ${TYPE}.`,
          `Use var(--font-weight-semibold) for 650 in 'font: italic 650 13px/1.3 Inter, sans-serif': ${TYPE}.`,
          `Use var(--leading-tight) for 1.3 in 'font: italic 650 13px/1.3 Inter, sans-serif': ${TYPE}.`,
        ],
      ),
    ],
  },
);

declarations.run(
  "no-off-scale-radius in a style",
  dms.rules["no-off-scale-radius"],
  {
    valid: [
      passes(
        "a variable, inherit and a zero pass",
        '<p style="border-radius: var(--radius-md); border-radius: inherit; border-radius: 0; border-radius: var(--a) var(--b)" />',
      ),
      passes(
        "a full radius is left to no-full-radius, so a rule that measured it would report it twice",
        '<p style="border-radius: calc(infinity * 1px); border-top-left-radius: 9999px; border-radius: 50%" />',
      ),
    ],
    invalid: [
      fails(
        "a radius names its variable, one per distinct component of a shorthand",
        '<p style="border-radius: 10px; border-top-left-radius: 6px; border-radius: 8px 8px 0 0; border-radius: 0.5em" />',
        [
          use("var(--radius-lg) (10.67 px)", "border-radius: 10px", RADIUS),
          use(
            "var(--radius-sm) (5.33 px)",
            "border-top-left-radius: 6px",
            RADIUS,
          ),
          `Use var(--radius-md) for 8px in 'border-radius: 8px 8px 0 0': ${RADIUS}.`,
          "'border-radius: 0.5em' is off the radius scale: use var(--radius-xs), var(--radius-sm), var(--radius-md), var(--radius-lg), var(--radius-xl) or var(--radius-pill).",
        ],
      ),
    ],
  },
);

declarations.run("no-raw-shadow in a style", dms.rules["no-raw-shadow"], {
  valid: [
    passes(
      "tokens, variables, none and a shadow that draws nothing pass",
      '<p style="box-shadow: var(--shadow-sm); box-shadow: var(--a), var(--b); box-shadow: none; box-shadow: 0 0 0 0 transparent" class="shadow-[0_0_0_0_transparent]" />',
    ),
  ],
  invalid: [
    fails(
      "a halo of 3 px or more names the nearest halo token, the larger on a tie, and any other shadow names the shadow variables",
      '<p style="box-shadow: 0 0 0 3px var(--dms-accent); box-shadow: 0 0 0 4px; box-shadow: 0 0 0 5px; box-shadow: 0 0 0 6px red; box-shadow: 0 0 0 7px; box-shadow: 0 0 0 8px; box-shadow: 0 0 0 12px; box-shadow: 0 1px 2px #000" />',
      [
        ...[
          ["sm", 3, " var(--dms-accent)"],
          ["base", 4, ""],
          ["lg", 5, ""],
          ["lg", 6, " red"],
          ["xl", 7, ""],
          ["xl", 8, ""],
          ["xl", 12, ""],
        ].map(([step, width, colour]) =>
          use(
            `var(--${haloName(step)})`,
            `box-shadow: 0 0 0 ${width}px${colour}`,
            HALO_TOKEN(step),
          ),
        ),
        "'box-shadow: 0 1px 2px #000' draws a raw shadow: use var(--shadow-xs), var(--shadow-sm), var(--shadow-md), var(--shadow-lg), var(--shadow-halo-sm), var(--shadow-halo), var(--shadow-halo-lg), var(--shadow-halo-xl), var(--shadow-glow), var(--shadow-edge), var(--shadow-edge-end), var(--dms-shadow-card), var(--dms-shadow-pop), var(--dms-card-shadow), var(--dms-control-shadow), var(--dms-control-shadow-flat) or var(--dms-control-shadow-tile).",
      ],
    ),
    fails(
      "a line or an inset halo takes the smallest halo token, never a wider one",
      '<p style="box-shadow: 0 0 0 2px var(--dms-accent); box-shadow: inset 0 0 0 6px red" />',
      [
        use(
          `var(--${haloName("sm")})`,
          "box-shadow: 0 0 0 2px var(--dms-accent)",
          HALO_TOKEN("sm"),
        ),
        use(
          `var(--${haloName("sm")})`,
          "box-shadow: inset 0 0 0 6px red",
          HALO_TOKEN("sm"),
        ),
      ],
    ),
  ],
});

vue.run(
  "a calc of raw lengths is measured",
  dms.rules["no-off-scale-spacing"],
  {
    valid: [
      passes(
        "a calc that reads a variable, a relative unit, a type mismatch or a division by zero is not folded; a folder that guesses a unit reports them",
        '<div class="p-[calc(var(--spacing)*1.75)] p-[calc(100%-13px)] p-[calc(7px+2)] p-[calc(7px*3px)] p-[calc(7px/0)] p-[calc(7px/2px)] p-[calc(1em+7px)] p-[calc(100vh-7px)] p-[calc(infinity*1px)]" style="padding: calc(var(--spacing) * 1.75); padding: calc(100% - 13px); padding: calc(7px + 2); margin: calc(1em + 7px); gap: calc(7px + 50%)" />',
      ),
    ],
    invalid: [
      fails(
        "a calc of px and rem lengths folds to one length in a class: sums, products, quotients, a unary minus and parentheses; a reader that leaves every calc alone reports none",
        '<div class="p-[calc(7px+3px)] w-[calc(13px*2)] m-[calc(1rem+2px)] gap-[calc(2*(3px+4px))] mt-[calc(-1*7px)] px-[calc(14px/2)] py-[CALC(7px+3px)]" />',
        [
          use("p-2.5 (10 px)", "p-[calc(7px+3px)]", SPACING),
          use("w-6.5 (26 px)", "w-[calc(13px*2)]", SPACING),
          use("m-4.5 (18 px)", "m-[calc(1rem+2px)]", SPACING),
          use("gap-3.5 (14 px)", "gap-[calc(2*(3px+4px))]", SPACING),
          use("-mt-1.75 (7 px)", "mt-[calc(-1*7px)]", SPACING),
          use("px-1.75 (7 px)", "px-[calc(14px/2)]", SPACING),
          use("py-2.5 (10 px)", "py-[CALC(7px+3px)]", SPACING),
        ],
      ),
      fails(
        "a calc of raw lengths folds in a declaration and quotes the value as written",
        '<p style="padding: calc(7px + 3px); width: calc(13px * 2); margin: 0 calc(1rem + 2px)" :style="{ gap: \'calc(7px + 3px)\' }" />',
        [
          use(
            "calc(var(--spacing) * 2.5) (10 px)",
            "padding: calc(7px + 3px)",
            SPACING,
          ),
          use(
            "calc(var(--spacing) * 6.5) (26 px)",
            "width: calc(13px * 2)",
            SPACING,
          ),
          `Use calc(var(--spacing) * 4.5) for calc(1rem + 2px) in 'margin: 0 calc(1rem + 2px)': ${SPACING}.`,
          use(
            "calc(var(--spacing) * 2.5) (10 px)",
            "gap: calc(7px + 3px)",
            SPACING,
          ),
        ],
      ),
    ],
  },
);

declarations.run(
  "a calc of raw lengths on the text, radius and typography scales",
  dms.rules["no-off-scale-text"],
  {
    valid: [
      passes(
        "a calc of a variable is no size to measure",
        '<p class="text-[calc(var(--text-md)+1px)]" style="font-size: calc(var(--text-md) + 1px)" />',
      ),
    ],
    invalid: [
      fails(
        "a calc that folds to a size names its step in a class and a declaration",
        '<p class="text-[calc(10px+3px)]" style="font-size: calc(10px + 3px)" />',
        [
          use("text-md (13 px)", "text-[calc(10px+3px)]", TEXT),
          use("var(--text-md) (13 px)", "font-size: calc(10px + 3px)", TEXT),
        ],
      ),
      fails(
        "a calc that folds to a size under the smallest step says so",
        '<p class="text-[calc(1px+2px)]" />',
        [
          `'text-[calc(1px+2px)]' is under the smallest text step: use text-3xs (10 px), ${ADD_STEP}.`,
        ],
      ),
    ],
  },
);

declarations.run(
  "a calc of raw lengths on the radius scale",
  dms.rules["no-off-scale-radius"],
  {
    valid: [
      passes(
        "the full radius calc and a calc of a variable pass",
        '<p style="border-radius: calc(infinity * 1px); border-radius: calc(var(--radius-md) + 1px)" />',
      ),
    ],
    invalid: [
      fails(
        "a calc that folds to a radius names its step",
        '<p style="border-radius: calc(10px - 2px)" />',
        [
          use(
            "var(--radius-md) (8 px)",
            "border-radius: calc(10px - 2px)",
            RADIUS,
          ),
        ],
      ),
    ],
  },
);

declarations.run(
  "a calc of raw numbers on the typography scale",
  dms.rules["no-off-scale-typography"],
  {
    valid: [
      passes(
        "a calc of a variable and a zero calc pass",
        '<p style="line-height: calc(var(--x) + 1); letter-spacing: calc(0px + 0px)" />',
      ),
    ],
    invalid: [
      fails(
        "a calc that folds to a number names its step",
        '<p style="line-height: calc(1 + 0.3); line-height: calc(10px + 10px)" />',
        [
          use(
            "var(--leading-tight) (1.25)",
            "line-height: calc(1 + 0.3)",
            TYPE,
          ),
          use(
            "calc(var(--spacing) * 5) (20 px)",
            "line-height: calc(10px + 10px)",
            TYPE,
          ),
        ],
      ),
    ],
  },
);

declarations.run("property names in capitals", dms.rules["no-off-scale-text"], {
  valid: [
    passes(
      "a capitalised name that is no size, a custom property and a variable pass",
      '<p style="COLOR: var(--x); --FONT-SIZE: 13px; FONT-SIZE: var(--text-md)" :style="{ WebkitMaskImage: \'linear-gradient(#000, transparent)\' }" />',
    ),
  ],
  invalid: [
    fails(
      "a style attribute reads a name in capitals or mixed case; a reader that kebabs each capital turns FONT-SIZE into -f-o-n-t and reads none",
      '<p style="FONT-SIZE: 13px; Font-Size: 15px" class="[FONT-SIZE:15px]" :style="{ FontSize: \'13px\' }" />',
      [
        use("var(--text-md) (13 px)", "FONT-SIZE: 13px", TEXT),
        use("var(--text-sm) (14 px)", "Font-Size: 15px", TEXT),
        use("text-sm (14 px)", "[FONT-SIZE:15px]", TEXT),
        use("var(--text-md) (13 px)", "FontSize: 13px", TEXT),
      ],
    ),
  ],
});

declarations.run(
  "property names in capitals on the other scales",
  dms.rules["no-off-scale-spacing"],
  {
    valid: [],
    invalid: [
      fails(
        "a spacing name in capitals reports",
        '<p style="Padding: 7px; MARGIN-TOP: 3px" />',
        [
          use("calc(var(--spacing) * 1.75) (7 px)", "Padding: 7px", SPACING),
          use("calc(var(--spacing) * 0.75) (3 px)", "MARGIN-TOP: 3px", SPACING),
        ],
      ),
    ],
  },
);

declarations.run(
  "a colour keyword under a name in capitals",
  dms.rules["no-hard-colour"],
  {
    valid: [],
    invalid: [
      fails("a colour name in capitals reports", '<p style="COLOR: red" />', [
        hardColour("red"),
      ]),
    ],
  },
);

vue.run(
  "widths and heights in arbitrary values",
  dms.rules["no-off-scale-spacing"],
  {
    valid: [
      passes(
        "a relative size, a keyword, a variable and a function pass in a class and a declaration",
        '<div class="w-[50%] w-full h-[100vh] w-auto w-screen max-w-[calc(100%-2rem)] min-w-[var(--x)] size-[2em] h-[100dvh] min-h-0 max-w-none w-(--x)" style="width: 50%; height: 100vh; max-width: calc(100% - 2rem); min-width: var(--x); width: auto; height: 2em" />',
      ),
    ],
    invalid: [
      fails(
        "each width and height utility measures a length on the spacing scale; a table without them reports none",
        '<div class="w-[13px] h-[7px] size-[13px] min-w-[13px] min-h-[13px] max-w-[13px] max-h-[13px] md:w-[10px] [width:13px]" />',
        [
          use("w-3.25 (13 px)", "w-[13px]", SPACING),
          use("h-1.75 (7 px)", "h-[7px]", SPACING),
          use("size-3.25 (13 px)", "size-[13px]", SPACING),
          use("min-w-3.25 (13 px)", "min-w-[13px]", SPACING),
          use("min-h-3.25 (13 px)", "min-h-[13px]", SPACING),
          use("max-w-3.25 (13 px)", "max-w-[13px]", SPACING),
          use("max-h-3.25 (13 px)", "max-h-[13px]", SPACING),
          use("md:w-2.5 (10 px)", "md:w-[10px]", SPACING),
          use("w-3.25 (13 px)", "[width:13px]", SPACING),
        ],
      ),
      fails(
        "a declaration measures width and height like a class",
        '<p style="width: 13px; height: 7px; min-width: 13px; min-height: 13px; max-width: 13px; max-height: 13px" :style="{ maxWidth: \'13px\' }" />',
        [
          use("calc(var(--spacing) * 3.25) (13 px)", "width: 13px", SPACING),
          use("calc(var(--spacing) * 1.75) (7 px)", "height: 7px", SPACING),
          use(
            "calc(var(--spacing) * 3.25) (13 px)",
            "min-width: 13px",
            SPACING,
          ),
          use(
            "calc(var(--spacing) * 3.25) (13 px)",
            "min-height: 13px",
            SPACING,
          ),
          use(
            "calc(var(--spacing) * 3.25) (13 px)",
            "max-width: 13px",
            SPACING,
          ),
          use(
            "calc(var(--spacing) * 3.25) (13 px)",
            "max-height: 13px",
            SPACING,
          ),
          use("calc(var(--spacing) * 3.25) (13 px)", "maxWidth: 13px", SPACING),
        ],
      ),
    ],
  },
);
