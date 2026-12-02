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
  fixtureFiles("imports/figma-plugin").filter((file) => file.name === name);

/**
 * The nine import sources of the tests, one per format, with the number of
 * values each holds.
 * @type {readonly { id: string, values: number, run: () => import("../../dist/index.js").ImportProposal }[]}
 */
export const IMPORT_SOURCES = [
  {
    id: "Tailwind 4.3.5 default theme",
    values: 423,
    run: () =>
      importTailwind(fixtureText("imports/tailwind/tailwind-4.3.5-theme.css")),
  },
  {
    id: "shadcn/ui neutral (Tailwind v4)",
    values: 98,
    run: () =>
      importTailwind(fixtureText("imports/tailwind/shadcn-neutral.css")),
  },
  {
    id: "Figma native export, 8 modes",
    values: 112,
    run: () => importFigma(fixtureFiles("imports/figma-native/harbor")),
  },
  {
    id: "Figma native export, 4 modes with IC",
    values: 52,
    run: () => importFigma(fixtureFiles("imports/figma-native/lantern")),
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
    run: () => importFigma(fixtureFiles("imports/figma-api-2024")),
  },
  {
    id: "Tokens Studio, DTCG form",
    values: 166,
    run: () =>
      importTokensStudio(
        fixtureText("imports/tokens-studio/default-dtcg.json"),
      ),
  },
  {
    id: "Tokens Studio, legacy form",
    values: 35,
    run: () =>
      importTokensStudio(
        fixtureText("imports/tokens-studio/transformer-legacy.json"),
      ),
  },
];
