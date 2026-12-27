import { expect, it } from "vitest";
import { textSteps } from "../layers/dms-ui/app/entries/utils/designSystemView";

it("orders the text steps by size when one is written in px (fails when 11px sorts after 1rem)", () => {
  const values = {
    light: {
      "--text-2xs": "11px",
      "--text-xs": "0.75rem",
      "--text-base": "1rem",
    },
    dark: {},
  };

  expect(textSteps(values).map(({ name }) => name)).toEqual([
    "text-2xs",
    "text-xs",
    "text-base",
  ]);
});
