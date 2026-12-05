import dms from "../src/index.mjs";
import {
  ADD_STEP,
  BG_CHOICES,
  HALO,
  RADIUS,
  SHADOW_CHOICES,
  TEXT,
  THEME_VARIABLE,
  TYPE,
  DROP_ZONE,
  RADIO_ROW,
  ROW_BUTTON,
  control,
  fails,
  hardColour,
  passes,
  role,
  typescript,
  use,
  vue,
} from "./helpers.mjs";

vue.run("no-raw-control", dms.rules["no-raw-control"], {
  valid: [
    passes("an atom passes", '<UButton label="Save" />'),
    passes(
      "a hidden input carries no control",
      '<input type="hidden" name="token" />',
    ),
    passes(
      "an SVG link is not an HTML control",
      '<svg><a href="#chart"><circle r="1" /></a></svg>',
    ),
    passes("a component named like an element passes", "<Button />"),
    passes(
      "a raw control that marks itself as the control of the atom registered for it passes",
      '<div><button data-dms-atom="rowButton" /><label data-dms-atom="dropZone"><input data-dms-atom="dropZone" type="file" /></label><label data-dms-atom="radioRow"><input data-dms-atom="radioRow" type="radio" /></label></div>',
    ),
  ],
  invalid: [
    fails(
      "each raw control names its atom",
      '<div><a href="/x">a</a><button>b</button><details><summary>s</summary></details><dialog open>d</dialog><hr /><input /><kbd>k</kbd><label>l</label><progress /><select><option>o</option></select><table><tbody><tr><td>t</td></tr></tbody></table><textarea /></div>',
      [
        control("ULink", "a"),
        control("UButton", "button", ROW_BUTTON),
        control("UCollapsible", "details"),
        control("UModal", "dialog"),
        control("USeparator", "hr"),
        control("UInput", "input"),
        control("UKbd", "kbd"),
        control("UFormField", "label", `${DROP_ZONE} or ${RADIO_ROW}`),
        control("UProgress", "progress"),
        control("USelect", "select"),
        control("UTable", "table"),
        control("UTextarea", "textarea"),
      ],
    ),
    fails(
      "an input names the atom of its type",
      '<div><input type="checkbox" /><input type="color" /><input type="file" class="hidden" /><input type="number" /><input type="radio" /><input type="range" /><input type="submit" /></div>',
      [
        control("UCheckbox", "input"),
        control("UColorPicker", "input"),
        control("UFileUpload", "input", DROP_ZONE),
        control("UInputNumber", "input"),
        control("URadioGroup", "input", RADIO_ROW),
        control("USlider", "input"),
        control("UButton", "input"),
      ],
    ),
    fails(
      "a marker bound to an expression, a marker of another atom, a marker on another control and an unknown marker do not excuse a raw control",
      '<div><button :data-dms-atom="\'rowButton\'" /><button data-dms-atom="dropZone" /><input data-dms-atom="rowButton" type="file" /><button data-dms-atom="nope" /><button data-dms-atom="constructor" /></div>',
      [
        control("UButton", "button", ROW_BUTTON),
        control("UButton", "button", ROW_BUTTON),
        control("UFileUpload", "input", DROP_ZONE),
        control("UButton", "button", ROW_BUTTON),
        control("UButton", "button", ROW_BUTTON),
      ],
    ),
    {
      ...fails(
        "the report sits on the start tag",
        '<div>\n  <button type="button">b</button>\n</div>',
        [control("UButton", "button", ROW_BUTTON)],
      ),
      errors: [
        {
          message: control("UButton", "button", ROW_BUTTON),
          line: 2,
          column: 3,
          endColumn: 25,
        },
      ],
    },
  ],
});

