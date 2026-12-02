import {
  importFigma,
  importTailwind,
  importTokensStudio,
} from "../../dist/index.js";
import { fixtureFiles, fixtureText } from "./designs.mjs";

/**
 * @param {string} name
 * @returns {{ name: string, text: string }[]}
 */
const plugin = (name) =>
  fixtureFiles("v10/figma-plugin").filter((file) => file.name === name);

/**
 * The nine sources of the V10 probe, one per format it measured, with the
 * number of values each holds. The Figma kits of the study are replaced by
 * exports of the same shapes written for these tests.
 * @type {readonly { id: string, values: number, run: () => import("../../dist/index.js").ImportProposal }[]}
 */
export const V10_SOURCES = [
  {
    id: "Tailwind 4.3.5 default theme",
    values: 423,
    run: () =>
      importTailwind(fixtureText("v10/tailwind/tailwind-4.3.5-theme.css")),
  },
  {
    id: "shadcn/ui neutral (Tailwind v4)",
    values: 98,
    run: () => importTailwind(fixtureText("v10/tailwind/shadcn-neutral.css")),
  },
  {
    id: "Figma native export, 8 modes",
    values: 112,
    run: () => importFigma(fixtureFiles("v10/figma-native/harbor")),
  },
  {
    id: "Figma native export, 4 modes with IC",
    values: 52,
    run: () => importFigma(fixtureFiles("v10/figma-native/lantern")),
  },
  {
    id: "Figma plugin export, Harbor",
    values: 14,
    run: () => importFigma(plugin("harbor.json")),
  },
  {
    id: "Figma plugin export, Lantern",
    values: 7,
    run: () => importFigma(plugin("lantern.json")),
  },
  {
    id: "Figma REST API 2024 example",
    values: 104,
    run: () => importFigma(fixtureFiles("v10/figma-api-2024")),
  },
  {
    id: "Tokens Studio, DTCG form",
    values: 166,
    run: () =>
      importTokensStudio(fixtureText("v10/tokens-studio/default-dtcg.json")),
  },
  {
    id: "Tokens Studio, legacy form",
    values: 35,
    run: () =>
      importTokensStudio(
        fixtureText("v10/tokens-studio/transformer-legacy.json"),
      ),
  },
];
