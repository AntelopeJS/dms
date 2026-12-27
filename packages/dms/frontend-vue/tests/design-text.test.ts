import { expect, it } from "vitest";
import { exportFile } from "../layers/dms-ui/app/entries/utils/designSystem";
import {
  textSteps,
  visionText,
} from "../layers/dms-ui/app/entries/utils/designSystemView";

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

it.each([
  ["***Calm and clear***", "Calm and clear"],
  ["**We *really* care**", "We really care"],
])(
  "shows no Markdown of the vision %s (fails when emphasis inside emphasis keeps its marks)",
  (markdown, text) => {
    expect(visionText(markdown)).toBe(text);
  },
);

it("names the DTCG file after a brand with accents (fails when each accent cuts the name with a dash)", () => {
  const files = { dtcg: "{}", markdown: "" };

  expect(exportFile(files, "dtcg", "Société Générale")?.name).toBe(
    "societe-generale.tokens.json",
  );
});