vue.run("no-hard-colour", dms.rules["no-hard-colour"], {
  valid: [
    passes(
      "theme tokens, roles, variables, widths and sizes pass",
      '<div class="bg-default text-muted border-accented bg-primary/10 text-(--ui-color-primary-700) bg-[var(--dms-accent)] bg-[color-mix(in_srgb,var(--ui-primary)_10%,transparent)] text-[color:var(--x)] ring-[3px] bg-[length:14px_14px] bg-size-[100%_12px] [background-size:20px_20px] bg-transparent accent-current shadow-[var(--x)]" />',
    ),
    passes(
      "a style that reads a variable passes",
      '<p :style="{ color: \'var(--ui-primary)\' }" style="color: var(--ui-text-muted)" />',
    ),
    passes("a link to an anchor is no colour", '<a href="#deadbeef">top</a>'),
    passes(
      "a colour in a mask is alpha only, in a class, a style and a declaration",
      "<p class=\"[mask-image:linear-gradient(to_bottom,black,transparent)] mask-[linear-gradient(#000,transparent)] [-webkit-mask-image:linear-gradient(#000,transparent)]\" style=\"mask-image: linear-gradient(#000, transparent); -webkit-mask: linear-gradient(black, transparent)\" :style=\"{ maskImage: 'linear-gradient(#000, transparent)', WebkitMaskImage: 'linear-gradient(black, transparent)', '-webkit-mask-image': 'linear-gradient(#000, transparent)' }\" />",
    ),
    passes(
      "a keyword that is no colour and a url that names one pass in a declaration and a class",
      '<p class="bg-[transparent] text-[currentcolor] bg-[url(/tan.png)] font-[Tan] bg-[length:14px_14px] bg-[position:left_top]" style="color: transparent; background: url(red.png) no-repeat; fill: currentColor; stroke: inherit; border: 1px solid var(--ui-border)" ><svg><path fill="none" stroke="currentColor" /><path fill="url(#red)" /></svg></p>',
    ),
  ],
  invalid: [
    fails(
      "a Tailwind palette names its theme role",
      '<div class="bg-gray-100 text-red-600/80 hover:bg-amber-50 bg-neutral-900/55 border-cyan-200 from-violet-500 bg-dms-500" />',
      [
        role("bg-(--ui-color-neutral-100)", "bg-gray-100", "neutral"),
        role(
          "text-(--ui-color-error-600)/80",
          "text-red-600/80",
          "error",
          "text",
        ),
        role(
          "hover:bg-(--ui-color-warning-50)",
          "hover:bg-amber-50",
          "warning",
          "bg",
        ),
        role("bg-(--ui-color-neutral-900)/55", "bg-neutral-900/55", "neutral"),
        role(
          "border-(--ui-color-info-200)",
          "border-cyan-200",
          "info",
          "border",
        ),
        role(
          "from-(--ui-color-secondary-500)",
          "from-violet-500",
          "secondary",
          "from",
        ),
        role("bg-(--ui-color-primary-500)", "bg-dms-500", "primary"),
      ],
    ),
    fails(
      "white and black name the theme token that draws them",
      '<div class="bg-white text-white bg-black/50 text-black border-white/10 fill-white from-black/40 to-black/60 text-white/80" />',
      [
        use("bg-default", "bg-white", "colours come from the theme"),
        use(
          "text-inverted",
          "text-white",
          "colours come from the theme, or text-on-media-overlay over a picture",
        ),
        use(
          "bg-inverted/50",
          "bg-black/50",
          "colours come from the theme, or bg-media-overlay/50 over a picture",
        ),
        use("text-highlighted", "text-black", "colours come from the theme"),
        "'border-white/10' hard-codes a colour: use a role such as border-primary, or border-default, border-muted, border-accented or border-inverted.",
        "'fill-white' hard-codes a colour: use a role such as fill-primary, or a theme variable such as fill-(--ui-primary).",
        use(
          "from-media-overlay/40",
          "from-black/40",
          "a scrim over a picture is the media overlay",
        ),
        use(
          "to-media-overlay/60",
          "to-black/60",
          "a scrim over a picture is the media overlay",
        ),
        use(
          "text-inverted/80",
          "text-white/80",
          "colours come from the theme, or text-on-media-overlay/80 over a picture",
        ),
      ],
    ),
    fails(
      "a literal colour in a class names the theme tokens",
      '<div class="bg-[#f87171] bg-[#d97757]/12 bg-[linear-gradient(90deg,#fff,transparent)] shadow-[#000] [color:#fff] text-[rgb(0_0_0)]" />',
      [
        `'bg-[#f87171]' hard-codes a colour: ${BG_CHOICES}`,
        `'bg-[#d97757]/12' hard-codes a colour: ${BG_CHOICES}`,
        `'bg-[linear-gradient(90deg,#fff,transparent)]' hard-codes a colour: ${BG_CHOICES}`,
        "'shadow-[#000]' hard-codes a colour: use a role such as shadow-primary, or a theme variable such as shadow-(--ui-primary).",
        `'[color:#fff]' hard-codes a colour: ${THEME_VARIABLE}`,
        "'text-[rgb(0_0_0)]' hard-codes a colour: use a role such as text-primary, or text-dimmed, text-muted, text-toned, text-default, text-highlighted or text-inverted.",
      ],
    ),
    fails(
      "a literal colour in a style or an SVG paint attribute",
      '<div style="color: #fff"><svg><path fill="#ff0000" /></svg></div>',
      [hardColour("#fff"), hardColour("#ff0000")],
    ),
    fails(
      "a literal colour in a bound style, a class binding and the ui prop",
      "<UCard :style=\"{ background: 'rgba(0, 0, 0, 0.4)' }\" :class=\"{ 'text-gray-500': muted }\" :ui=\"{ body: 'bg-[#fff]', header: 'bg-[linear-gradient(90deg,#fff,transparent)]' }\" />",
      [
        hardColour("rgba(0, 0, 0, 0.4)"),
        role("text-(--ui-color-neutral-500)", "text-gray-500", "neutral"),
        `'bg-[#fff]' hard-codes a colour: ${BG_CHOICES}`,
        `'bg-[linear-gradient(90deg,#fff,transparent)]' hard-codes a colour: ${BG_CHOICES}`,
      ],
    ),
    fails(
      "a literal colour in a script string and a template literal",
      '<script setup lang="ts">\nconst accent = "#7c3aed";\nconst shade = (alpha: number) => `rgba(0, 0, 0, ${alpha})`;\n</script>',
      [hardColour("#7c3aed"), hardColour("rgba(0, 0, 0,")],
    ),
    fails(
      "a mask in a script passes while another property of the same object, and a bare word, do not",
      '<script setup lang="ts">\nconst style = {\n  maskImage: `linear-gradient(to right, #000 80%, transparent)`,\n  WebkitMaskImage: "linear-gradient(#000, transparent)",\n  background: "#000",\n  label: "red",\n};\n</script>',
      [hardColour("#000")],
    ),
    fails(
      "a colour keyword names the theme in a class, an arbitrary property, a declaration and a paint attribute",
      '<div class="bg-[red] text-[rebeccapurple] [color:rebeccapurple] border-[Navy] shadow-[red]" style="color: navy; background: linear-gradient(to right, red, transparent)"><svg><path fill="red" stroke="teal" /></svg></div>',
      [
        `'bg-[red]' hard-codes a colour: ${BG_CHOICES}`,
        "'text-[rebeccapurple]' hard-codes a colour: use a role such as text-primary, or text-dimmed, text-muted, text-toned, text-default, text-highlighted or text-inverted.",
        `'[color:rebeccapurple]' hard-codes a colour: ${THEME_VARIABLE}`,
        "'border-[Navy]' hard-codes a colour: use a role such as border-primary, or border-default, border-muted, border-accented or border-inverted.",
        "'shadow-[red]' hard-codes a colour: use a role such as shadow-primary, or a theme variable such as shadow-(--ui-primary).",
        hardColour("navy"),
        hardColour("red"),
        hardColour("red"),
        hardColour("teal"),
      ],
    ),
    {
      ...fails(
        "a colour in a style, a bound style and a paint attribute reports on the colour",
        '<p\n  style="margin: 0; color: #fff"\n  :style="{ background: \'red\' }"\n  fill="navy"\n/>',
        [hardColour("#fff"), hardColour("red"), hardColour("navy")],
      ),
      errors: [
        { message: hardColour("#fff"), line: 2, column: 28, endColumn: 32 },
        { message: hardColour("red"), line: 3, column: 26, endColumn: 29 },
        { message: hardColour("navy"), line: 4, column: 9, endColumn: 13 },
      ],
    },
  ],
});

