import { createSSRApp, h } from "vue";
import { renderToString } from "vue/server-renderer";
import { beforeAll, describe, expect, it } from "vitest";
import UButton from "@nuxt/ui/runtime/components/Button.vue";
import { useAppConfig } from "@nuxt/ui/runtime/vue/composables/useAppConfig.js";
import dmsAppConfig from "../layers/dms-layout/app/app.config";

const SIZES = ["xs", "sm", "md", "lg", "xl"] as const;
const FIXED_BOX = /^(?:h-\d|w-\d|size-\d|active:scale-)/;

beforeAll(() => {
  Object.assign(useAppConfig().ui, { button: dmsAppConfig.ui.button });
});

async function buttonClasses(props: {
  variant: string;
  size?: string;
  icon?: string;
  label?: string;
  class?: string;
}): Promise<string[]> {
  const html = await renderToString(
    createSSRApp({
      render: () => h(UButton, { color: "neutral", label: "Save", ...props }),
    }),
  );
  return /class="([^"]*)"/.exec(html)?.[1]?.split(" ") ?? [];
}

const iconOnly = { icon: "i-ph-x", label: undefined };

describe("the box of a UButton", () => {
  it.each(["ghost", "link"])(
    "draws a %s button of any size, labelled or icon-only, with no fixed height, width or press scale (fails when a size's h-*, a square's w-* or the base's active:scale lands on it)",
    async (variant) => {
      for (const size of SIZES) {
        for (const content of [{}, iconOnly]) {
          const classes = await buttonClasses({ variant, size, ...content });
          expect(classes.filter((name) => FIXED_BOX.test(name))).toEqual([]);
        }
      }
    },
  );

  it("sizes an icon-only ghost button of any size by the caller's padding alone, with no undo class (fails when the theme keeps a height, a width or a side padding the caller's p-* does not replace)", async () => {
    for (const size of SIZES) {
      const classes = await buttonClasses({
        variant: "ghost",
        size,
        ...iconOnly,
        class: "rounded p-0.5",
      });
      expect(
        classes.filter((name) => /^(?:p[xytblrse]?-|h-|w-|size-)/.test(name)),
      ).toEqual(["p-0.5"]);
    }
  });

  it.each(["solid", "outline", "soft", "subtle"])(
    "keeps a %s button a fixed 32px box, square when icon-only, that shrinks when pressed unless disabled (fails when the boxed variants lose their height, square width or press scale)",
    async (variant) => {
      expect(await buttonClasses({ variant })).toEqual(
        expect.arrayContaining([
          "h-8",
          "py-0",
          "active:scale-[0.98]",
          "disabled:active:scale-100",
        ]),
      );
      expect(await buttonClasses({ variant, ...iconOnly })).toEqual(
        expect.arrayContaining(["h-8", "w-8", "p-0"]),
      );
    },
  );
});
