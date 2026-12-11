import { ref } from "vue";
import { describe, expect, it } from "vitest";
import { surfaceBinding } from "../layers/dms-ui/app/build/composables/block-preview/useDesignSurface";
import type {
  DesignScheme,
  DesignValues,
} from "../layers/dms-ui/app/build/utils/designSystem";

const VALUES: DesignValues = {
  light: { "--ui-bg": "white" },
  dark: { "--ui-bg": "black" },
};

describe("the binding of a design surface", () => {
  it("carries the variables of the canvas's scheme and its class, and follows the scheme when it changes (fails when the variables stay those of the first scheme, or the class follows the page's)", () => {
    const scheme = ref<DesignScheme>("light");
    const binding = surfaceBinding(scheme, ref(VALUES));

    expect(binding.value).toEqual({
      class: { dark: false },
      style: { "--ui-bg": "white" },
    });
    scheme.value = "dark";
    expect(binding.value).toEqual({
      class: { dark: true },
      style: { "--ui-bg": "black" },
    });
  });

  it("carries the class alone while the design's values are not read yet (fails when it throws or draws stale variables)", () => {
    const binding = surfaceBinding(ref<DesignScheme>("dark"), ref(undefined));

    expect(binding.value).toEqual({ class: { dark: true }, style: {} });
  });
});