vue.run("no-off-scale-text", dms.rules["no-off-scale-text"], {
  valid: [
    passes(
      "steps, variables and keywords pass",
      '<p class="text-xs text-md text-sm text-[var(--x)] text-[length:var(--x)] text-(length:--x) text-[inherit] [font-size:var(--x)] text-[0.85em] text-[90%] [font-size:1.1em] text-[length:0.9em]" />',
    ),
  ],
  invalid: [
    fails(
      "a size names its step, keeping variants, modifiers and important",
      '<p class="text-[13px] md:text-[12.5px] text-[0.8125rem] text-[13px]/5 text-[13px]/[1.3] text-[11px]/[18px] !text-[15px] text-[11px]! text-[length:13px] [&>kbd]:text-[11px] [font-size:15px]" />',
      [
        use("text-md (13 px)", "text-[13px]", TEXT),
        use("md:text-xs (12 px)", "md:text-[12.5px]", TEXT),
        use("text-md (13 px)", "text-[0.8125rem]", TEXT),
        use("text-md/5 (13 px)", "text-[13px]/5", TEXT),
        use("text-md/tight (13 px)", "text-[13px]/[1.3]", TEXT),
        use("text-2xs/4.5 (11 px)", "text-[11px]/[18px]", TEXT),
        use("!text-sm (14 px)", "!text-[15px]", TEXT),
        use("text-2xs! (11 px)", "text-[11px]!", TEXT),
        use("text-md (13 px)", "text-[length:13px]", TEXT),
        use("[&>kbd]:text-2xs (11 px)", "[&>kbd]:text-[11px]", TEXT),
        use("text-sm (14 px)", "[font-size:15px]", TEXT),
      ],
    ),
    fails(
      "a size under the smallest step names text-3xs and design/, and a size in a function has no step",
      '<p class="text-[8px] text-[0.5rem] text-[calc(1px+2px)]" />',
      [
        `'text-[8px]' is under the smallest text step: use text-3xs (10 px), ${ADD_STEP}.`,
        `'text-[0.5rem]' is under the smallest text step: use text-3xs (10 px), ${ADD_STEP}.`,
        `'text-[calc(1px+2px)]' is off the type scale: use text-3xs, text-2xs, text-xs, text-md, text-sm or text-base (10 to 16 px), ${ADD_STEP}.`,
      ],
    ),
    fails(
      "class-like attributes, class bindings and the ui prop",
      "<ULink active-class=\"text-[12px]\" :class=\"[on ? 'text-[13px]' : 'text-sm', { 'text-[11px]': small }]\" :ui=\"{ base: 'text-[10px]' }\" />",
      [
        use("text-xs (12 px)", "text-[12px]", TEXT),
        use("text-md (13 px)", "text-[13px]", TEXT),
        use("text-2xs (11 px)", "text-[11px]", TEXT),
        use("text-3xs (10 px)", "text-[10px]", TEXT),
      ],
    ),
    {
      ...fails(
        "the report sits on the class",
        '<p\n  class="p-2 text-[13px]"\n/>',
        [use("text-md (13 px)", "text-[13px]", TEXT)],
      ),
      errors: [
        {
          message: use("text-md (13 px)", "text-[13px]", TEXT),
          line: 2,
          column: 14,
          endColumn: 25,
        },
      ],
    },
  ],
});

