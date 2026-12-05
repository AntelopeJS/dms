import { createSSRApp, h, resolveComponent } from "vue";
import { renderToString } from "vue/server-renderer";
import { beforeAll, describe, expect, it } from "vitest";
import UInput from "@nuxt/ui/runtime/components/Input.vue";
import { useAppConfig } from "@nuxt/ui/runtime/vue/composables/useAppConfig.js";
import dmsAppConfig from "../layers/dms-layout/app/app.config";

const FONT_SIZE =
  /^(?:\w+:)*text-(?:\d*xs|sm|md|base|lg|\d*xl)(?:\/[\d.]+)?$|^(?:\w+:)*text-\[length:/;

beforeAll(() => {
  Object.assign(useAppConfig().ui, { input: dmsAppConfig.ui.input });
});

async function inputClasses(props: { size: string; class?: string }) {
  const app = createSSRApp({
    render: () => h(resolveComponent("UInput"), props),
  });
  app.component("UInput", UInput);
  const html = await renderToString(app);
  const root = /<div[^>]*class="([^"]*)"/.exec(html)?.[1] ?? "";
  const field = /<input[^>]*class="([^"]*)"/.exec(html)?.[1] ?? "";
  return { root: root.split(" "), field: field.split(" ") };
}

const fontSizes = (classes: string[]) =>
  classes.filter((name) => FONT_SIZE.test(name));

describe("the text size of a compact UInput", () => {
  it("sets no text size on the field of an xs input, which inherits a 12px root and keeps its 16px line (fails when Nuxt UI's text-sm/4 md:text-xs stays on the field)", async () => {
    const { root, field } = await inputClasses({ size: "xs" });
    expect(fontSizes(root)).toEqual(["text-xs"]);
    expect(
      fontSizes(field).filter((name) => !name.endsWith("[length:inherit]")),
    ).toEqual([]);
    expect(field).toContain("leading-4");
  });

  it("takes the caller's text size on every breakpoint, with no md: undo class (fails when a breakpoint text size of the theme outranks the caller's plain one)", async () => {
    const { root, field } = await inputClasses({
      size: "xs",
      class: "text-2xs",
    });
    expect(fontSizes(root)).toEqual(["text-2xs"]);
    expect(
      fontSizes(field).filter((name) => !name.endsWith("[length:inherit]")),
    ).toEqual([]);
  });

  it.each([
    ["sm", "md:text-xs"],
    ["md", "md:text-md"],
    ["xl", "md:text-sm"],
  ])(
    "keeps the %s input's own %s from the md breakpoint up (fails when the change reaches the regular sizes)",
    async (size, text) => {
      expect((await inputClasses({ size })).field).toContain(text);
    },
  );
});
