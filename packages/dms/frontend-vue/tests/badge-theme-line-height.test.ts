import { describe, expect, it } from "vitest";
import { actionsTheme } from "../layers/dms-layout/app/theme/actions";

const { slots, variants } = actionsTheme.badge;
const TEXT_SIZE = /^text-(?:\[[\d.]+px\]|\d*xs|sm|md|base|lg|\d*xl)$/;

describe("the badge theme", () => {
  it("sets leading-none only after the text size of each size, which the client's class merge would otherwise drop and the server's keep (fails when leading-none sits in the base slot or before a text size)", () => {
    expect(slots.base.split(" ")).not.toContain("leading-none");
    for (const { base } of Object.values(variants.size)) {
      const classes = base.split(" ");
      const text = classes.findIndex((name) => TEXT_SIZE.test(name));
      expect(text).toBeGreaterThanOrEqual(0);
      expect(classes.indexOf("leading-none")).toBeGreaterThan(text);
    }
  });
});