typescript.run(
  "no-off-scale-text in TypeScript",
  dms.rules["no-off-scale-text"],
  {
    valid: [
      {
        name: "a class built at run time is not read",
        filename: "theme.ts",
        code: "export const size = (n: number) => `text-[${n}px]`;",
      },
    ],
    invalid: [
      {
        name: "a theme file and a render function",
        filename: "theme.ts",
        code: 'export const theme = { slots: { base: "rounded-md text-[13px]" } };\nexport const label = () => h("span", { class: "text-[11px]" });',
        errors: [
          {
            message: use("text-md (13 px)", "text-[13px]", TEXT),
            line: 1,
            column: 51,
          },
          {
            message: use("text-2xs (11 px)", "text-[11px]", TEXT),
            line: 2,
            column: 48,
          },
        ],
      },
    ],
  },
);

vue.run("no-off-scale-typography", dms.rules["no-off-scale-typography"], {
  valid: [
    passes(
      "steps, families and variables pass",
      '<p class="font-semibold leading-tight tracking-wide font-[Geist] font-[var(--x)] leading-[var(--x)] [line-height:var(--x)]" />',
    ),
  ],
  invalid: [
    fails(
      "a weight, a leading and a letter spacing name their steps",
      '<p class="font-[650] font-[550] font-[450] leading-[1.3] leading-[20px] leading-[19px] tracking-[0.08em] tracking-[-0.01em] [font-weight:650] [line-height:1.4] [&_input]:font-[550]" />',
      [
        use("font-semibold (600)", "font-[650]", TYPE),
        use("font-semibold (600)", "font-[550]", TYPE),
        use("font-medium (500)", "font-[450]", TYPE),
        use("leading-tight (1.25)", "leading-[1.3]", TYPE),
        use("leading-5 (20 px)", "leading-[20px]", TYPE),
        use("leading-4.75 (19 px)", "leading-[19px]", TYPE),
        use("tracking-widest (0.1em)", "tracking-[0.08em]", TYPE),
        use("tracking-normal (0em)", "tracking-[-0.01em]", TYPE),
        use("font-semibold (600)", "[font-weight:650]", TYPE),
        use("leading-snug (1.375)", "[line-height:1.4]", TYPE),
        use("[&_input]:font-semibold (600)", "[&_input]:font-[550]", TYPE),
      ],
    ),
    fails(
      "a letter spacing in px has no step",
      '<p class="tracking-[0.5px]" />',
      [
        "'tracking-[0.5px]' is off the type scale: use tracking-tighter, tracking-tight, tracking-normal, tracking-wide, tracking-wider or tracking-widest.",
      ],
    ),
  ],
});

