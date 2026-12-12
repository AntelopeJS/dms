import dms from "../src/index.mjs";
import { SPACING, fails, passes, use, vue } from "./helpers.mjs";

vue.run("no-off-scale-spacing on insets", dms.rules["no-off-scale-spacing"], {
  valid: [
    passes(
      "an inset step, a keyword, a variable and a percentage pass",
      '<div class="top-1 -top-0.75 inset-0 start-px left-auto right-[var(--x)] bottom-[50%] top-(--y)" />',
    ),
  ],
  invalid: [
    fails(
      "a negative arbitrary inset names its negative step; a reader that drops the sign names the positive one",
      '<div class="-top-[3px] left-[7px] -inset-x-[5px] hover:-end-[2px]" />',
      [
        use("-top-0.75 (3 px)", "-top-[3px]", SPACING),
        use("left-1.75 (7 px)", "left-[7px]", SPACING),
        use("-inset-x-1.25 (5 px)", "-inset-x-[5px]", SPACING),
        use("hover:-end-0.5 (2 px)", "hover:-end-[2px]", SPACING),
      ],
    ),
    fails(
      "an inset declaration is measured",
      '<div style="top: 3px; inset: 0" />',
      [use("calc(var(--spacing) * 0.75) (3 px)", "top: 3px", SPACING)],
    ),
  ],
});

vue.run("no-arbitrary-layer", dms.rules["no-arbitrary-layer"], {
  valid: [
    passes(
      "a step, a variable and a blur step pass",
      '<div class="z-10 z-50 -z-10 z-(--layer) z-[var(--layer)] backdrop-blur-sm backdrop-blur-(--b) backdrop-blur-[var(--b)] blur-[3px]" />',
    ),
  ],
  invalid: [
    fails(
      "an arbitrary z-index names the layer steps",
      '<div class="z-[60] hover:z-[3]" />',
      [
        "'z-[60]' is off the layer scale: use z-0, z-10, z-20, z-30, z-40 or z-50.",
        "'hover:z-[3]' is off the layer scale: use hover:z-0, hover:z-10, hover:z-20, hover:z-30, hover:z-40 or hover:z-50.",
      ],
    ),
    fails(
      "an arbitrary backdrop blur names the nearest step",
      '<div class="backdrop-blur-[3px] backdrop-blur-[10px] backdrop-blur-[100px]" />',
      [
        "Use backdrop-blur-xs instead of 'backdrop-blur-[3px]': a backdrop blur comes from the blur steps.",
        "Use backdrop-blur-sm instead of 'backdrop-blur-[10px]': a backdrop blur comes from the blur steps.",
        "Use backdrop-blur-3xl instead of 'backdrop-blur-[100px]': a backdrop blur comes from the blur steps.",
      ],
    ),
  ],
});
