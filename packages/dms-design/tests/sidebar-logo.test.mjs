import assert from "node:assert/strict";
import test from "node:test";
import { compileDesign, dmsDefaultDesign } from "../dist/index.js";
import { srgb, tokensDesign } from "./helpers/designs.mjs";

const dms = dmsDefaultDesign();
const compiled = compileDesign([...dms.sources, tokensDesign({})], dms);

/** @param {import("../dist/index.js").CompiledDesign} result */
const valueSets = ({ resolved, increasedContrast }) =>
  /** @type {const} */ ([
    ["light", resolved.light],
    ["dark", resolved.dark],
    ["light at increased contrast", increasedContrast.light],
    ["dark at increased contrast", increasedContrast.dark],
  ]);

const LOGO_DARK = "--dms-sidebar-logo-dark-display";
const LOGO_LIGHT = "--dms-sidebar-logo-light-display";

/** @param {string} hex */
const sidebarBg = (hex) => ({
  dms: { sidebar: { bg: { $type: "color", $value: srgb(hex) } } },
});

await test("the sidebar shows the logo file of its own background: the page's file in the DMS default, the dark file for a dark sidebar on a light page and the light file for a light sidebar on a dark page; a logo chosen by the page's color mode fails it", () => {
  for (const [name, values] of valueSets(compiled)) {
    const dark = name.startsWith("dark");
    assert.equal(
      values[LOGO_DARK],
      dark ? "block" : "none",
      `${LOGO_DARK} ${name}`,
    );
    assert.equal(
      values[LOGO_LIGHT],
      dark ? "none" : "block",
      `${LOGO_LIGHT} ${name}`,
    );
  }
  const lightPageDarkSidebar = compileDesign(
    [...dms.sources, tokensDesign({ light: sidebarBg("#14143c"), dark: {} })],
    dms,
  );
  assert.equal(lightPageDarkSidebar.resolved.light[LOGO_DARK], "block");
  assert.equal(lightPageDarkSidebar.resolved.light[LOGO_LIGHT], "none");
  assert.equal(lightPageDarkSidebar.resolved.dark[LOGO_DARK], "block");
  const darkPageLightSidebar = compileDesign(
    [...dms.sources, tokensDesign({ light: {}, dark: sidebarBg("#f4f4ff") })],
    dms,
  );
  assert.equal(darkPageLightSidebar.resolved.dark[LOGO_LIGHT], "block");
  assert.equal(darkPageLightSidebar.resolved.dark[LOGO_DARK], "none");
  assert.equal(darkPageLightSidebar.resolved.light[LOGO_LIGHT], "block");
});
