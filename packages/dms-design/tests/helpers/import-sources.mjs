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
export const plugin = (name) =>
  fixtureFiles("imports/figma-plugin").filter((file) => file.name === name);

/**
 * @type {readonly { id: string, run: () => import("../../dist/index.js").ImportProposal }[]}
 */
export const IMPORT_SOURCES = [
  {
    id: "Tailwind 4.3.5 default theme",
    run: () =>
      importTailwind(fixtureText("imports/tailwind/tailwind-4.3.5-theme.css")),
  },
  {
    id: "shadcn/ui neutral (Tailwind v4)",
    run: () =>
      importTailwind(fixtureText("imports/tailwind/shadcn-neutral.css")),
  },
  {
    id: "Figma native export, 6 modes",
    run: () => importFigma(fixtureFiles("imports/figma-native/harbor")),
  },
  {
    id: "Figma native export, 4 modes with IC",
    run: () => importFigma(fixtureFiles("imports/figma-native/lantern")),
  },
  {
    id: "Figma plugin export, Harbor",
    run: () => importFigma(plugin("harbor.json")),
  },
  {
    id: "Figma plugin export, Lantern",
    run: () => importFigma(plugin("lantern.json")),
  },
  {
    id: "Figma REST API 2024 example",
    run: () => importFigma(fixtureFiles("imports/figma-api-2024")),
  },
  {
    id: "Tokens Studio, DTCG form",
    run: () =>
      importTokensStudio(
        fixtureText("imports/tokens-studio/default-dtcg.json"),
      ),
  },
  {
    id: "Tokens Studio, legacy form",
    run: () =>
      importTokensStudio(
        fixtureText("imports/tokens-studio/transformer-legacy.json"),
      ),
  },
];