vue.run("no-off-scale-radius", dms.rules["no-off-scale-radius"], {
  valid: [
    passes(
      "steps, variables and inherit pass",
      '<div class="rounded-md rounded-t-lg rounded-[inherit] rounded-[var(--dms-radius-card)] rounded-(--dms-radius-card)" />',
    ),
  ],
  invalid: [
    fails(
      "a radius names its step, keeping the side",
      '<div class="rounded-[10px] rounded-t-[2px] sm:rounded-[6px] rounded-ee-[6px] rounded-[9999px] rounded-[50%] rounded-[0px] [border-radius:7px]" />',
      [
        use("rounded-lg (10.67 px)", "rounded-[10px]", RADIUS),
        use("rounded-t-xs (2.67 px)", "rounded-t-[2px]", RADIUS),
        use("sm:rounded-sm (5.33 px)", "sm:rounded-[6px]", RADIUS),
        use("rounded-ee-sm (5.33 px)", "rounded-ee-[6px]", RADIUS),
        use("rounded-full", "rounded-[9999px]", RADIUS),
        use("rounded-full", "rounded-[50%]", RADIUS),
        use("rounded-none", "rounded-[0px]", RADIUS),
        use("rounded-md (8 px)", "[border-radius:7px]", RADIUS),
      ],
    ),
    fails(
      "one radius per corner has no single step",
      '<div class="rounded-[10px_0_0_10px]" />',
      [
        "'rounded-[10px_0_0_10px]' is off the radius scale: use rounded-xs, rounded-sm, rounded-md, rounded-lg, rounded-xl or rounded-full.",
      ],
    ),
  ],
});

vue.run("no-raw-shadow", dms.rules["no-raw-shadow"], {
  valid: [
    passes(
      "steps, tokens and rings pass",
      '<div class="shadow-sm shadow-(--dms-shadow-pop) shadow-[var(--dms-shadow-cmdk),var(--dms-halo-accent)] shadow-[var(--x)] shadow-[none] ring-2 ring-primary" />',
    ),
  ],
  invalid: [
    fails(
      "a halo names its ring",
      '<div class="shadow-[0_0_0_3px_var(--dms-accent-tint)] focus-within:shadow-[inset_0_0_0_2px_var(--dms-accent-line)] shadow-[0_0_0_3px] shadow-[0_0_0_6px_color-mix(in_srgb,var(--dms-status-tint)_50%,transparent)]" />',
      [
        use(
          "ring-3 ring-(--dms-accent-tint)",
          "shadow-[0_0_0_3px_var(--dms-accent-tint)]",
          HALO,
        ),
        use(
          "focus-within:inset-ring-2 focus-within:inset-ring-(--dms-accent-line)",
          "focus-within:shadow-[inset_0_0_0_2px_var(--dms-accent-line)]",
          HALO,
        ),
        use("ring-3", "shadow-[0_0_0_3px]", HALO),
        use(
          "ring-6",
          "shadow-[0_0_0_6px_color-mix(in_srgb,var(--dms-status-tint)_50%,transparent)]",
          "a halo is a ring coloured by a theme role or token, or shadow-halo for a status halo",
        ),
      ],
    ),
    fails(
      "any other shadow names the shadow steps and tokens",
      '<div class="shadow-[0_0_12px_currentColor] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.25)] [box-shadow:0_1px_2px_#000] drop-shadow-[0_1px_1px_rgb(0_0_0/0.4)]" />',
      [
        `'shadow-[0_0_12px_currentColor]' draws a raw shadow: ${SHADOW_CHOICES}`,
        `'shadow-[inset_0_1px_0_0_rgba(255,255,255,0.25)]' draws a raw shadow: ${SHADOW_CHOICES}`,
        `'[box-shadow:0_1px_2px_#000]' draws a raw shadow: ${SHADOW_CHOICES}`,
        "'drop-shadow-[0_1px_1px_rgb(0_0_0/0.4)]' draws a raw shadow: use drop-shadow-xs, drop-shadow-sm, drop-shadow-md or drop-shadow-lg.",
      ],
    ),
  ],
});
